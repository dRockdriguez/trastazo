import { expect, vi } from 'vitest';
import type { DrumsView, Highway, StringsView, View } from '../src/highway';
import type { LibraryEnvironment, VideoEnvironment } from '../src/playback-panel';
import { createScreen } from '../src/screen';
import type { DrumHitReading, NoteMarks, SoundBridge, SoundCommand, SoundState, TunerReading } from '../src/sound-bridge';
import { isVisible } from './fake-dialog';
import { readTestScore } from './helpers';

export { isVisible };

// Cada archivo de test simula '../src/highway', porque el módulo real carga Three.js.

interface FakeHighway {
  container: HTMLElement;
  /** Lleva en `data-paint` cuántas veces se ha pintado. */
  canvas: HTMLCanvasElement;
  lastView: View | null;
  destroyed: boolean;
}

export let root: HTMLElement;
/** En segundos. Solo la mueve el test, y no empieza en 0, como tampoco lo hace la del navegador. */
let clock: number;
/** Lo que el reloj de la canción se separa del de la página, en segundos. */
let clockCorrection: number;
/** Segundos que tarda en tomar efecto una orden del juego. */
let lead: number;
let frameCallbacks: (() => void)[];
export let highways: FakeHighway[];

export function createFakeHighway(container: HTMLElement): Highway {
  const canvas = document.createElement('canvas');
  const fake: FakeHighway = { container, canvas, lastView: null, destroyed: false };
  highways.push(fake);
  let paint = 0;
  return {
    canvas,
    draw: (view) => {
      if (fake.destroyed) throw new Error('Se ha pintado una autopista ya destruida');
      fake.lastView = view;
      canvas.dataset.paint = String(++paint);
    },
    destroy: () => {
      fake.destroyed = true;
    },
  };
}

function prepareRoot(): void {
  clock = 1000;
  clockCorrection = 0;
  lead = 0;
  frameCallbacks = [];
  highways = [];
  root = document.createElement('main');
  document.body.replaceChildren(root);
}

/** Abre la app con el entorno del navegador, sin reloj ni autopista de prueba. */
export function startAppInBrowser(): void {
  prepareRoot();
  createScreen(root);
}

/**
 * `sound` es el puente con la app de escritorio. Sin él, la página está en el navegador.
 * `video`, lo que hace falta para grabar, que en el navegador tampoco está.
 * `library`, lo que hace falta para la biblioteca. Sin ella, la primera pantalla es la preparación.
 */
export function startApp(
  createHighway: (container: HTMLElement) => Highway = createFakeHighway,
  sound: SoundBridge | null = null,
  video: VideoEnvironment | null = null,
  library: LibraryEnvironment | null = null,
): void {
  prepareRoot();
  createScreen(root, {
    now: songClock,
    lead: () => lead,
    frameNow: () => clock,
    onEachFrame: (draw) => frameCallbacks.push(draw),
    createHighway,
    sound,
    video,
    library,
  });
}

export type SongCommand = Extract<SoundCommand, { type: 'loadSong' | 'setTransport' }>;

const isSongCommand = (command: SoundCommand): command is SongCommand =>
  command.type === 'loadSong' || command.type === 'setTransport';

export type CheckedNotesCommand = Extract<SoundCommand, { type: 'setCheckedNotes' }>;

const isCheckedNotes = (command: SoundCommand): command is CheckedNotesCommand => command.type === 'setCheckedNotes';

export type CheckedDrumsCommand = Extract<SoundCommand, { type: 'setCheckedDrums' }>;

const isCheckedDrums = (command: SoundCommand): command is CheckedDrumsCommand => command.type === 'setCheckedDrums';

