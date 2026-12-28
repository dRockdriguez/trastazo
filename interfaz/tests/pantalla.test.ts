import { beforeEach, describe, expect, it, vi } from 'vitest';
import { crearPantalla } from '../src/pantalla';
import { leerPartituraDePrueba } from './ayudas';

let raiz: HTMLElement;

beforeEach(() => {
  raiz = document.createElement('main');
  document.body.replaceChildren(raiz);
  crearPantalla(raiz);
});

function etiquetaAccesible(control: HTMLInputElement): string {
  const etiquetas = Array.from(control.labels ?? [], (etiqueta) => etiqueta.textContent);
  return (control.getAttribute('aria-label') ?? etiquetas.join(' ')).trim();
}

function selectorDeArchivo(): HTMLInputElement {
  const selector = Array.from(raiz.querySelectorAll<HTMLInputElement>('input[type="file"]')).find(
    (control) => etiquetaAccesible(control) === 'Abrir partitura',
  );
  if (!selector) throw new Error('No hay ningún selector de archivo con la etiqueta "Abrir partitura"');
  return selector;
}

/** Elige en la página una partitura de prueba, con el nombre que tendría en el ordenador del usuario. */
function abrir(partitura: string, nombre = partitura): void {
  abrirArchivo(new File([leerPartituraDePrueba(partitura) as Uint8Array<ArrayBuffer>], nombre));
}

/** Imita al navegador: elegir un archivo rellena `files` y `value`, y vaciar `value` vacía también `files`. */
function abrirArchivo(archivo: File): void {
  const selector = selectorDeArchivo();
  // jsdom no deja construir un FileList ni dar valor a un selector de archivo.
  let elegidos = [archivo];
  Object.defineProperty(selector, 'files', { configurable: true, get: () => elegidos });
  Object.defineProperty(selector, 'value', {
    configurable: true,
    get: () => (elegidos[0] ? `C:\\fakepath\\${elegidos[0].name}` : ''),
    set: (valor: string) => {
      if (valor === '') elegidos = [];
    },
  });
  selector.dispatchEvent(new Event('change', { bubbles: true }));
}

function tituloVisible(): string | undefined {
  return raiz.querySelector('h1')?.textContent.trim();
}

describe('Abrir archivos de Guitar Pro', () => {
  it('Cada formato admitido: el selector "Abrir partitura" acepta .gp3, .gp4, .gp5, .gpx y .gp', () => {
    const extensiones = selectorDeArchivo()
      .accept.split(',')
      .map((extension) => extension.trim());

    expect(extensiones.sort()).toEqual(['.gp', '.gp3', '.gp4', '.gp5', '.gpx']);
  });
});

