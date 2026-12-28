import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Autopista } from '../src/autopista';
import { crearPantalla } from '../src/pantalla';
import { leerPartituraDePrueba } from './ayudas';

// El módulo real carga Three.js. Aquí solo hace falta la clase del error, la misma para la pantalla y el test.
const { SinDibujo3D } = vi.hoisted(() => ({ SinDibujo3D: class SinDibujo3D extends Error {} }));
vi.mock('../src/autopista', () => ({
  SinDibujo3D,
  crearAutopista: () => {
    throw new Error('La pantalla tiene que usar la autopista del entorno');
  },
}));

type Vista = Parameters<Autopista['pintar']>[0];

interface AutopistaFalsa {
  contenedor: HTMLElement;
  ultimaVista: Vista | null;
  destruida: boolean;
}

let raiz: HTMLElement;
/** En segundos. Solo la mueve el test, y no empieza en 0, como tampoco lo hace la del navegador. */
let hora: number;
let alPintar: (() => void)[];
let autopistas: AutopistaFalsa[];

function crearAutopistaFalsa(contenedor: HTMLElement): Autopista {
  const falsa: AutopistaFalsa = { contenedor, ultimaVista: null, destruida: false };
  autopistas.push(falsa);
  return {
    pintar: (vista) => {
      if (falsa.destruida) throw new Error('Se ha pintado una autopista ya destruida');
      falsa.ultimaVista = vista;
    },
    destruir: () => {
      falsa.destruida = true;
    },
  };
}

function iniciar(crearAutopista: (contenedor: HTMLElement) => Autopista = crearAutopistaFalsa): void {
  hora = 1000;
  alPintar = [];
  autopistas = [];
  raiz = document.createElement('main');
  document.body.replaceChildren(raiz);
  crearPantalla(raiz, { ahora: () => hora, cadaFotograma: (pintar) => alPintar.push(pintar), crearAutopista });
}

beforeEach(() => iniciar());

function fotograma(): void {
  alPintar.forEach((pintar) => pintar());
}

function pasan(segundos: number): void {
  hora += segundos;
  fotograma();
}

function abrirArchivo(archivo: File): void {
  const selector = raiz.querySelector<HTMLInputElement>('input[type="file"]')!;
  // jsdom no deja construir un FileList.
  Object.defineProperty(selector, 'files', { configurable: true, value: [archivo] });
  selector.dispatchEvent(new Event('change', { bubbles: true }));
}

async function abrir(partitura: string, titulo: string): Promise<void> {
  abrirArchivo(new File([leerPartituraDePrueba(partitura) as Uint8Array<ArrayBuffer>], partitura));
  await vi.waitFor(() => expect(raiz.querySelector('h1')?.textContent).toBe(titulo));
  fotograma();
}

/**
 * Ocho compases de negras. A 120 los dos primeros y a 90 desde el 3, que empieza en el segundo 4,000.
 * El 4 empieza en el 6,667 y el 5, en el 9,333. Todas las notas van al aire en la cuerda más aguda.
 */
const abrirQuinteto = () => abrir('quinteto.gp', 'Ejercicio de prueba');
/** Ocho compases de negras a 120, de 2 segundos cada uno. Los cuatro primeros se repiten: dura 24 segundos. */
const abrirRepeticiones = () => abrir('repeticiones.gp', 'Con repeticiones');

function opcionDeTocar(pista: string): HTMLInputElement {
  const opcion = raiz.querySelector<HTMLInputElement>(`input[type="radio"][aria-label="Tocar ${pista}"]`);
  if (!opcion) throw new Error(`No se puede elegir la pista "${pista}"`);
  return opcion;
}

function elegir(pista: string): void {
  opcionDeTocar(pista).click();
  fotograma();
}

const seVe = (elemento: Element) => elemento.isConnected && !elemento.closest('[hidden]');
const textoDe = (elemento: Element) => (elemento.textContent ?? '').replace(/\s+/g, ' ').trim();

