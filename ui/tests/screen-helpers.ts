import { expect, vi } from 'vitest';
import type { Highway } from '../src/highway';
import { createScreen } from '../src/screen';
import { readTestScore } from './helpers';

// Cada archivo de test simula '../src/autopista', porque el módulo real carga Three.js.

type View = Parameters<Highway['draw']>[0];

interface FakeHighway {
  container: HTMLElement;
  lastView: View | null;
  destroyed: boolean;
}

export let root: HTMLElement;
/** En segundos. Solo la mueve el test, y no empieza en 0, como tampoco lo hace la del navegador. */
let clock: number;
let frameCallbacks: (() => void)[];
export let highways: FakeHighway[];

function createFakeHighway(container: HTMLElement): Highway {
  const fake: FakeHighway = { container, lastView: null, destroyed: false };
  highways.push(fake);
  return {
    draw: (view) => {
      if (fake.destroyed) throw new Error('Se ha pintado una autopista ya destruida');
      fake.lastView = view;
    },
    destroy: () => {
      fake.destroyed = true;
    },
  };
}

export function startApp(createHighway: (container: HTMLElement) => Highway = createFakeHighway): void {
  clock = 1000;
  frameCallbacks = [];
  highways = [];
  root = document.createElement('main');
  document.body.replaceChildren(root);
  createScreen(root, { now: () => clock, onEachFrame: (draw) => frameCallbacks.push(draw), createHighway });
}

export function frame(): void {
  frameCallbacks.forEach((draw) => draw());
}

export function elapse(secondCount: number): void {
  clock += secondCount;
  frame();
}

export function openFile(file: File): void {
  const selector = root.querySelector<HTMLInputElement>('input[type="file"]')!;
  // jsdom no deja construir un FileList.
  Object.defineProperty(selector, 'files', { configurable: true, value: [file] });
  selector.dispatchEvent(new Event('change', { bubbles: true }));
}

export async function open(score: string, title: string): Promise<void> {
  openFile(new File([readTestScore(score) as Uint8Array<ArrayBuffer>], score));
  await vi.waitFor(() => expect(root.querySelector('h1')?.textContent).toBe(title));
  frame();
}

/**
 * Ocho compases de negras. A 120 los dos primeros y a 90 desde el 3, que empieza en el segundo 4,000.
 * El 4 empieza en el 6,667 y el 5, en el 9,333. Todas las notas van al aire en la cuerda más aguda.
 */
export const openQuintet = () => open('quintet.gp', 'Ejercicio de prueba');
/** Ocho compases de negras a 120, de 2 segundos cada uno. Los cuatro primeros se repiten: dura 24 segundos. */
export const openRepeats = () => open('repeats.gp', 'Con repeticiones');

export function playOption(track: string): HTMLInputElement {
  const option = root.querySelector<HTMLInputElement>(`input[type="radio"][aria-label="Tocar ${track}"]`);
  if (!option) throw new Error(`No se puede elegir la pista "${track}"`);
  return option;
}

export function select(track: string): void {
  playOption(track).click();
  frame();
}

export const isVisible = (element: Element) => element.isConnected && !element.closest('[hidden]');
export const textOf = (element: Element) => (element.textContent ?? '').replace(/\s+/g, ' ').trim();

export function findButton(name: string): HTMLButtonElement | undefined {
  return [...root.querySelectorAll('button')].find(
    (button) => isVisible(button) && (button.getAttribute('aria-label') ?? textOf(button)) === name,
  );
}

export function button(name: string): HTMLButtonElement {
  const found = findButton(name);
  if (!found) throw new Error(`No se ve ningún botón "${name}"`);
  return found;
}

export function click(name: string): void {
  button(name).click();
  frame();
}

export function visibleBar(): string | undefined {
  return [...root.querySelectorAll('*')]
    .filter(isVisible)
    .map(textOf)
    .find((text) => /^Compás \d+ de \d+$/.test(text));
}

export const visibleHighways = () => highways.filter(({ container, destroyed }) => !destroyed && isVisible(container));

export function view(): View {
  const visibleNotes = visibleHighways();
  if (visibleNotes.length !== 1) throw new Error(`Se esperaba una autopista a la vista y hay ${visibleNotes.length}`);
  const { lastView } = visibleNotes[0]!;
  if (!lastView) throw new Error('La autopista está a la vista, pero no se ha pintado');
  return lastView;
}

/** Segundos que faltan para la próxima nota, o `null` si no se ve ninguna que no haya llegado. */
export function timeToNextNote(): number | null {
  const upcoming = view()
    .notes.map(({ timeLeft }) => timeLeft)
    .filter((timeLeft) => timeLeft > -0.001);
  return upcoming.length === 0 ? null : Math.min(...upcoming);
}

/** Lo que el usuario ve del punto de la canción. */
export const state = () => ({
  isPlaying: findButton('Pausar') !== undefined && findButton('Reproducir') === undefined,
  bar: visibleBar(),
  nextNote: timeToNextNote(),
});

export const near = (secondCount: number) => expect.closeTo(secondCount, 3);

/** La cuenta atrás está activada al principio. El botón solo se ve con una pista elegida. */
export function disableCountIn(): void {
  expect(button('Cuenta atrás').getAttribute('aria-pressed')).toBe('true');
  click('Cuenta atrás');
}

export const minimap = () => root.querySelector<HTMLElement>('[role="slider"]')!;
