import { crearAutopista } from './autopista';
import { datosDePista } from './datos-pista';
import { crearElemento } from './elementos';
import { ArchivoIlegible, leerPartitura, type Partitura, type Pista } from './lector';
import { crearPanelDeReproduccion, type Entorno, type PanelDeReproduccion } from './panel-de-reproduccion';
import { cambiarActivada, crearSeleccion, elegirPista } from './seleccion';

const entornoDelNavegador: Entorno = {
  ahora: () => performance.now() / 1000,
  cadaFotograma(pintar) {
    requestAnimationFrame(function fotograma() {
      // Se pide antes de pintar, para que un error no pare el bucle.
      requestAnimationFrame(fotograma);
      pintar();
    });
  },
  crearAutopista,
};

export function crearPantalla(raiz: HTMLElement, entorno: Entorno = entornoDelNavegador): void {
  const selector = document.createElement('input');
  selector.type = 'file';
  selector.accept = '.gp3,.gp4,.gp5,.gpx,.gp';

  const etiqueta = crearElemento('label', 'Abrir partitura');
  etiqueta.append(selector);

  const aviso = document.createElement('p');
  aviso.setAttribute('role', 'alert');

  const zonaPartitura = document.createElement('section');
  zonaPartitura.className = 'partitura';
  const panel = crearPanelDeReproduccion(entorno);
  raiz.replaceChildren(etiqueta, aviso, zonaPartitura);

  let ultimaApertura = 0;

  selector.addEventListener('change', async () => {
    const archivo = selector.files?.[0];
    if (!archivo) return;
    // Con el selector lleno, el navegador no avisa si se elige otra vez el mismo archivo.
    selector.value = '';

    const apertura = ++ultimaApertura;
    const partitura = await leerArchivo(archivo);
    // Mientras se leía, el usuario ha elegido otro archivo.
    if (apertura !== ultimaApertura) return;

    if (!partitura) {
      aviso.textContent = textoDeAviso(archivo.name, zonaPartitura.hasChildNodes());
      return;
    }
    aviso.textContent = '';
    panel.abrir(partitura);
    mostrarPartitura(zonaPartitura, partitura, archivo.name, panel);
  });
}

/** Devuelve `null` si el archivo no se puede leer. Cualquier otro error se deja pasar. */
async function leerArchivo(archivo: File): Promise<Partitura | null> {
  let contenido: ArrayBuffer;
  try {
    contenido = await archivo.arrayBuffer();
  } catch {
    return null;
  }

  try {
    return leerPartitura(new Uint8Array(contenido));
  } catch (error) {
    if (error instanceof ArchivoIlegible) return null;
    throw error;
  }
}

function textoDeAviso(nombreDeArchivo: string, hayPartituraAbierta: boolean): string {
  const fallo = `No se ha podido leer "${nombreDeArchivo}". Puede estar dañado o no ser de Guitar Pro.`;
  return hayPartituraAbierta ? `${fallo} Sigue abierta la partitura anterior.` : fallo;
}

function mostrarPartitura(
  zona: HTMLElement,
  partitura: Partitura,
  nombreDeArchivo: string,
  panel: PanelDeReproduccion,
): void {
  let seleccion = crearSeleccion(partitura);
  const zonaPistaElegida = document.createElement('div');

  // Los controles se actualizan sin volver a crearlos, para no perder el foco del teclado.
  const filas = partitura.pistas.map((pista, indice) => {
    const fila = crearFilaDePista(pista);
    fila.interruptor.addEventListener('change', () => {
      seleccion = cambiarActivada(seleccion, indice, fila.interruptor.checked);
      actualizar();
    });
    fila.opcionDeTocar.addEventListener('change', () => {
      seleccion = elegirPista(seleccion, partitura, indice);
      actualizar();
      panel.elegirPista(indice);
    });
    return fila;
  });

  function actualizar(): void {
    const { activadas, pistaQueSeToca } = seleccion;
    filas.forEach(({ interruptor, opcionDeTocar }, indice) => {
      interruptor.checked = activadas[indice]!;
      opcionDeTocar.checked = indice === pistaQueSeToca;
    });
    zonaPistaElegida.replaceChildren(
      ...(pistaQueSeToca === null ? [] : [crearDatosDePista(partitura, pistaQueSeToca)]),
    );
  }

  const pistas = document.createElement('ul');
  pistas.append(...filas.map(({ elemento }) => elemento));
  actualizar();

  zona.replaceChildren(
    crearElemento('h1', partitura.titulo.trim() || nombreDeArchivo),
    crearElemento('p', partitura.artista.trim() || 'Artista desconocido'),
    panel.elemento,
    ...(partitura.pistas.every(({ tipo }) => tipo === 'otro') ? [crearMensajeSinPistasTocables()] : []),
    pistas,
    zonaPistaElegida,
  );
}

function crearMensajeSinPistasTocables(): HTMLElement {
  const mensaje = crearElemento(
    'p',
    'Esta partitura no tiene ninguna pista que se pueda tocar. Hace falta una de guitarra, bajo o batería.',
  );
  mensaje.setAttribute('role', 'status');
  return mensaje;
}

interface FilaDePista {
  elemento: HTMLLIElement;
  interruptor: HTMLInputElement;
  opcionDeTocar: HTMLInputElement;
}

function crearFilaDePista(pista: Pista): FilaDePista {
  const interruptor = crearControl('checkbox', `Activar ${pista.nombre}`);
  const opcionDeTocar = crearControl('radio', `Tocar ${pista.nombre}`);
  opcionDeTocar.name = 'pista-que-se-toca';
  opcionDeTocar.disabled = pista.tipo === 'otro';

  const elemento = document.createElement('li');
  elemento.append(
    crearElemento('strong', pista.nombre),
    ' ',
    crearElemento('span', pista.instrumento),
    ' ',
    etiquetar(interruptor, 'Activada'),
    ' ',
    etiquetar(opcionDeTocar, 'Tocar'),
  );
  return { elemento, interruptor, opcionDeTocar };
}

function crearDatosDePista(partitura: Partitura, indicePista: number): HTMLElement {
  const { compases, tempoInicial, afinacion } = datosDePista(partitura, indicePista);
  const region = document.createElement('section');
  region.setAttribute('aria-label', 'Pista que tocas');
  region.append(
    crearElemento('h2', partitura.pistas[indicePista]!.nombre),
    crearElemento('p', compases === 1 ? '1 compás' : `${compases} compases`),
    crearElemento('p', `Tempo inicial: ${tempoInicial}`),
  );
  if (afinacion) region.append(crearElemento('p', `Afinación: ${afinacion.join(' ')}`));
  return region;
}

function crearControl(tipo: 'checkbox' | 'radio', nombreAccesible: string): HTMLInputElement {
  const control = document.createElement('input');
  control.type = tipo;
  control.setAttribute('aria-label', nombreAccesible);
  return control;
}

function etiquetar(control: HTMLInputElement, texto: string): HTMLLabelElement {
  const etiqueta = crearElemento('label', texto);
  etiqueta.prepend(control);
  return etiqueta;
}