function buscarBoton(nombre: string): HTMLButtonElement | undefined {
  return [...raiz.querySelectorAll('button')].find(
    (boton) => seVe(boton) && (boton.getAttribute('aria-label') ?? textoDe(boton)) === nombre,
  );
}

function boton(nombre: string): HTMLButtonElement {
  const encontrado = buscarBoton(nombre);
  if (!encontrado) throw new Error(`No se ve ningún botón "${nombre}"`);
  return encontrado;
}

function pulsar(nombre: string): void {
  boton(nombre).click();
  fotograma();
}

const botonesVisibles = () =>
  ['Reproducir', 'Pausar', 'Volver al principio', 'Cuerda grave arriba'].filter((nombre) => buscarBoton(nombre));

function compasVisible(): string | undefined {
  return [...raiz.querySelectorAll('*')]
    .filter(seVe)
    .map(textoDe)
    .find((texto) => /^Compás \d+ de \d+$/.test(texto));
}

const autopistasVisibles = () => autopistas.filter(({ contenedor, destruida }) => !destruida && seVe(contenedor));

function vista(): Vista {
  const visibles = autopistasVisibles();
  if (visibles.length !== 1) throw new Error(`Se esperaba una autopista a la vista y hay ${visibles.length}`);
  const { ultimaVista } = visibles[0]!;
  if (!ultimaVista) throw new Error('La autopista está a la vista, pero no se ha pintado');
  return ultimaVista;
}

/** Segundos que faltan para la próxima nota, o `null` si no se ve ninguna que no haya llegado. */
function faltanParaLaProxima(): number | null {
  const porLlegar = vista()
    .notas.map(({ faltan }) => faltan)
    .filter((faltan) => faltan > -0.001);
  return porLlegar.length === 0 ? null : Math.min(...porLlegar);
}

/** Lo que el usuario ve del punto de la canción. */
const estado = () => ({
  enMarcha: buscarBoton('Pausar') !== undefined && buscarBoton('Reproducir') === undefined,
  compas: compasVisible(),
  proxima: faltanParaLaProxima(),
});

const cerca = (segundos: number) => expect.closeTo(segundos, 3);

