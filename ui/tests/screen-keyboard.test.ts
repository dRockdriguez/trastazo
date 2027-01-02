import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LibrarySong } from '../src/library-bridge';
import type { SoundState } from '../src/sound-bridge';
import { installFakeDialogs, pressEscape } from './fake-dialog';
import { createFakeLibraryApp, type FakeLibraryApp } from './fake-library';
import { readTestScore } from './helpers';
import {
  button,
  click,
  createFakeDesktopApp,
  createFakeHighway,
  disableCountIn,
  elapse,
  focused,
  foldingPanel,
  game,
  isVisible,
  key,
  minimap,
  openQuintet,
  openSound,
  play,
  playOption,
  preparation,
  root,
  select,
  speed,
  startApp,
  startAppInBrowser,
  state,
  statusMessage,
  textOf,
  timeToNextNote,
  visible,
} from './screen-helpers';

/** Deja el quinteto con tres pistas: guitarra, voz y bajo, como en el escenario «Elegir y tocar». */
const trio = vi.hoisted(() => ({ on: false }));
vi.mock('../src/score-reader', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/score-reader')>();
  return {
    ...real,
    parseScore: (bytes: Uint8Array) => {
      const score = real.parseScore(bytes);
      const [guitar, bass, , voice] = score.tracks;
      return trio.on ? { ...score, tracks: [guitar!, voice!, bass!] } : score;
    },
  };
});

vi.mock('../src/highway', async () => ({ createHighway: (await import('./screen-helpers')).createFakeHighway }));

const SONG: LibrarySong = {
  id: 'quinteto',
  fileName: 'quintet.gp',
  title: 'Ejercicio de prueba',
  artist: 'Trastazo',
  instruments: ['guitar'],
  folderId: null,
  timesPlayed: 0,
  secondsPlayed: 0,
  lastPlayedAt: null,
  lastTrack: null,
};

const SOUND: SoundState = {
  system: 'mac',
  inputKind: 'audio',
  input: { selected: null, connected: false, options: [] },
  output: { selected: null, connected: false, options: [] },
  drums: { selected: null, connected: false, options: [] },
  drumLearning: null,
  plugins: [],
  plugin: { selected: null, status: 'none' },
  canListen: false,
  listening: false,
  volume: 50,
  masterVolume: 100,
  metronomeVolume: 50,
  tracksPanelOpen: true,
  noteSpacing: 150,
  notices: [],
};

const QUINTET = ['Guitarra solista', 'Bajo', 'Batería', 'Voz', 'Teclado'];

/** Los elementos que la pantalla ha pedido dejar a la vista, en orden. */
let scrolled: Element[] = [];

beforeEach(() => {
  trio.on = false;
  scrolled = [];
  // jsdom no desplaza nada.
  HTMLElement.prototype.scrollIntoView = function (this: Element) {
    scrolled.push(this);
  };
});

/** Aprieta y suelta una tecla donde esté el foco. Devuelve la pulsación. */
function press(name: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const down = key('keydown', { key: name, code: name, ...init });
  key('keyup', { key: name, code: name, ...init });
  return down;
}

const down = (init?: KeyboardEventInit) => press('ArrowDown', init);
const up = (init?: KeyboardEventInit) => press('ArrowUp', init);
const enter = (init?: KeyboardEventInit) => press('Enter', init);
const escape = (init?: KeyboardEventInit) => press('Escape', init);

const chosen = (tracks = QUINTET) => tracks.filter((track) => playOption(track).checked);

const inGame = () => isVisible(game());
const inPreparation = () => isVisible(preparation());
const libraryScreen = () => root.querySelector<HTMLElement>('section[aria-label="Biblioteca"]')!;
const inLibrary = () => isVisible(libraryScreen());

function startLibraryApp(): FakeLibraryApp {
  const app = createFakeLibraryApp();
  startApp(createFakeHighway, null, null, app.environment);
  app.send({ type: 'library', folders: [], songs: [SONG] });
  return app;
}

/** La app con biblioteca, con la preparación del quinteto recién abierta. */
async function startInLibraryPreparation(): Promise<FakeLibraryApp> {
  const app = startLibraryApp();
  click(SONG.title);
  const data = Buffer.from(readTestScore(SONG.fileName)).toString('base64');
  app.send({ type: 'songContent', id: SONG.id, data });
  await vi.waitFor(() => expect(inPreparation()).toBe(true));
  return app;
}

async function startInBrowser(): Promise<void> {
  startAppInBrowser();
  await openQuintet();
}

/** En el navegador, con autopista y reloj de prueba. */
async function startWithClock(): Promise<void> {
  startApp();
  await openQuintet();
}

