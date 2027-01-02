import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LibrarySong } from '../src/library-bridge';
import type { Notice, SoundState } from '../src/sound-bridge';
import { createFakeLibraryApp, type FakeLibraryApp } from './fake-library';
import { readTestScore } from './helpers';
import {
  accessibleName,
  button,
  click,
  createFakeDesktopApp,
  createFakeHighway,
  findButton,
  findVisible,
  focused,
  game,
  goToPreparation,
  isSoundOpen,
  isVisible,
  key,
  openQuintet,
  openSound,
  play,
  playOption,
  preparation,
  root,
  startApp,
  startAppInBrowser,
  textOf,
  visible,
  type FakeDesktopApp,
} from './screen-helpers';

vi.mock('../src/highway', async () => ({
  No3DError: class No3DError extends Error {},
  createHighway: (await import('./screen-helpers')).createFakeHighway,
}));

const INPUT_1 = { id: 'codec#0', name: 'Interfaz, entrada 1' };
const INPUT_2 = { id: 'codec#1', name: 'Interfaz, entrada 2' };
const OUTPUT = { id: 'codec', name: 'Interfaz' };

const STATE: SoundState = {
  system: 'mac',
  inputKind: 'audio',
  input: { selected: INPUT_1, connected: true, options: [INPUT_1, INPUT_2] },
  output: { selected: OUTPUT, connected: true, options: [OUTPUT] },
  drums: { selected: null, connected: false, options: [] },
  drumLearning: null,
  plugins: [{ id: 'tone', name: 'ToneGrid', format: 'VST3' }],
  plugin: { selected: null, status: 'none' },
  canListen: true,
  listening: false,
  volume: 50,
  masterVolume: 100,
  metronomeVolume: 50,
  tracksPanelOpen: true,
  noteSpacing: 150,
  notices: [],
};

// jsdom no desplaza nada.
beforeEach(() => {
  HTMLElement.prototype.scrollIntoView = () => {};
});

/** La app de escritorio con la partitura abierta, en la preparación y sin pista elegida. */
async function startInPreparation(changes: Partial<SoundState> = {}): Promise<FakeDesktopApp> {
  const app = createFakeDesktopApp({ ...STATE, ...changes });
  startApp(createFakeHighway, app.bridge);
  app.sendState();
  await openQuintet();
  return app;
}

const soundSection = () => visible('section', 'Sonido');

/** Todo lo que tiene que haber dentro del panel. */
const panelContents = () => [
  ...['Entrada', 'Salida', 'Plugin'].flatMap((name) => findVisible('select', name).map(accessibleName)),
  ...['Abrir la ventana del plugin', 'Escuchar mi instrumento'].filter((name) => findButton(name)),
  ...['Volumen de mi instrumento', 'Volumen principal'].flatMap((name) =>
    findVisible('input[type="range"]', name).map(accessibleName),
  ),
];
const CONTENTS = [
  'Entrada',
  'Salida',
  'Plugin',
  'Abrir la ventana del plugin',
  'Escuchar mi instrumento',
  'Volumen de mi instrumento',
  'Volumen principal',
];

const meters = () => findVisible('[role="meter"]', 'Nivel de entrada');
/** El medidor que acompaña al botón «Sonido», fuera del panel. */
function buttonLevel(): number {
  const outside = meters().filter((found) => !found.closest('section[aria-label="Sonido"]'));
  expect(outside).toHaveLength(1);
  return Number(outside[0]!.getAttribute('aria-valuenow'));
}

/** Aprieta y suelta una tecla donde esté el foco. Devuelve la pulsación. */
function press(name: string): KeyboardEvent {
  const down = key('keydown', { key: name, code: name });
  key('keyup', { key: name, code: name });
  return down;
}

const chosenTracks = () =>
  [...preparation().querySelectorAll<HTMLInputElement>('input[type="radio"]:checked')].map(accessibleName);