describe('4.1 Controles', () => {
  it.each(['Guitarra solista', 'Bajo'])(
    'los botones, el compás y la autopista aparecen al elegir una pista, no antes: %s',
    async (pista) => {
      await abrirQuinteto();
      expect(botonesVisibles()).toEqual([]);
      expect(compasVisible()).toBeUndefined();
      expect(autopistasVisibles()).toEqual([]);

      elegir(pista);

      expect(botonesVisibles()).toEqual(['Reproducir', 'Volver al principio', 'Cuerda grave arriba']);
      expect(estado()).toEqual({ enMarcha: false, compas: 'Compás 1 de 8', proxima: cerca(0) });
    },
  );

  it('Compás en una repetición: en los segundos 7, 9 y 17 se ven los compases 4, 1 y 5', async () => {
    await abrirRepeticiones();
    elegir('Guitarra');
    pulsar('Reproducir');

    pasan(7);
    expect(compasVisible()).toBe('Compás 4 de 8');
    pasan(2);
    expect(compasVisible()).toBe('Compás 1 de 8');
    pasan(8);
    expect(compasVisible()).toBe('Compás 5 de 8');
  });

  it('Pausar y seguir: pausa en 3, espera 10 segundos sin moverse y un segundo después de seguir está en 4', async () => {
    await abrirRepeticiones();
    elegir('Guitarra');
    pulsar('Reproducir');
    pasan(3);
    pulsar('Pausar');
    const enPausa = { enMarcha: false, compas: 'Compás 2 de 8', proxima: cerca(0) };
    expect(estado()).toEqual(enPausa);
    const notasEnPausa = vista().notas;

    pasan(10);
    expect(estado()).toEqual(enPausa);
    expect(vista().notas).toEqual(notasEnPausa);

    pulsar('Reproducir');
    // El compás 3 empieza justo en el segundo 4,000.
    pasan(0.875);
    expect(estado()).toEqual({ enMarcha: true, compas: 'Compás 2 de 8', proxima: cerca(0.125) });
    pasan(0.125);
    expect(estado()).toEqual({ enMarcha: true, compas: 'Compás 3 de 8', proxima: cerca(0) });
  });

  it('Volver desde la mitad: en pausa en el segundo 9, queda en 0, en el compás 1 y en pausa', async () => {
    await abrirQuinteto();
    elegir('Guitarra solista');
    pulsar('Reproducir');
    pasan(9);
    pulsar('Pausar');
    expect(estado()).toEqual({ enMarcha: false, compas: 'Compás 4 de 8', proxima: cerca(1 / 3) });

    pulsar('Volver al principio');

    const alPrincipio = { enMarcha: false, compas: 'Compás 1 de 8', proxima: cerca(0) };
    expect(estado()).toEqual(alPrincipio);
    pasan(3.25);
    expect(estado()).toEqual(alPrincipio);
  });

  it('Volver mientras se reproduce: en el segundo 9, sigue reproduciéndose desde 0', async () => {
    await abrirQuinteto();
    elegir('Guitarra solista');
    pulsar('Reproducir');
    pasan(9);

    pulsar('Volver al principio');

    expect(estado()).toEqual({ enMarcha: true, compas: 'Compás 1 de 8', proxima: cerca(0) });
    // El compás 2 empieza justo en el segundo 2,000.
    pasan(1.875);
    expect(estado()).toEqual({ enMarcha: true, compas: 'Compás 1 de 8', proxima: cerca(0.125) });
    pasan(0.125);
    expect(compasVisible()).toBe('Compás 2 de 8');
  });

  it('Final de la canción: dura 24 segundos y a los 30 está parada en el último compás', async () => {
    await abrirRepeticiones();
    elegir('Guitarra');
    pulsar('Reproducir');
    pasan(23.875);
    expect(estado()).toEqual({ enMarcha: true, compas: 'Compás 8 de 8', proxima: null });

    pasan(6.125);

    expect(botonesVisibles()).toContain('Reproducir');
    expect(estado()).toEqual({ enMarcha: false, compas: 'Compás 8 de 8', proxima: null });
  });

  it('Reproducir otra vez: después del final empieza de nuevo desde el segundo 0', async () => {
    await abrirRepeticiones();
    elegir('Guitarra');
    pulsar('Reproducir');
    pasan(30);

    pulsar('Reproducir');

    expect(estado()).toEqual({ enMarcha: true, compas: 'Compás 1 de 8', proxima: cerca(0) });
    pasan(2.25);
    expect(estado()).toEqual({ enMarcha: true, compas: 'Compás 2 de 8', proxima: cerca(0.25) });
  });
});

function archivoDanado(): File {
  const completo = leerPartituraDePrueba('quinteto.gp');
  return new File([completo.slice(0, completo.length / 2) as Uint8Array<ArrayBuffer>], 'cortado.gp');
}

/** Cuerdas del instrumento y cuerdas en las que hay notas a la vista. */
const cuerdasALaVista = () => ({
  delInstrumento: vista().numeroDeCuerdas,
  conNotas: [...new Set(vista().notas.map(({ cuerda }) => cuerda))],
});

