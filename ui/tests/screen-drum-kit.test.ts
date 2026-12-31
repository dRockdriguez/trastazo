import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SoundState } from '../src/sound-bridge';
import {
  createFakeDesktopApp,
  disableCountIn,
  drumsView,
  elapse,
  isVisible,
  near,
  open,
  root,
  select,
  setLead,
  songClock,
  button,
  click,
  createFakeHighway,
  findButton,
  key,
  game,
  goToPreparation,
  openQuintet,
  play,
  playOption,
  preparation,
  startApp,
  textOf,
  findVisible,
  openSound,
  visible,
  type FakeDesktopApp,
} from './screen-helpers';

vi.mock('../src/highway', () => ({
  No3DError: class No3DError extends Error {},
  createHighway: () => {
    throw new Error('La pantalla tiene que usar la autopista del entorno');
  },
}));

const KIT = { id: 'TD-07', name: 'TD-07' };

/** Batería elegida y conectada, guitarra apagada y sin avisos. */
const STATE: SoundState = {
  system: 'mac',
  input: { selected: null, connected: false, options: [] },
  output: { selected: null, connected: false, options: [] },
  drums: { selected: KIT, connected: true, options: [KIT] },
  drumsOn: false,
  drumLearning: null,
  plugins: [],
  plugin: { selected: null, status: 'none' },
  canListen: true,
  guitarOn: false,
  volume: 50,
  masterVolume: 100,
  metronomeVolume: 50,
  noteSpacing: 150,
  tracksPanelOpen: true,
  notices: [],
};

// jsdom no desplaza nada.
beforeEach(() => {
  HTMLElement.prototype.scrollIntoView = () => {};
});

function startInDesktopApp(changes: Partial<SoundState> = {}): FakeDesktopApp {
  const app = createFakeDesktopApp({ ...STATE, ...changes });
  startApp(createFakeHighway, app.bridge);
  app.sendState();
  return app;
}

/** Comprueba lo mismo en la preparación y en el juego. */
async function inBothStages(check: (stage: HTMLElement) => void): Promise<void> {
  await openQuintet();
  playOption('Batería').click();
  check(preparation());
  play();
  check(game());
  goToPreparation();
}

const drumList = () => visible<HTMLSelectElement>('select', 'Batería');
const shownChoice = () => textOf(drumList().selectedOptions[0]!);