describe('Botón y panel de Sonido', () => {
  it('Abrir y cerrar: el panel empieza cerrado y el nivel del botón está a la vista', async () => {
    await startInPreparation();

    expect(isVisible(button('Sonido'))).toBe(true);
    expect(isSoundOpen()).toBe(false);
    expect(panelContents()).toEqual([]);
    expect(meters()).toHaveLength(1);
  });

  it('Abrir y cerrar: con «Sonido» se ve todo el apartado y con su botón de cerrar deja de verse', async () => {
    await startInPreparation();

    click('Sonido');
    expect(panelContents()).toEqual(CONTENTS);
    expect(meters().filter((found) => soundSection().contains(found))).toHaveLength(1);
    expect(soundSection().contains(button('Cerrar'))).toBe(true);

    click('Cerrar');
    expect(isSoundOpen()).toBe(false);
    expect(panelContents()).toEqual([]);
    expect(focused()).toBe(button('Sonido'));
  });

  it('Abrir y cerrar: «Sonido» también lo cierra', async () => {
    await startInPreparation();

    click('Sonido');
    click('Sonido');

    expect(isSoundOpen()).toBe(false);
    expect(panelContents()).toEqual([]);
  });

  it('Abrir y cerrar: el nivel del botón se mueve con la señal con el panel cerrado y abierto', async () => {
    const app = await startInPreparation();

    app.sendInputLevel(0.5);
    expect(buttonLevel()).toBe(-6);
    openSound();
    app.sendInputLevel(0.1);
    expect(buttonLevel()).toBe(-20);
  });

  it('Abrir y cerrar: abrirlo y cerrarlo no manda ninguna orden a la app', async () => {
    const app = await startInPreparation();

    click('Sonido');
    click('Cerrar');

    expect(app.commands()).toEqual([]);
  });

  it('el panel se cierra al salir de la preparación', async () => {
    await startInPreparation();
    playOption('Bajo').click();
    openSound();

    play();
    expect(isVisible(game())).toBe(true);
    goToPreparation();

    expect(isSoundOpen()).toBe(false);
  });

  it('en el navegador no hay botón «Sonido», ni panel ni medidor', async () => {
    startAppInBrowser();
    await openQuintet();

    expect(findButton('Sonido')).toBeUndefined();
    expect(isSoundOpen()).toBe(false);
    expect(meters()).toEqual([]);
  });
});

describe('Avisos con el Sonido cerrado', () => {
  const statusTexts = () =>
    [...preparation().querySelectorAll('[role="alert"], [role="status"]')]
      .filter(isVisible)
      .map(textOf)
      .join('\n');

  /** El texto del aviso se ve una sola vez, fuera del panel, con él cerrado y abierto. */
  function expectAlwaysShown(read: () => number): void {
    expect(isSoundOpen()).toBe(false);
    expect(read()).toBe(1);
    openSound();
    expect(read()).toBe(1);
    click('Cerrar');
    expect(read()).toBe(1);
  }

  const shownTimes = (words: RegExp) =>
    [...preparation().querySelectorAll('*')].filter(
      (element) => element.children.length === 0 && isVisible(element) && words.test(textOf(element)),
    ).length;

  it.each<[string, Notice, RegExp]>([
    ['la interfaz no está conectada', { code: 'inputMissing', name: 'Interfaz' }, /Interfaz.*(conectad|enchufad)|(conectad|enchufad).*Interfaz/i],
    ['el plugin guardado no se encuentra', { code: 'pluginMissing', name: 'ToneGrid' }, /enc(ue|o)ntr.*ToneGrid|ToneGrid.*enc(ue|o)ntr/i],
  ])('Falta la interfaz o el plugin: %s', async (_name, notice, words) => {
    await startInPreparation({ notices: [notice] });

    expect(statusTexts()).toMatch(words);
    expectAlwaysShown(() => shownTimes(words));
  });

  it('Volver a intentarlo: con el panel cerrado, el botón está a la vista y la app vuelve a intentarlo', async () => {
    const app = await startInPreparation({ canListen: false, notices: [{ code: 'deviceFailed', name: 'Interfaz' }] });
    expect(isSoundOpen()).toBe(false);

    click('Volver a intentarlo');

    expect(app.commands()).toEqual([{ type: 'setInput', id: INPUT_1.id }]);
    expectAlwaysShown(() => (findButton('Volver a intentarlo') ? 1 : 0));
  });

  it('«Cargando el plugin…» se ve con el panel cerrado y deja de verse al terminar', async () => {
    const app = await startInPreparation({ plugin: { selected: 'tone', status: 'loading' } });

    expectAlwaysShown(() => shownTimes(/Cargando el plugin…/));

    app.sendState({ plugin: { selected: 'tone', status: 'ready' } });
    expect(shownTimes(/Cargando el plugin…/)).toBe(0);
  });
});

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

/** La app con biblioteca y sonido, en la preparación del quinteto. */
async function startWithLibrary(): Promise<{ app: FakeDesktopApp; library: FakeLibraryApp }> {
  const app = createFakeDesktopApp(STATE);
  const library = createFakeLibraryApp();
  startApp(createFakeHighway, app.bridge, null, library.environment);
  app.sendState();
  library.send({ type: 'library', folders: [], songs: [SONG] });
  click(SONG.title);
  const data = Buffer.from(readTestScore(SONG.fileName)).toString('base64');
  library.send({ type: 'songContent', id: SONG.id, data });
  await vi.waitFor(() => expect(isVisible(preparation())).toBe(true));
  return { app, library };
}