describe('4.2 Cambios de pista y de archivo', () => {
  it('De guitarra a bajo: en pausa en el segundo 5, se ven las notas del bajo en el mismo punto', async () => {
    await abrirQuinteto();
    elegir('Guitarra solista');
    pulsar('Reproducir');
    pasan(5);
    pulsar('Pausar');
    const enElSegundo5 = { enMarcha: false, compas: 'Compás 3 de 8', proxima: cerca(1 / 3) };
    expect(estado()).toEqual(enElSegundo5);
    expect(cuerdasALaVista()).toEqual({ delInstrumento: 6, conNotas: [6] });

    elegir('Bajo');

    expect(cuerdasALaVista()).toEqual({ delInstrumento: 4, conNotas: [4] });
    expect(estado()).toEqual(enElSegundo5);
    // El compás 4 empieza en el segundo 6,667.
    pulsar('Reproducir');
    pasan(1.6);
    expect(compasVisible()).toBe('Compás 3 de 8');
    pasan(0.1);
    expect(compasVisible()).toBe('Compás 4 de 8');
  });

  it('Otra partitura: al abrirla en el segundo 5 de otra, está en el segundo 0 y en pausa', async () => {
    await abrirQuinteto();
    elegir('Guitarra solista');
    pulsar('Reproducir');
    pasan(5);

    await abrirRepeticiones();
    elegir('Guitarra');

    const alPrincipio = { enMarcha: false, compas: 'Compás 1 de 8', proxima: cerca(0) };
    expect(estado()).toEqual(alPrincipio);
    pasan(3.25);
    expect(estado()).toEqual(alPrincipio);
  });

  it('Otra partitura: la autopista de la anterior se destruye y no quedan botones hasta elegir pista', async () => {
    await abrirQuinteto();
    elegir('Guitarra solista');
    expect(autopistasVisibles()).toHaveLength(1);

    await abrirRepeticiones();

    expect(autopistas.every(({ destruida }) => destruida)).toBe(true);
    expect(botonesVisibles()).toEqual([]);
    expect(compasVisible()).toBeUndefined();
  });

  it('Archivo ilegible: avisa, y la canción sigue desde el segundo 5 con la misma pista', async () => {
    await abrirQuinteto();
    elegir('Guitarra solista');
    pulsar('Reproducir');
    pasan(5);

    abrirArchivo(archivoDanado());
    await vi.waitFor(() => expect(raiz.querySelector('[role="alert"]')?.textContent).toContain('cortado.gp'));
    fotograma();

    expect(opcionDeTocar('Guitarra solista').checked).toBe(true);
    expect(estado()).toEqual({ enMarcha: true, compas: 'Compás 3 de 8', proxima: cerca(1 / 3) });
    pasan(1.5);
    expect(estado()).toEqual({ enMarcha: true, compas: 'Compás 3 de 8', proxima: cerca(1 / 6) });
  });
});

const graveArriba = () => ({
  autopista: vista().graveArriba,
  boton: boton('Cuerda grave arriba').getAttribute('aria-pressed'),
});
const ABAJO = { autopista: false, boton: 'false' };
const ARRIBA = { autopista: true, boton: 'true' };
/** Altura de cada nota a la vista, sin repetir: 0 es la de abajo. */
const alturas = () => [...new Set(vista().notas.map(({ altura }) => altura))];
const colores = () => [...new Set(vista().notas.map(({ color }) => color))];

describe('4.3 Orden de las cuerdas', () => {
  it('Cambiar el orden: la grave pasa arriba, los colores no cambian y la canción sigue en el segundo 5', async () => {
    await abrirQuinteto();
    elegir('Guitarra solista');
    pulsar('Reproducir');
    pasan(5);
    pulsar('Pausar');
    expect(graveArriba()).toEqual(ABAJO);
    // Las notas van en la cuerda más aguda.
    expect(alturas()).toEqual([5]);
    const puntoDeAntes = estado();
    const coloresDeAntes = colores();

    pulsar('Cuerda grave arriba');

    expect(graveArriba()).toEqual(ARRIBA);
    expect(alturas()).toEqual([0]);
    expect(colores()).toEqual(coloresDeAntes);
    expect(estado()).toEqual(puntoDeAntes);

    pulsar('Cuerda grave arriba');

    expect(graveArriba()).toEqual(ABAJO);
    expect(alturas()).toEqual([5]);
  });

  it('Cambiar de pista y de archivo: la grave sigue arriba en los dos casos', async () => {
    await abrirQuinteto();
    elegir('Guitarra solista');
    pulsar('Cuerda grave arriba');

    elegir('Bajo');
    expect(graveArriba()).toEqual(ARRIBA);
    expect(alturas()).toEqual([0]);

    await abrirRepeticiones();
    elegir('Guitarra');
    expect(graveArriba()).toEqual(ARRIBA);
    expect(alturas()).toEqual([0]);
  });
});