describe('Elegir pista y tocar con el teclado', () => {
  it('Elegir y tocar: abajo, abajo y Enter eligen la guitarra, después el bajo saltando la voz, y pasan al juego', async () => {
    trio.on = true;
    await startWithClock();
    const tracks = ['Guitarra solista', 'Voz', 'Bajo'];
    expect(chosen(tracks)).toEqual([]);

    expect(down().defaultPrevented).toBe(true);
    expect(chosen(tracks)).toEqual(['Guitarra solista']);
    down();
    expect(chosen(tracks)).toEqual(['Bajo']);
    expect(enter().defaultPrevented).toBe(true);

    expect(inGame()).toBe(true);
    expect(textOf(game().querySelector('header p')!)).toBe('Bajo');
  });

  it('Elegir y tocar: dan la vuelta en los dos extremos', async () => {
    await startInBrowser();
    playOption('Batería').click();

    down();
    expect(chosen()).toEqual(['Guitarra solista']);
    up();
    expect(chosen()).toEqual(['Batería']);
    up();
    expect(chosen()).toEqual(['Bajo']);
  });

  it('Elegir y tocar: sin pista elegida, arriba elige la última que se puede tocar', async () => {
    await startInBrowser();

    up();

    expect(chosen()).toEqual(['Batería']);
  });

  it('Elegir y tocar: se ven los datos de la pista elegida con las flechas y «Tocar» queda activado', async () => {
    await startInBrowser();

    down();

    expect(textOf(playOption('Guitarra solista').closest('li')!)).toContain('Tempo inicial: 120');
    expect(button('Tocar').disabled).toBe(false);
  });

  it('Doce pistas y nombres largos: la pista elegida con las flechas queda a la vista', async () => {
    await startInBrowser();

    for (const track of ['Guitarra solista', 'Bajo', 'Batería']) {
      scrolled = [];
      down();

      const option = playOption(track);
      const isShown = focused() === option || scrolled.some((element) => element.contains(option));
      expect(isShown, track).toBe(true);
    }
  });

  it('Elegir y tocar: con la app, la pista elegida con las flechas se guarda como con el ratón', async () => {
    const app = await startInLibraryPreparation();

    down();
    down();

    expect(app.commands().filter((command) => command.type === 'setSongTrack')).toEqual([
      { type: 'setSongTrack', id: SONG.id, track: 0 },
      { type: 'setSongTrack', id: SONG.id, track: 1 },
    ]);
  });

  it('Elegir y tocar: con el foco en un botón, las flechas eligen pista', async () => {
    await startInLibraryPreparation();
    button('Volver a la biblioteca').focus();

    down();

    expect(chosen()).toEqual(['Guitarra solista']);
  });

  it('Elegir y tocar: con el foco en una pista, Enter toca', async () => {
    await startWithClock();
    playOption('Bajo').click();
    playOption('Bajo').focus();

    enter();

    expect(inGame()).toBe(true);
  });

  it('Sin pista elegida: Enter deja en la preparación y se ve que falta elegir la pista', async () => {
    await startInLibraryPreparation();

    enter();

    expect(inPreparation()).toBe(true);
    expect(inGame()).toBe(false);
    expect(statusMessage()).toMatch(/falta elegir la pista/i);
  });

  it('Sobre otro botón, Enter hace lo propio del botón y no toca', async () => {
    await startInLibraryPreparation();
    playOption('Bajo').click();
    button('Volver a la biblioteca').focus();

    const event = enter();

    // Sin evitarlo, el navegador acciona el botón.
    expect(event.defaultPrevented).toBe(false);
    expect(inGame()).toBe(false);
  });

  it.each(['select', 'input[type="range"]'])(
    'Sobre una lista o un deslizador (%s), las flechas y Enter hacen lo propio del control',
    async (selector) => {
      const app = createFakeDesktopApp(SOUND);
      startApp(createFakeHighway, app.bridge);
      app.sendState();
      await openQuintet();
      playOption('Bajo').click();
      openSound();
      const control = [...preparation().querySelectorAll<HTMLElement>(selector)].find(isVisible)!;
      control.focus();
      expect(focused()).toBe(control);

      const events = [down(), up(), enter()];

      expect(events.map((event) => event.defaultPrevented)).toEqual([false, false, false]);
      expect(chosen()).toEqual(['Bajo']);
      expect(inGame()).toBe(false);
    },
  );

  it.each<[string, KeyboardEventInit]>([
    ['repetida', { repeat: true }],
    ['con Ctrl', { ctrlKey: true }],
    ['con Comando', { metaKey: true }],
    ['con Alt', { altKey: true }],
  ])('Tecla %s: ni las flechas eligen ni Enter toca', async (_name, init) => {
    await startWithClock();
    playOption('Bajo').click();

    down(init);
    up(init);
    enter(init);

    expect(chosen()).toEqual(['Bajo']);
    expect(inPreparation()).toBe(true);
  });

  it('En el juego, las flechas y Enter no hacen nada de la preparación', async () => {
    await startWithClock();
    select('Bajo');

    const events = [down(), up(), enter()];

    expect(events.map((event) => event.defaultPrevented)).toEqual([false, false, false]);
    expect(inGame()).toBe(true);
    expect(chosen()).toEqual(['Bajo']);
  });

  it('En la biblioteca, las flechas y Enter no hacen nada', () => {
    startLibraryApp();

    const events = [down(), up(), enter()];

    expect(events.map((event) => event.defaultPrevented)).toEqual([false, false, false]);
    expect(inLibrary()).toBe(true);
  });
});