describe('Sonido con el teclado', () => {
  it('Sonido con el teclado: Enter lo abre sin pasar al juego, los cambios se aplican y Esc devuelve el foco', async () => {
    const app = await startInPreparation();
    playOption('Bajo').click();
    const sound = button('Sonido');
    expect(sound.tabIndex).toBeGreaterThanOrEqual(0);
    sound.focus();

    // Sin evitarlo, el navegador pulsa el botón. jsdom no lo hace solo.
    expect(press('Enter').defaultPrevented).toBe(false);
    sound.click();
    expect(isVisible(game())).toBe(false);

    const input = visible<HTMLSelectElement>('select', 'Entrada');
    input.focus();
    input.selectedIndex = 1;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    const volume = visible<HTMLInputElement>('input[type="range"]', 'Volumen de mi instrumento');
    volume.focus();
    volume.value = '80';
    volume.dispatchEvent(new Event('input', { bubbles: true }));

    press('Escape');

    expect(app.commands()).toEqual([
      { type: 'setInput', id: INPUT_2.id },
      { type: 'setVolume', volume: 80 },
    ]);
    expect(isSoundOpen()).toBe(false);
    expect(focused()).toBe(button('Sonido'));
    expect(isVisible(preparation())).toBe(true);
  });

  it('Lista o ventana abierta: con el panel abierto, Esc solo lo cierra, y el siguiente vuelve a la biblioteca', async () => {
    const { library } = await startWithLibrary();
    openSound();
    const sent = library.commands().length;

    expect(press('Escape').defaultPrevented).toBe(true);

    expect(isSoundOpen()).toBe(false);
    expect(isVisible(preparation())).toBe(true);
    expect(library.commands()).toHaveLength(sent);

    press('Escape');
    expect(library.commands().at(-1)).toEqual({ type: 'requestLibrary' });
    expect(isVisible(preparation())).toBe(false);
  });

  it('Lista o ventana abierta: con el foco fuera del panel, Esc también lo cierra y devuelve el foco a «Sonido»', async () => {
    await startInPreparation();
    openSound();
    playOption('Bajo').focus();

    press('Escape');

    expect(isSoundOpen()).toBe(false);
    expect(focused()).toBe(button('Sonido'));
  });

  it.each(['Cerrar', 'Escuchar mi instrumento'])(
    'Dentro del panel, las flechas y Enter actúan como siempre: con el foco en «%s»',
    async (name) => {
      await startInPreparation();
      playOption('Bajo').click();
      openSound();
      button(name).focus();

      const events = [press('ArrowDown'), press('ArrowUp'), press('Enter')];

      expect(events.map((event) => event.defaultPrevented)).toEqual([false, false, false]);
      expect(chosenTracks()).toEqual(['Tocar Bajo']);
      expect(isVisible(game())).toBe(false);
    },
  );

  it('con el foco en el botón «Sonido», las flechas eligen pista', async () => {
    await startInPreparation();
    button('Sonido').focus();

    press('ArrowDown');

    expect(chosenTracks()).toEqual(['Tocar Guitarra solista']);
  });

  it('el panel abierto y cerrado deja el menú de pistas como estaba', async () => {
    await startInPreparation();
    playOption('Bajo').click();

    openSound();
    press('Escape');
    play();

    expect(textOf(root.querySelector('section[aria-label="Juego"] header p')!)).toBe('Bajo');
  });
});

describe('Un clic dentro del panel Sonido', () => {
  /** Como el navegador: el foco va a lo primero que lo admita, desde donde se pulsa hacia fuera. jsdom no lo hace. */
  function clickOn(element: Element): void {
    element.closest<HTMLElement>('button, input, select, [tabindex]')!.focus();
  }

  it.each<[string, () => Element]>([
    ['el título', () => soundSection().querySelector('h2')!],
    ['un hueco', () => soundSection()],
  ])('en %s, las flechas y Enter siguen sin elegir pista ni tocar', async (_name, target) => {
    await startInPreparation();
    playOption('Bajo').click();
    openSound();

    clickOn(target());
    const events = [press('ArrowDown'), press('ArrowUp'), press('Enter')];

    expect(events.map((event) => event.defaultPrevented)).toEqual([false, false, false]);
    expect(chosenTracks()).toEqual(['Tocar Bajo']);
    expect(isVisible(game())).toBe(false);
  });
});