describe('Mostrar los datos de la partitura', () => {
  it('Partitura con cinco pistas: se ven el título, el artista y cada pista con su nombre e instrumento', async () => {
    expect(raiz.textContent).not.toContain('Trastazo');

    abrir('quinteto.gp');

    await vi.waitFor(() => expect(tituloVisible()).toBe('Ejercicio de prueba'));
    expect(raiz.textContent).toContain('Trastazo');

    const pistas = Array.from(raiz.querySelectorAll('li'), (pista) => pista.textContent);
    const esperadas = [
      { nombre: 'Guitarra solista', instrumento: 'Guitarra' },
      { nombre: 'Bajo', instrumento: 'Bajo' },
      { nombre: 'Batería', instrumento: 'Batería' },
      { nombre: 'Voz', instrumento: 'Voz' },
      { nombre: 'Teclado', instrumento: 'Teclado' },
    ];
    expect(pistas).toHaveLength(esperadas.length);
    esperadas.forEach(({ nombre, instrumento }, indice) => {
      const texto = pistas[indice]!;
      expect(texto).toContain(nombre);
      // Se quita el nombre porque suele coincidir con el instrumento: "Voz" tiene que verse dos veces.
      expect(texto.replace(nombre, '')).toContain(instrumento);
    });
  });

  it('Instrumentos parecidos: se puede tocar la pista de congas, pero no las de banjo y contrabajo', async () => {
    abrir('parecidos.gp');
    await vi.waitFor(() => expect(tituloVisible()).toBe('Instrumentos parecidos'));

    const opciones = [...raiz.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
    expect(opciones.map((opcion) => opcion.disabled)).toEqual([false, true, true]);
  });

  it('Archivo sin título ni artista: se ven "ensayo.gp" y "Artista desconocido"', async () => {
    abrir('sin-titulo.gp', 'ensayo.gp');

    await vi.waitFor(() => expect(tituloVisible()).toBe('ensayo.gp'));
    expect(raiz.textContent).toContain('Artista desconocido');
  });
});

const CINCO_PISTAS = ['Guitarra solista', 'Bajo', 'Batería', 'Voz', 'Teclado'];

async function abrirQuinteto(): Promise<void> {
  abrir('quinteto.gp');
  await vi.waitFor(() => expect(tituloVisible()).toBe('Ejercicio de prueba'));
}

/** Busca el control cada vez, porque la pantalla puede volver a crearlo tras un clic. */
function controlDePista(tipo: 'checkbox' | 'radio', nombreAccesible: string): HTMLInputElement {
  const control = Array.from(raiz.querySelectorAll<HTMLInputElement>(`li input[type="${tipo}"]`)).find(
    (candidato) => etiquetaAccesible(candidato) === nombreAccesible,
  );
  if (!control) throw new Error(`No hay ningún control ${tipo} con la etiqueta "${nombreAccesible}"`);
  return control;
}

const interruptor = (pista: string) => controlDePista('checkbox', `Activar ${pista}`);
const opcionDeTocar = (pista: string) => controlDePista('radio', `Tocar ${pista}`);
const pistasActivadas = () => CINCO_PISTAS.filter((pista) => interruptor(pista).checked);
const pistasElegidas = () => CINCO_PISTAS.filter((pista) => opcionDeTocar(pista).checked);

function regionDePistaElegida(): HTMLElement | null {
  return raiz.querySelector('section[aria-label="Pista que tocas"]');
}

function textoDePistaElegida(): string {
  const region = regionDePistaElegida();
  if (!region) throw new Error('No se ve la región "Pista que tocas"');
  return region.textContent.replace(/\s+/g, ' ');
}

describe('Activar y desactivar cada pista', () => {
  it('Partitura recién abierta: los cinco interruptores aparecen activados', async () => {
    await abrirQuinteto();

    expect(pistasActivadas()).toEqual(CINCO_PISTAS);
  });

  it('Desactivar una pista: solo cambia la de bajo y la guitarra sigue elegida', async () => {
    await abrirQuinteto();
    opcionDeTocar('Guitarra solista').click();

    interruptor('Bajo').click();

    expect(pistasActivadas()).toEqual(['Guitarra solista', 'Batería', 'Voz', 'Teclado']);
    expect(pistasElegidas()).toEqual(['Guitarra solista']);
  });

  it('Desactivar la pista que se toca: queda desactivada y sigue elegida', async () => {
    await abrirQuinteto();
    opcionDeTocar('Guitarra solista').click();

    interruptor('Guitarra solista').click();

    expect(pistasActivadas()).toEqual(['Bajo', 'Batería', 'Voz', 'Teclado']);
    expect(pistasElegidas()).toEqual(['Guitarra solista']);
  });
});

describe('Elegir la pista que se toca', () => {
  it('Ninguna pista elegida al abrir: ninguna opción está marcada ni se ven datos de pista', async () => {
    await abrirQuinteto();

    expect(pistasElegidas()).toEqual([]);
    expect(regionDePistaElegida()).toBeNull();
  });

  it('Voz y teclado no se pueden elegir: solo sus opciones aparecen desactivadas', async () => {
    await abrirQuinteto();

    expect(CINCO_PISTAS.filter((pista) => opcionDeTocar(pista).disabled)).toEqual(['Voz', 'Teclado']);
  });

  it('Elegir una pista que se puede tocar: la batería sustituye a la guitarra y ningún interruptor cambia', async () => {
    await abrirQuinteto();
    opcionDeTocar('Guitarra solista').click();

    opcionDeTocar('Batería').click();

    expect(pistasElegidas()).toEqual(['Batería']);
    expect(pistasActivadas()).toEqual(CINCO_PISTAS);
  });
});

describe('Mostrar los datos de la pista elegida', () => {
  it('Guitarra: se ven 8 compases, 120 y Mi La Re Sol Si Mi', async () => {
    await abrirQuinteto();

    opcionDeTocar('Guitarra solista').click();

    const texto = textoDePistaElegida();
    expect(texto).toContain('8 compases');
    expect(texto).toContain('120');
    expect(texto).toContain('Mi La Re Sol Si Mi');
  });

  it('Bajo: se ven 8 compases, 120 y Mi La Re Sol', async () => {
    await abrirQuinteto();

    opcionDeTocar('Bajo').click();

    const texto = textoDePistaElegida();
    expect(texto).toContain('8 compases');
    expect(texto).toContain('120');
    expect(texto).toContain('Mi La Re Sol');
    expect(texto).not.toContain('Mi La Re Sol Si');
  });

  it('Batería: se ven 8 compases y 120, sin afinación', async () => {
    await abrirQuinteto();

    opcionDeTocar('Batería').click();

    const texto = textoDePistaElegida();
    expect(texto).toContain('8 compases');
    expect(texto).toContain('120');
    expect(texto).not.toMatch(/afinación/i);
  });

  it('Partitura de un solo compás: se ve "1 compás", en singular', async () => {
    abrir('un-compas.gp');
    await vi.waitFor(() => expect(tituloVisible()).toBe('Un solo compás'));

    opcionDeTocar('Guitarra').click();

    const texto = textoDePistaElegida();
    expect(texto).toContain('1 compás');
    expect(texto).not.toContain('compases');
  });
});

/** Texto de los mensajes de estado, o una cadena vacía si no se ve ninguno. */
function mensajeDeEstado(): string {
  return Array.from(raiz.querySelectorAll('[role="status"]'), (estado) => estado.textContent)
    .join(' ')
    .trim();
}

const SIN_PISTAS_TOCABLES = /ninguna pista que se pueda tocar/i;

describe('Avisar si no hay pistas que se puedan tocar', () => {
  it('Solo voz y teclado: se ven el título y las dos pistas, y dice que no hay ninguna que se pueda tocar', async () => {
    abrir('sin-pistas-tocables.gp');

    await vi.waitFor(() => expect(tituloVisible()).toBe('Solo voz y teclado'));
    expect(raiz.querySelectorAll('li')).toHaveLength(2);
    expect(interruptor('Voz').checked).toBe(true);
    expect(interruptor('Teclado').checked).toBe(true);
    expect(mensajeDeEstado()).toMatch(SIN_PISTAS_TOCABLES);
  });

  it('Partitura con pistas que se pueden tocar: ese texto no aparece', async () => {
    await abrirQuinteto();

    expect(raiz.textContent).not.toMatch(SIN_PISTAS_TOCABLES);
  });
});

/** Texto del aviso, o una cadena vacía si no se ve ninguno. */
function aviso(): string {
  return Array.from(raiz.querySelectorAll('[role="alert"]'), (alerta) => alerta.textContent)
    .join(' ')
    .trim();
}

async function esperarAvisoSobre(nombre: string): Promise<void> {
  await vi.waitFor(() => expect(aviso()).toContain(nombre));
  expect(aviso()).toMatch(/no (se )?ha podido leer/i);
}

function archivoDanado(): File {
  const completo = leerPartituraDePrueba('quinteto.gp');
  return new File([completo.slice(0, completo.length / 2) as Uint8Array<ArrayBuffer>], 'cortado.gp');
}

function textoConNombreDeGuitarPro(): File {
  return new File(['Lista de la compra: pan, leche y café.\n'], 'notas.gp5');
}

describe('Avisar si el archivo no se puede leer', () => {
  it.each([
    { escenario: 'Archivo dañado', crearArchivo: archivoDanado },
    { escenario: 'Archivo que no es de Guitar Pro', crearArchivo: textoConNombreDeGuitarPro },
  ])('$escenario: avisa y la partitura anterior sigue con las mismas elecciones', async ({ crearArchivo }) => {
    await abrirQuinteto();
    interruptor('Bajo').click();
    opcionDeTocar('Guitarra solista').click();
    const archivo = crearArchivo();

    abrirArchivo(archivo);

    await esperarAvisoSobre(archivo.name);
    expect(tituloVisible()).toBe('Ejercicio de prueba');
    expect(pistasActivadas()).toEqual(['Guitarra solista', 'Batería', 'Voz', 'Teclado']);
    expect(pistasElegidas()).toEqual(['Guitarra solista']);
  });

  it('Archivo dañado sin ninguna partitura abierta: también avisa', async () => {
    abrirArchivo(archivoDanado());

    await esperarAvisoSobre('cortado.gp');
  });

  it('Abrir un archivo válido después de uno dañado: el aviso desaparece', async () => {
    abrirArchivo(archivoDanado());
    await esperarAvisoSobre('cortado.gp');

    await abrirQuinteto();

    expect(aviso()).toBe('');
  });
});

describe('Abrir un archivo tras otro', () => {
  // Con el selector lleno, el navegador no avisa si se elige otra vez el mismo archivo.
  it('Volver a elegir el mismo archivo tras un fallo: el selector queda vacío', async () => {
    abrirArchivo(archivoDanado());

    await vi.waitFor(() => expect(selectorDeArchivo().value).toBe(''));
  });

  it('Volver a elegir el mismo archivo tras abrirlo bien: el selector queda vacío', async () => {
    await abrirQuinteto();

    await vi.waitFor(() => expect(selectorDeArchivo().value).toBe(''));
  });

  it('El primer archivo tarda más en leerse: se queda el segundo', async () => {
    const bytes = leerPartituraDePrueba('quinteto.gp') as Uint8Array<ArrayBuffer>;
    const lento = new File([bytes], 'quinteto.gp');
    let terminarLectura!: (contenido: ArrayBuffer) => void;
    const lectura = new Promise<ArrayBuffer>((resolver) => (terminarLectura = resolver));
    lento.arrayBuffer = () => lectura;

    abrirArchivo(lento);
    abrir('sin-titulo.gp', 'ensayo.gp');
    await vi.waitFor(() => expect(tituloVisible()).toBe('ensayo.gp'));
    terminarLectura(bytes.buffer);
    // Cede el turno una vez, sin esperar tiempo, para que la página procese la lectura.
    await new Promise((seguir) => setImmediate(seguir));

    expect(tituloVisible()).toBe('ensayo.gp');
  });
});