describe('Volver con Esc', () => {
  it('Del juego a la biblioteca: el primer Esc deja la preparación con la canción en pausa y el segundo, la biblioteca', async () => {
    const app = await startInLibraryPreparation();
    select('Guitarra solista');
    disableCountIn();
    press(' ', { code: 'Space' });
    elapse(3);
    expect(state().isPlaying).toBe(true);
    const point = timeToNextNote();

    escape();

    expect(inPreparation()).toBe(true);
    elapse(10);
    play();
    expect(state().isPlaying).toBe(false);
    expect(timeToNextNote()).toEqual(point);

    escape();
    escape();

    expect(inLibrary()).toBe(true);
    expect(app.commands().at(-1)).toEqual({ type: 'requestLibrary' });
  });

  it.each<[string, () => HTMLElement]>([
    ['el minimapa', () => minimap()],
    ['un deslizador', () => speed()],
    ['el título del panel «Pistas», que viene abierto', () => foldingPanel('Pistas').querySelector('summary')!],
  ])('Del juego a la preparación con el foco en %s', async (_name, control) => {
    await startWithClock();
    select('Guitarra solista');
    control().focus();

    escape();

    expect(inPreparation()).toBe(true);
  });

  it('De la preparación a la biblioteca con el foco en una pista, como su botón', async () => {
    const app = await startInLibraryPreparation();
    playOption('Bajo').click();
    playOption('Bajo').focus();

    escape();

    expect(inLibrary()).toBe(true);
    expect(app.commands().at(-1)).toEqual({ type: 'requestLibrary' });
  });

  it('En el navegador, Esc no sale de la preparación', async () => {
    await startInBrowser();

    escape();

    expect(inPreparation()).toBe(true);
    expect(visible('input[type="file"]', 'Abrir partitura')).toBeTruthy();
  });

  it('En el navegador, Esc vuelve del juego a la preparación y no sale de ella', async () => {
    await startWithClock();
    select('Bajo');

    escape();
    escape();

    expect(inPreparation()).toBe(true);
  });

  it('Tecla mantenida: llega a la preparación y no sale de ella', async () => {
    await startInLibraryPreparation();
    select('Bajo');

    key('keydown', { key: 'Escape', code: 'Escape' });
    for (let repetition = 0; repetition < 3; repetition++) key('keydown', { key: 'Escape', code: 'Escape', repeat: true });
    key('keyup', { key: 'Escape', code: 'Escape' });

    expect(inPreparation()).toBe(true);
    expect(inLibrary()).toBe(false);
  });

  it.each<[string, KeyboardEventInit]>([
    ['Ctrl', { ctrlKey: true }],
    ['Comando', { metaKey: true }],
    ['Alt', { altKey: true }],
  ])('Esc con %s no vuelve', async (_name, init) => {
    await startInLibraryPreparation();
    select('Bajo');

    escape(init);

    expect(inGame()).toBe(true);
  });

  it('Lista o ventana abierta: con la confirmación de quitar una canción, Esc solo la cierra', () => {
    installFakeDialogs();
    const app = startLibraryApp();
    click(`Quitar ${SONG.title}`);
    expect(root.querySelector('dialog[open]')).not.toBeNull();

    pressEscape();

    expect(root.querySelector('dialog[open]')).toBeNull();
    expect(inLibrary()).toBe(true);
    expect(app.commands().filter((command) => command.type === 'removeSong')).toEqual([]);
  });

  it('Espacio sigue igual: después de ir y volver con Esc, pausa y sigue en el juego', async () => {
    await startWithClock();
    select('Guitarra solista');
    disableCountIn();
    escape();
    play();

    press(' ', { code: 'Space' });
    expect(state().isPlaying).toBe(true);
    press(' ', { code: 'Space' });
    expect(state().isPlaying).toBe(false);
  });
});

/** Cada rótulo de las teclas, junto a su `<kbd>`. */
const shownKeys = () =>
  [...preparation().querySelectorAll('kbd')]
    .filter(isVisible)
    .map((each) => textOf(each.parentElement!));

describe('Teclas a la vista', () => {
  it('App y navegador: en la app se lee «Elegir pista», «Tocar» y «Volver» junto a sus teclas', async () => {
    await startInLibraryPreparation();

    const keys = shownKeys().join(' | ');

    expect(keys).toMatch(/↑[^|]*↓[^|]*Elegir pista/);
    expect(keys).toMatch(/Enter[^|]*Tocar/);
    expect(keys).toMatch(/Esc[^|]*Volver/);
  });

  it('App y navegador: en el navegador se leen las dos primeras, sin «Volver»', async () => {
    await startInBrowser();

    const keys = shownKeys().join(' | ');

    expect(keys).toMatch(/↑[^|]*↓[^|]*Elegir pista/);
    expect(keys).toMatch(/Enter[^|]*Tocar/);
    expect(keys).not.toMatch(/Esc|Volver/);
  });
});