/** Lo que haría la app de escritorio al otro lado del puente. */
export interface FakeDesktopApp {
  bridge: SoundBridge;
  /** Las órdenes que ha mandado la página, sin las medidas de imágenes, las de la canción ni las notas a comprobar. */
  commands(): SoundCommand[];
  /** Las que mueven la canción en el motor, en el orden en que han llegado. */
  songCommands(): SongCommand[];
  /** Las notas a comprobar, en el orden en que han llegado. */
  checkedNotes(): CheckedNotesCommand[];
  /** Los golpes de batería a comprobar, en el orden en que han llegado. */
  checkedDrums(): CheckedDrumsCommand[];
  frameReports(): Extract<SoundCommand, { type: 'reportFrames' }>[];
  stateSubscriptions(): number;
  /** Manda el estado completo: el anterior con estos cambios. */
  sendState(changes?: Partial<SoundState>): void;
  sendInputLevel(peak: number): void;
  /** Manda resultados de las últimas notas que ha pedido comprobar la página. `early` son golpes adelantados. */
  sendNoteMarks(marks: NoteMarks['marks'], early?: number[]): void;
  /** Lo que oye el afinador, en hercios, o null. */
  sendTunerReading(hz: number | null): void;
  /** Un golpe de la batería: el número MIDI y la pieza que tiene asignada, o null. */
  sendDrumHit(hit: DrumHitReading): void;
}

export function createFakeDesktopApp(initialState: SoundState): FakeDesktopApp {
  const stateListeners: ((state: SoundState) => void)[] = [];
  const levelListeners: ((peak: number) => void)[] = [];
  const sent: SoundCommand[] = [];
  const markListeners: ((marks: NoteMarks) => void)[] = [];
  const readingListeners: ((reading: TunerReading) => void)[] = [];
  const hitListeners: ((hit: DrumHitReading) => void)[] = [];
  let current = initialState;
  return {
    bridge: {
      onState: (listener) => void stateListeners.push(listener),
      onInputLevel: (listener) => void levelListeners.push(listener),
      onAudioClock: () => {},
      onNoteMarks: (listener) => void markListeners.push(listener),
      onTunerReading: (listener) => void readingListeners.push(listener),
      onDrumHit: (listener) => void hitListeners.push(listener),
      send: (command) => void sent.push(command),
    },
    commands: () =>
      sent.filter(
        (command) =>
          command.type !== 'reportFrames' &&
          !isSongCommand(command) &&
          !isCheckedNotes(command) &&
          !isCheckedDrums(command),
      ),
    checkedNotes: () => sent.filter(isCheckedNotes),
    checkedDrums: () => sent.filter(isCheckedDrums),
    songCommands: () => sent.filter(isSongCommand),
    frameReports: () => sent.filter((command) => command.type === 'reportFrames'),
    stateSubscriptions: () => stateListeners.length,
    sendState(changes = {}) {
      current = { ...current, ...changes };
      // Cada mensaje llega como un objeto nuevo.
      for (const listener of stateListeners) listener(structuredClone(current));
      frame();
    },
    sendNoteMarks(marks, early) {
      const { target } = sent.filter(isCheckedNotes).at(-1)!;
      for (const listener of markListeners) listener({ target, marks, ...(early && { early }) });
      frame();
    },
    sendTunerReading(hz) {
      for (const listener of readingListeners) listener({ hz });
      frame();
    },
    sendDrumHit(hit) {
      for (const listener of hitListeners) listener(hit);
      frame();
    },
    sendInputLevel(peak) {
      for (const listener of levelListeners) listener(peak);
      frame();
    },
  };
}

export function frame(): void {
  frameCallbacks.forEach((draw) => draw());
}

export const focused = () => document.activeElement ?? document.body;

/** Aprieta o suelta la barra espaciadora donde esté el foco. */
export function key(type: 'keydown' | 'keyup', init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent(type, { code: 'Space', key: ' ', bubbles: true, cancelable: true, ...init });
  focused().dispatchEvent(event);
  frame();
  return event;
}

export function pressSpace(): void {
  key('keydown');
  key('keyup');
}

export function elapse(secondCount: number): void {
  clock += secondCount;
  frame();
}

/** Pasa el tiempo con la ventana minimizada: no se pinta ningún fotograma. */
export function elapseMinimized(secondCount: number): void {
  clock += secondCount;
}

/** Adelanta el reloj de la canción, como al corregirlo con el del audio, sin que pase el tiempo. */
export function correctClock(secondCount: number): void {
  clockCorrection += secondCount;
}

/** La hora de la canción, en segundos. */
export const songClock = () => clock + clockCorrection;

/** Como al cambiar el retardo de la salida de audio. */
export function setLead(secondCount: number): void {
  lead = secondCount;
}

function stage(name: string): HTMLElement {
  const section = root.querySelector<HTMLElement>(`section[aria-label="${name}"]`);
  if (!section) throw new Error(`No existe la pantalla "${name}"`);
  return section;
}

