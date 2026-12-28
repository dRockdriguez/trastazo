import { datosDePista } from './datos-pista';
import { leerPartitura, type Partitura, type Pista } from './lector';
import { cambiarActivada, crearSeleccion, elegirPista } from './seleccion';

export function crearPantalla(raiz: HTMLElement): void {
  const selector = document.createElement('input');
  selector.type = 'file';
  selector.accept = '.gp3,.gp4,.gp5,.gpx,.gp';

  const etiqueta = crearElemento('label', 'Abrir partitura');
  etiqueta.append(selector);

  const zonaPartitura = document.createElement('section');
  raiz.replaceChildren(etiqueta, zonaPartitura);

  selector.addEventListener('change', async () => {
    const archivo = selector.files?.[0];
    if (!archivo) return;
    const partitura = leerPartitura(new Uint8Array(await archivo.arrayBuffer()));
    mostrarPartitura(zonaPartitura, partitura, archivo.name);
  });
}

function mostrarPartitura(zona: HTMLElement, partitura: Partitura, nombreDeArchivo: string): void {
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
    crearElemento('h1', partitura.titulo || nombreDeArchivo),
    crearElemento('p', partitura.artista || 'Artista desconocido'),
    pistas,
    zonaPistaElegida,
  );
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
    crearElemento('p', `${compases} compases`),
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

function crearElemento<E extends keyof HTMLElementTagNameMap>(etiqueta: E, texto: string): HTMLElementTagNameMap[E] {
  const elemento = document.createElement(etiqueta);
  elemento.textContent = texto;
  return elemento;
}