describe('4.5 Avisos en el lugar de la autopista', () => {
  const SIN_VISTA_DE_BATERIA = /vista de (la )?batería aún no existe/i;
  const SIN_3D = /autopista no se puede mostrar en este navegador/i;

  it('Elegir la batería: la autopista deja su sitio al aviso y la canción conserva su punto', async () => {
    await abrirQuinteto();
    elegir('Guitarra solista');
    expect(raiz.textContent).not.toMatch(SIN_VISTA_DE_BATERIA);
    pulsar('Reproducir');
    pasan(5);

    elegir('Batería');

    expect(autopistasVisibles()).toEqual([]);
    expect(raiz.textContent).toMatch(SIN_VISTA_DE_BATERIA);
    expect(botonesVisibles()).toEqual(expect.arrayContaining(['Pausar', 'Volver al principio']));
    expect(compasVisible()).toBe('Compás 3 de 8');
    expect(raiz.querySelectorAll('li')).toHaveLength(5);
    expect(raiz.querySelector('section[aria-label="Pista que tocas"]')?.textContent).toContain('Batería');

    pasan(1.5);
    elegir('Guitarra solista');

    expect(raiz.textContent).not.toMatch(SIN_VISTA_DE_BATERIA);
    expect(estado()).toEqual({ enMarcha: true, compas: 'Compás 3 de 8', proxima: cerca(1 / 6) });
  });

  it('Navegador sin 3D: avisa y se siguen viendo la partitura, las pistas y los datos de la elegida', async () => {
    iniciar(() => {
      throw new SinDibujo3D();
    });
    await abrirQuinteto();
    expect(raiz.textContent).not.toMatch(SIN_3D);

    elegir('Guitarra solista');

    expect(raiz.textContent).toMatch(SIN_3D);
    expect(raiz.querySelector('h1')?.textContent).toBe('Ejercicio de prueba');
    expect(raiz.querySelectorAll('li')).toHaveLength(5);
    expect(opcionDeTocar('Guitarra solista').checked).toBe(true);
    const datos = raiz.querySelector('section[aria-label="Pista que tocas"]')?.textContent;
    expect(datos).toContain('8 compases');
    expect(datos).toContain('Mi La Re Sol Si Mi');
  });
});

it('las rayas de compás se acercan con las notas, también al repetir', async () => {
  await abrirRepeticiones();
  elegir('Guitarra');
  pulsar('Reproducir');
  expect(vista().limitesDeCompas).toEqual([0, 2]);

  pasan(7);
  expect(vista().limitesDeCompas).toEqual([1, 3].map((faltan) => expect.closeTo(faltan, 3)));

  pasan(16);
  expect(vista().limitesDeCompas).toEqual([expect.closeTo(1, 3)]);
});

describe('Minimapa de la canción', () => {
  const minimapa = () => raiz.querySelector<HTMLElement>('[role="progressbar"]')!;

  it('muestra los compases en el orden en que se tocan y avanza con la canción', async () => {
    await abrirRepeticiones();
    elegir('Guitarra');
    expect(minimapa().querySelectorAll('rect')).toHaveLength(12);

    pulsar('Reproducir');
    pasan(12);
    expect(minimapa().getAttribute('aria-valuenow')).toBe('50');
    pulsar('Volver al principio');
    expect(minimapa().getAttribute('aria-valuenow')).toBe('0');
  });

  it('no se ve con la batería', async () => {
    await abrirQuinteto();
    elegir('Guitarra solista');
    expect(seVe(minimapa())).toBe(true);
    elegir('Batería');
    expect(seVe(minimapa())).toBe(false);
  });
});