function chooseIn(control: HTMLSelectElement, text: string): void {
  control.selectedIndex = [...control.options].findIndex((option) => textOf(option) === text);
  control.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('Elegir la batería', () => {
  it('Aparece al conectarla: la lista «Batería» ofrece lo conectado y pide elegir', () => {
    const app = startInDesktopApp({ drums: { selected: null, connected: false, options: [] } });
    openSound();
    expect(shownChoice()).toBe('Elige una batería');

    app.sendState({ drums: { selected: null, connected: false, options: [KIT] } });
    chooseIn(drumList(), 'TD-07');

    expect(app.commands().at(-1)).toEqual({ type: 'setDrums', id: 'TD-07' });
  });

  it('La elegida que no está se ve como no conectada', () => {
    startInDesktopApp({ drums: { selected: KIT, connected: false, options: [] } });
    openSound();

    expect(shownChoice()).toBe('TD-07 (no conectada)');
  });

  it('En el navegador no hay lista', () => {
    startApp();

    expect(findVisible('select', 'Batería')).toEqual([]);
  });
});

const panelText = () => textOf(visible('section', 'Sonido'));

describe('Asignación inicial de los pads', () => {
  it('El panel dice qué pieza es, o que el pad no tiene ninguna', () => {
    const app = startInDesktopApp();
    openSound();

    app.sendDrumHit({ note: 38, pad: 'snare' });
    expect(panelText()).toContain('Último golpe: Caja');

    app.sendDrumHit({ note: 25, pad: null });
    expect(panelText()).toContain('Último golpe: sin ninguna pieza');
  });
});

const pieceList = () => visible<HTMLSelectElement>('select', 'Pieza a asignar');

describe('Cambiar la pieza de un pad', () => {
  const PADS = [
    'Bombo',
    'Caja',
    'Charles cerrado',
    'Charles abierto',
    'Charles pisado',
    'Tom agudo',
    'Tom medio',
    'Tom de suelo',
    'Crash',
    'Ride',
  ];

  it('Asignar y deshacer', () => {
    const app = startInDesktopApp();
    openSound();
    expect([...pieceList().options].map(textOf)).toEqual(PADS);

    chooseIn(pieceList(), 'Tom medio');
    click('Golpear el pad');
    expect(app.commands().at(-1)).toEqual({ type: 'learnDrumPad', pad: 'midTom' });

    app.sendState({ drumLearning: 'midTom' });
    expect(panelText()).toContain('Golpea el pad de «Tom medio».');
    expect(findButton('Golpear el pad')).toBeUndefined();

    app.sendDrumHit({ note: 48, pad: 'midTom' });
    app.sendState({ drumLearning: null });
    expect(panelText()).toContain('Último golpe: Tom medio');
    expect(panelText()).not.toContain('Golpea el pad de');

    click('Volver a la asignación inicial');
    expect(app.commands().at(-1)).toEqual({ type: 'resetDrumPads' });
  });

  it('Cancelar con el botón', () => {
    const app = startInDesktopApp({ drumLearning: 'kick' });
    openSound();

    click('Cancelar');

    expect(app.commands().at(-1)).toEqual({ type: 'learnDrumPad', pad: null });
  });

  it.each([
    { way: 'con «Cerrar»', close: () => click('Cerrar') },
    { way: 'con «Sonido»', close: () => click('Sonido') },
    { way: 'con Esc', close: () => void key('keydown', { code: 'Escape', key: 'Escape' }) },
  ])('Cancelar al cerrar el panel $way', async ({ close }) => {
    const app = startInDesktopApp();
    await openQuintet();
    openSound();
    app.sendState({ drumLearning: 'kick' });
    button('Cancelar').focus();

    close();

    expect(app.commands().at(-1)).toEqual({ type: 'learnDrumPad', pad: null });
  });

  it('Cerrar el panel sin estar esperando un golpe no manda nada', () => {
    const app = startInDesktopApp();
    openSound();
    const sentBefore = app.commands().length;

    click('Cerrar');

    expect(app.commands()).toHaveLength(sentBefore);
  });

  it('Sin batería conectada no hay nada que asignar', () => {
    startInDesktopApp({ drums: { selected: KIT, connected: false, options: [] } });
    openSound();

    expect(findVisible('select', 'Pieza a asignar')).toEqual([]);
    expect(findButton('Golpear el pad')).toBeUndefined();
    expect(findButton('Volver a la asignación inicial')).toBeUndefined();
  });
});

const LISTEN = 'Escuchar mi batería';
const pressed = () => button(LISTEN).getAttribute('aria-pressed');

describe('Escuchar mi batería', () => {
  it('Encendido y apagado: empieza apagado y se enciende en el panel y en el juego', async () => {
    const app = startInDesktopApp();

    await inBothStages(() => {
      if (findButton('Sonido')) openSound();
      expect(pressed()).toBe('false');
      click(LISTEN);
      expect(app.commands().at(-1)).toEqual({ type: 'setDrumsOn', on: true });
      app.sendState({ drumsOn: true });
      expect(pressed()).toBe('true');
      click(LISTEN);
      expect(app.commands().at(-1)).toEqual({ type: 'setDrumsOn', on: false });
      app.sendState({ drumsOn: false });
    });
  });

  it('Sin batería conectada no se ve el botón, en el panel ni en el juego', async () => {
    startInDesktopApp({ drums: { selected: KIT, connected: false, options: [] } });

    await inBothStages(() => {
      if (findButton('Sonido')) openSound();
      expect(findButton(LISTEN)).toBeUndefined();
    });
  });
});

const openFlam = () => open('flam.gp', 'Flam y cencerro');

/** Lo que se lee de los porcentajes, o null si no se ve nada de ellos, tampoco un guion. */
function score(): string | null {
  const found = [...root.querySelectorAll('*')]
    .filter(isVisible)
    .map(textOf)
    .find((text) => /^Correctas .* Incorrectas .*$/.test(text));
  return found ?? null;
}
const DASH = 'Correctas — · Incorrectas —';
const ALL_CORRECT = 'Correctas 100 % · Incorrectas 0 %';
const HALF = 'Correctas 50 % · Incorrectas 50 %';

/** En el juego, con los ocho compases de bombo de «Batería», parada y sin cuenta atrás. */
async function playDrums(changes: Partial<SoundState> = {}): Promise<FakeDesktopApp> {
  const app = startInDesktopApp(changes);
  await openQuintet();
  select('Batería');
  disableCountIn();
  return app;
}

describe('Lo que no cuenta', () => {
  it('Flam y cencerro: solo se manda a comprobar el golpe principal de la caja', async () => {
    const app = startInDesktopApp();
    await openFlam();
    select('Flam');

    expect(app.checkedDrums()).toEqual([
      { type: 'setCheckedDrums', target: expect.any(Number), since: 0, notes: [[expect.any(Number), 'snare']] },
    ]);
    // Las de cuerda van vacías, con el mismo `target`.
    expect(app.checkedNotes().at(-1)).toMatchObject({ target: app.checkedDrums()[0]!.target, notes: [] });
  });

  it('En el navegador, la pista de batería no muestra porcentajes ni guion', async () => {
    startApp();
    await openQuintet();
    select('Batería');

    expect(score()).toBeNull();
  });
});

describe('Porcentajes de la batería', () => {
  const LEAD = 0.25;

  it('con la batería conectada, un guion antes de la primera nota y los porcentajes después', async () => {
    const app = await playDrums();
    expect(score()).toBe(DASH);

    app.sendNoteMarks([[0, true], [1, false]]);

    expect(score()).toBe(HALF);
  });

  it('sin batería conectada no se ven', async () => {
    await playDrums({ drums: { selected: KIT, connected: false, options: [] } });

    expect(score()).toBeNull();
  });

  it('Desconectar y volver a conectar: se conserva la cuenta y lo de en medio no cuenta', async () => {
    const app = await playDrums();
    app.sendNoteMarks([[0, true]]);

    app.sendState({ drums: { selected: KIT, connected: false, options: [] } });
    expect(score()).toBeNull();
    app.sendNoteMarks([[1, false]]);
    app.sendState({ drums: { selected: KIT, connected: true, options: [KIT] } });

    expect(score()).toBe(ALL_CORRECT);
  });

  it('Pista de guitarra: la batería no cambia sus porcentajes ni sus destellos', async () => {
    const app = startInDesktopApp({ guitarOn: true });
    await openQuintet();
    select('Guitarra solista');

    app.sendNoteMarks([[0, true]]);
    app.sendDrumHit({ note: 38, pad: 'snare' });

    expect(score()).toBe(ALL_CORRECT);
    expect(app.checkedDrums()).toEqual([]);
  });

  it('con la guitarra apagada, las pistas de guitarra siguen sin porcentajes', async () => {
    startInDesktopApp();
    await openQuintet();
    select('Guitarra solista');

    expect(score()).toBeNull();
  });

  it('Golpe adelantado y pausa: no cuenta hasta que llega su resultado', async () => {
    const app = await playDrums();
    click('Reproducir');

    app.sendNoteMarks([], [1]);
    click('Pausar');

    expect(score()).toBe(DASH);
  });

  it.each([
    { way: 'al volver al principio', restart: () => click('Volver al principio') },
    {
      way: 'al reproducir otra vez la canción acabada',
      restart: () => {
        elapse(60);
        click('Reproducir');
      },
    },
  ])('Se borra $way, con `since` en la hora de la orden', async ({ restart }) => {
    const app = await playDrums();
    setLead(LEAD);
    click('Reproducir');
    app.sendNoteMarks([[0, true]]);
    elapse(1);
    const previous = app.checkedDrums().at(-1)!;

    restart();

    const sent = app.checkedDrums().at(-1)!;
    expect(sent).toEqual({ ...previous, target: expect.any(Number), since: near(songClock() + LEAD) });
    expect(sent.target).toBeGreaterThan(previous.target);
    expect(score()).toBe(DASH);
  });

  it('Cambio de pista: se borra, y al volver se mandan otra vez con `since` 0', async () => {
    const app = await playDrums();
    app.sendNoteMarks([[0, true]]);

    select('Guitarra solista');
    select('Batería');

    expect(app.checkedDrums()).toHaveLength(2);
    expect(app.checkedDrums().at(-1)!.since).toBe(0);
    expect(score()).toBe(DASH);
  });

  it('al abrir otra canción se borra', async () => {
    const app = await playDrums();
    app.sendNoteMarks([[0, true]]);

    await openFlam();
    select('Flam');

    expect(score()).toBe(DASH);
  });
});

describe('Destello al acertar un golpe', () => {
  /** Los de `flam.gp` y los de `quintet.gp` son de caja y de bombo. */
  const SNARE = { lane: 2, color: '#ff4d4d', age: 0 };
  const KICK = { lane: null, color: '#ff9230', age: 0 };

  it('Acierto y fallo: en el primer fotograma sale el del color de la pieza en su carril, y el fallo no da ninguno', async () => {
    const app = startInDesktopApp();
    await openFlam();
    select('Flam');
    expect(drumsView().flashes).toEqual([]);

    app.sendNoteMarks([[0, true]]);
    expect(drumsView().flashes).toEqual([SNARE]);

    elapse(1);
    app.sendNoteMarks([[0, false]]);
    expect(drumsView().flashes).toEqual([]);
  });

  it('Bombo: el destello es su barra, sin carril', async () => {
    const app = await playDrums();

    app.sendNoteMarks([[0, true]]);

    expect(drumsView().flashes).toEqual([KICK]);
  });

  it('Golpe adelantado: destella antes de que llegue su resultado, y este no lo repite', async () => {
    const app = await playDrums();
    click('Reproducir');

    app.sendNoteMarks([], [1]);
    expect(drumsView().flashes).toEqual([KICK]);

    elapse(0.1);
    app.sendNoteMarks([[1, true]]);
    expect(drumsView().flashes).toEqual([{ ...KICK, age: near(0.1) }]);
    expect(score()).toBe(ALL_CORRECT);
  });

  it('Desconectar: los destellos desaparecen', async () => {
    const app = await playDrums();
    app.sendNoteMarks([[0, true]]);

    app.sendState({ drums: { selected: KIT, connected: false, options: [] } });

    expect(drumsView().flashes).toEqual([]);
  });
});

describe('Batería que se desconecta', () => {
  it.each([
    {
      code: 'drumsMissing',
      text: 'La batería "TD-07" se ha desconectado. Vuelve a conectarla o elige otra en Sonido.',
    },
    {
      code: 'drumsFailed',
      text: 'No se ha podido abrir la batería "TD-07". Comprueba que no la usa otro programa y vuelve a conectarla, o elige otra en Sonido.',
    },
  ] as const)('El aviso $code se ve con su nombre en las dos pantallas', async ({ code, text }) => {
    const app = startInDesktopApp();
    app.sendState({ notices: [{ code, name: 'TD-07' }] });

    await inBothStages((stage) => expect(textOf(stage)).toContain(text));
  });
});