export const preparation = () => stage('Preparación');
export const game = () => stage('Juego');

/** Pasa al juego con la pista ya elegida. */
export function play(): void {
  if (button('Tocar').disabled) throw new Error('El botón "Tocar" está desactivado');
  click('Tocar');
}

/** Vuelve a la preparación, si no está ya en ella. */
export function goToPreparation(): void {
  if (findButton('Volver a la preparación')) click('Volver a la preparación');
}

/** El archivo se abre desde la preparación. */
export function openFile(file: File): void {
  goToPreparation();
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

/** Elige la pista en la preparación y pasa al juego. */
export function select(track: string): void {
  goToPreparation();
  playOption(track).click();
  play();
}

/** El panel plegable que tiene ese título. */
export function foldingPanel(title: string): HTMLDetailsElement {
  const panel = [...root.querySelectorAll('details')].find(
    (candidate) => textOf(candidate.querySelector('summary')!) === title,
  );
  if (!panel) throw new Error(`No existe el panel plegable "${title}"`);
  return panel;
}

/** Los interruptores de las pistas que tiene el panel «Pistas» del juego. */
export const trackSwitches = () => [
  ...foldingPanel('Pistas').querySelectorAll<HTMLInputElement>('input[type="checkbox"]'),
];

export function trackSwitch(track: string): HTMLInputElement {
  const found = trackSwitches().find((control) => control.getAttribute('aria-label') === `Activar ${track}`);
  if (!found) throw new Error(`No hay ningún interruptor para la pista "${track}"`);
  return found;
}

/** Texto de los mensajes de estado a la vista, o una cadena vacía si no hay ninguno. */
export const statusMessage = () =>
  [...root.querySelectorAll('[role="status"]')].filter(isVisible).map(textOf).join(' ').trim();

export function damagedFile(): File {
  const complete = readTestScore('quintet.gp');
  return new File([complete.slice(0, complete.length / 2) as Uint8Array<ArrayBuffer>], 'cortado.gp');
}

export const textOf = (element: Element) => (element.textContent ?? '').replace(/\s+/g, ' ').trim();

export function findButton(name: string): HTMLButtonElement | undefined {
  return [...root.querySelectorAll('button')].find(
    (button) => isVisible(button) && (button.getAttribute('aria-label') ?? textOf(button)) === name,
  );
}

/** El nombre con el que un lector de pantalla anuncia el control. */
export function accessibleName(element: HTMLElement): string {
  const label = element.getAttribute('aria-label');
  if (label !== null) return label;
  const labelledBy = element.getAttribute('aria-labelledby');
  const source = labelledBy
    ? document.getElementById(labelledBy)
    : (element as HTMLInputElement | HTMLSelectElement).labels?.[0];
  const copy = source?.cloneNode(true) as HTMLElement | undefined;
  // Con el control dentro de su etiqueta, sus opciones no son parte del nombre.
  copy?.querySelectorAll('select, input').forEach((control) => control.remove());
  return (copy?.textContent ?? '').trim();
}

export const findVisible = <E extends HTMLElement>(selector: string, name: string): E[] =>
  [...root.querySelectorAll<E>(selector)].filter((found) => isVisible(found) && accessibleName(found) === name);

export function visible<E extends HTMLElement>(selector: string, name: string): E {
  const found = findVisible<E>(selector, name);
  if (found.length !== 1) throw new Error(`Se esperaba un "${name}" a la vista y hay ${found.length}`);
  return found[0]!;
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

export const isSoundOpen = () => findVisible('section', 'Sonido').length > 0;

/** Abre el panel «Sonido» de la preparación, que empieza cerrado. Solo en la app. */
export function openSound(): void {
  if (!isSoundOpen()) click('Sonido');
}

export function visibleBar(): string | undefined {
  return [...root.querySelectorAll('*')]
    .filter(isVisible)
    .map(textOf)
    .find((text) => /^Compás \d+ de \d+$/.test(text));
}

export const visibleHighways = () => highways.filter(({ container, destroyed }) => !destroyed && isVisible(container));

function currentView(): View {
  const shown = visibleHighways();
  if (shown.length !== 1) throw new Error(`Se esperaba una autopista a la vista y hay ${shown.length}`);
  const { lastView } = shown[0]!;
  if (!lastView) throw new Error('La autopista está a la vista, pero no se ha pintado');
  return lastView;
}

/** Lo que pinta la autopista de guitarra o bajo. */
export function view(): StringsView {
  const shown = currentView();
  if (shown.kind === 'drums') throw new Error('Se esperaban cuerdas y la autopista muestra la batería');
  return shown;
}

export function drumsView(): DrumsView {
  const shown = currentView();
  if (shown.kind !== 'drums') throw new Error('Se esperaba la batería y la autopista muestra cuerdas');
  return shown;
}

/** Segundos que faltan para la próxima nota o golpe, o `null` si no se ve ninguno que no haya llegado. */
export function timeToNextNote(): number | null {
  const shown = currentView();
  const items = shown.kind === 'drums' ? shown.hits : shown.notes;
  const upcoming = items.map(({ timeLeft }) => timeLeft).filter((timeLeft) => timeLeft > -0.001);
  return upcoming.length === 0 ? null : Math.min(...upcoming);
}

/** Lo que el usuario ve del punto de la canción. */
export const state = () => ({
  isPlaying: findButton('Pausar') !== undefined && findButton('Reproducir') === undefined,
  bar: visibleBar(),
  nextNote: timeToNextNote(),
});

export const near = (secondCount: number) => expect.closeTo(secondCount, 3);

/** La cuenta atrás está activada al principio. El botón solo se ve en el juego. */
export function disableCountIn(): void {
  expect(button('Cuenta atrás').getAttribute('aria-pressed')).toBe('true');
  click('Cuenta atrás');
}

export const minimap = () => root.querySelector<HTMLElement>('[role="slider"]')!;

const PIXELS_PER_SECOND = 20;

/** Aprieta en un segundo de la canción y suelta en otro. */
export function drag(from: number, to: number, duration: number): void {
  const element = minimap();
  // jsdom no calcula medidas ni captura el puntero.
  element.getBoundingClientRect = () => new DOMRect(0, 0, duration * PIXELS_PER_SECOND, 40);
  element.setPointerCapture = () => {};
  element.releasePointerCapture = () => {};
  element.hasPointerCapture = () => true;
  const pointer = (kind: string, seconds: number, button: number, buttons: number): void => {
    const clientX = seconds * PIXELS_PER_SECOND;
    const event = new MouseEvent(kind, { bubbles: true, cancelable: true, clientX, button, buttons });
    Object.defineProperties(event, { pointerId: { value: 1 }, isPrimary: { value: true }, pointerType: { value: 'mouse' } });
    element.dispatchEvent(event);
  };
  pointer('pointerdown', from, 0, 1);
  if (to !== from) pointer('pointermove', to, -1, 1);
  pointer('pointerup', to, 0, 0);
  frame();
}

/** Orden, desde 0, de los bloques que el minimapa muestra como trozo. */
export const loopBlocks = () =>
  [...minimap().querySelectorAll('rect')].flatMap((block, index) =>
    block.classList.contains('in-loop') ? [index] : [],
  );

/** Segundo de la canción en `repeats.gp`, donde todos los compases duran 2: el compás actual y lo que le falta. */
export function seconds(): number {
  const timeLeft = view().barBoundaries.find((limit) => limit > 0.001);
  if (timeLeft === undefined) throw new Error('La canción ha terminado');
  return Number(minimap().getAttribute('aria-valuenow')) * 2 - timeLeft;
}

/** El número de la cuenta atrás, o null si no se ve. */
export function countIn(): string | null {
  const element = root.querySelector('.count-in');
  return element && isVisible(element) ? textOf(element) : null;
}

function slider(name: string): HTMLInputElement {
  return visible<HTMLInputElement>('input[type="range"]', name);
}

function chooseOn(control: HTMLInputElement, percentage: number): void {
  control.value = String(percentage);
  control.dispatchEvent(new Event('input', { bubbles: true }));
  control.dispatchEvent(new Event('change', { bubbles: true }));
  frame();
}

export const speed = () => slider('Velocidad');
export const chooseSpeed = (percentage: number) => chooseOn(speed(), percentage);

export const spacing = () => slider('Separación entre notas');
export const chooseSpacing = (percentage: number) => chooseOn(spacing(), percentage);

/** La separación con que se pinta la autopista, de cualquier instrumento: 1 es el 100 %. */
export const drawnSeparation = () => currentView().separation;
