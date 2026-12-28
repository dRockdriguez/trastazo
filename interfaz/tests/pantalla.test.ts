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
  const selector = selectorDeArchivo();
  const archivo = new File([leerPartituraDePrueba(partitura) as Uint8Array<ArrayBuffer>], nombre);
  // jsdom no deja construir un FileList.
  Object.defineProperty(selector, 'files', { configurable: true, value: [archivo] });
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
});
