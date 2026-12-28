import { expect, vi } from 'vitest';
import type { Autopista } from '../src/autopista';
import { crearPantalla } from '../src/pantalla';
import { leerPartituraDePrueba } from './ayudas';

// Cada archivo de test simula '../src/autopista', porque el módulo real carga Three.js.

type Vista = Parameters<Autopista['pintar']>[0];

interface AutopistaFalsa {
  contenedor: HTMLElement;
  ultimaVista: Vista | null;
  destruida: boolean;
}

export let raiz: HTMLElement;
/** En segundos. Solo la mueve el test, y no empieza en 0, como tampoco lo hace la del navegador. */
let hora: number;
let alPintar: (() => void)[];
export let autopistas: AutopistaFalsa[];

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

export function iniciar(crearAutopista: (contenedor: HTMLElement) => Autopista = crearAutopistaFalsa): void {
  hora = 1000;
  alPintar = [];
  autopistas = [];
  raiz = document.createElement('main');
  document.body.replaceChildren(raiz);
  crearPantalla(raiz, { ahora: () => hora, cadaFotograma: (pintar) => alPintar.push(pintar), crearAutopista });
}

export function fotograma(): void {
  alPintar.forEach((pintar) => pintar());
}

export function pasan(segundos: number): void {
  hora += segundos;
  fotograma();
}

export function abrirArchivo(archivo: File): void {
  const selector = raiz.querySelector<HTMLInputElement>('input[type="file"]')!;
  // jsdom no deja construir un FileList.
  Object.defineProperty(selector, 'files', { configurable: true, value: [archivo] });
  selector.dispatchEvent(new Event('change', { bubbles: true }));
}

export async function abrir(partitura: string, titulo: string): Promise<void> {
  abrirArchivo(new File([leerPartituraDePrueba(partitura) as Uint8Array<ArrayBuffer>], partitura));
  await vi.waitFor(() => expect(raiz.querySelector('h1')?.textContent).toBe(titulo));
  fotograma();
}

/**
 * Ocho compases de negras. A 120 los dos primeros y a 90 desde el 3, que empieza en el segundo 4,000.
 * El 4 empieza en el 6,667 y el 5, en el 9,333. Todas las notas van al aire en la cuerda más aguda.
 */
export const abrirQuinteto = () => abrir('quinteto.gp', 'Ejercicio de prueba');
/** Ocho compases de negras a 120, de 2 segundos cada uno. Los cuatro primeros se repiten: dura 24 segundos. */
export const abrirRepeticiones = () => abrir('repeticiones.gp', 'Con repeticiones');

export function opcionDeTocar(pista: string): HTMLInputElement {
  const opcion = raiz.querySelector<HTMLInputElement>(`input[type="radio"][aria-label="Tocar ${pista}"]`);
  if (!opcion) throw new Error(`No se puede elegir la pista "${pista}"`);
  return opcion;
}

export function elegir(pista: string): void {
  opcionDeTocar(pista).click();
  fotograma();
}

export const seVe = (elemento: Element) => elemento.isConnected && !elemento.closest('[hidden]');
export const textoDe = (elemento: Element) => (elemento.textContent ?? '').replace(/\s+/g, ' ').trim();

export function buscarBoton(nombre: string): HTMLButtonElement | undefined {
  return [...raiz.querySelectorAll('button')].find(
    (boton) => seVe(boton) && (boton.getAttribute('aria-label') ?? textoDe(boton)) === nombre,
  );
}

export function boton(nombre: string): HTMLButtonElement {
  const encontrado = buscarBoton(nombre);
  if (!encontrado) throw new Error(`No se ve ningún botón "${nombre}"`);
  return encontrado;
}

export function pulsar(nombre: string): void {
  boton(nombre).click();
  fotograma();
}

export function compasVisible(): string | undefined {
  return [...raiz.querySelectorAll('*')]
    .filter(seVe)
    .map(textoDe)
    .find((texto) => /^Compás \d+ de \d+$/.test(texto));
}

export const autopistasVisibles = () => autopistas.filter(({ contenedor, destruida }) => !destruida && seVe(contenedor));

export function vista(): Vista {
  const visibles = autopistasVisibles();
  if (visibles.length !== 1) throw new Error(`Se esperaba una autopista a la vista y hay ${visibles.length}`);
  const { ultimaVista } = visibles[0]!;
  if (!ultimaVista) throw new Error('La autopista está a la vista, pero no se ha pintado');
  return ultimaVista;
}

/** Segundos que faltan para la próxima nota, o `null` si no se ve ninguna que no haya llegado. */
export function faltanParaLaProxima(): number | null {
  const porLlegar = vista()
    .notas.map(({ faltan }) => faltan)
    .filter((faltan) => faltan > -0.001);
  return porLlegar.length === 0 ? null : Math.min(...porLlegar);
}

/** Lo que el usuario ve del punto de la canción. */
export const estado = () => ({
  enMarcha: buscarBoton('Pausar') !== undefined && buscarBoton('Reproducir') === undefined,
  compas: compasVisible(),
  proxima: faltanParaLaProxima(),
});

export const cerca = (segundos: number) => expect.closeTo(segundos, 3);

/** La cuenta atrás está activada al principio. El botón solo se ve con una pista elegida. */
export function desactivarCuenta(): void {
  expect(boton('Cuenta atrás').getAttribute('aria-pressed')).toBe('true');
  pulsar('Cuenta atrás');
}

export const minimapa = () => raiz.querySelector<HTMLElement>('[role="slider"]')!;
