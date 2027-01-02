import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NoticeCode, SoundState } from '../src/sound-bridge';
import {
  createFakeDesktopApp,
  click,
  accessibleName,
  button,
  createFakeHighway,
  drumsView,
  findButton,
  findVisible,
  isVisible,
  openQuintet,
  openSound,
  play,
  playOption,
  preparation,
  root,
  select,
  startApp,
  textOf,
  view,
  visible,
  type FakeDesktopApp,
} from './screen-helpers';

vi.mock('../src/highway', () => ({
  No3DError: class No3DError extends Error {},
  createHighway: () => {
    throw new Error('La pantalla tiene que usar la autopista del entorno');
  },
}));

const USB = { id: 'codec#0', name: 'USB AUDIO CODEC, entrada 1' };
const OUTPUT = { id: 'altavoces', name: 'Altavoces' };
const KIT = { id: 'TD-07', name: 'TD-07' };

/** Con la interfaz elegida, la batería enchufada y sin avisos. */
const STATE: SoundState = {
  system: 'mac',
  inputKind: 'audio',
  input: { selected: USB, connected: true, options: [USB] },
  output: { selected: OUTPUT, connected: true, options: [OUTPUT] },
  drums: { selected: null, connected: false, options: [KIT] },
  drumLearning: null,
  plugins: [{ id: 'tone', name: 'ToneGrid', format: 'VST3' }],
  plugin: { selected: 'tone', status: 'ready' },
  canListen: true,
  listening: false,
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

describe('Avisos de la entrada elegida', () => {
  const text = (code: NoticeCode, system: SoundState['system'] = 'mac') => {
    startInDesktopApp({ system, notices: [{ code, name: 'X' }] });
    return textOf(preparation().querySelector('.sound-notices')!);
  };

  it('Primera vez: el aviso dice «Para oír tu instrumento, elige la entrada en Sonido.»', () => {
    expect(text('chooseInput')).toBe('Para oír tu instrumento, elige la entrada en Sonido.');
  });

  it.each<NoticeCode>(['chooseDevices', 'chooseOutput', 'permissionDenied', 'pluginNotEffect'])(
    'Los avisos dicen «tu instrumento» y no «tu guitarra»: %s',
    (code) => {
      for (const system of ['mac', 'windows'] as const) {
        const shown = text(code, system);
        expect(shown).toContain('tu instrumento');
        expect(shown).not.toContain('guitarra');
      }
    },
  );
});

/** Lo que se lee de los porcentajes, o null si no se ve nada de ellos, tampoco un guion. */
function score(): string | null {
  const found = [...root.querySelectorAll('*')]
    .filter(isVisible)
    .map(textOf)
    .find((text) => /^Correctas .* Incorrectas .*$/.test(text));
  return found ?? null;
}

describe('Cuándo se comprueba, con una sola entrada', () => {
  const ALL_CORRECT = 'Correctas 100 % · Incorrectas 0 %';
  const DRUMS: Partial<SoundState> = { inputKind: 'midi', drums: { selected: KIT, connected: true, options: [KIT] } };

  async function playTrack(track: string, changes: Partial<SoundState>): Promise<FakeDesktopApp> {
    const app = startInDesktopApp(changes);
    await openQuintet();
    select(track);
    return app;
  }

  it.each(['Guitarra solista', 'Bajo'])('Con la entrada de audio, %s puntúa como antes', async (track) => {
    const app = await playTrack(track, { listening: true });
    app.sendNoteMarks([[0, true]]);

    expect(score()).toBe(ALL_CORRECT);
  });

  it('Con la batería elegida, la pista de batería puntúa, con el botón apagado', async () => {
    const app = await playTrack('Batería', DRUMS);
    app.sendNoteMarks([[0, true]]);

    expect(score()).toBe(ALL_CORRECT);
  });

  it('Batería elegida con pista de guitarra: no hay destellos ni porcentajes, y la canción sigue', async () => {
    const app = await playTrack('Guitarra solista', { ...DRUMS, listening: true });
    click('Reproducir');
    app.sendNoteMarks([[0, true]]);

    expect(score()).toBeNull();
    expect(view().flashes).toEqual([]);
    expect(findButton('Pausar')).toBeDefined();
  });

  it('Otra entrada elegida: con una de audio, la pista de batería no muestra destellos ni porcentajes', async () => {
    const app = await playTrack('Batería', { listening: true });
    click('Reproducir');
    app.sendNoteMarks([[0, true]]);

    expect(score()).toBeNull();
    expect(drumsView().flashes).toEqual([]);
    expect(findButton('Pausar')).toBeDefined();
  });
});

const inputList = () => visible<HTMLSelectElement>('select', 'Entrada');

/** Los grupos de la lista «Entrada», con lo que ofrece cada uno. */
const groups = () =>
  [...inputList().querySelectorAll('optgroup')].map((group) => [group.label, [...group.querySelectorAll('option')].map(textOf)]);

function chooseInput(text: string): void {
  const list = inputList();
  list.selectedIndex = [...list.options].findIndex((option) => textOf(option) === text);
  list.dispatchEvent(new Event('change', { bubbles: true }));
}

const chosenInput = () => textOf(inputList().selectedOptions[0]!);

/** Lo que se ve en el panel y depende de la clase de entrada. */
const dependsOnInput = () => [
  ...['Plugin', 'Pads'].filter((name) => findVisible('select', name).length > 0),
  ...['Abrir la ventana del plugin', 'Golpear el pad', 'Volver a la asignación inicial'].filter((name) => findButton(name)),
];
const AUDIO_ONLY = ['Plugin', 'Abrir la ventana del plugin'];
const MIDI_ONLY = ['Pads', 'Golpear el pad', 'Volver a la asignación inicial'];

const MIDI: Partial<SoundState> = { inputKind: 'midi', drums: { selected: KIT, connected: true, options: [KIT] } };

describe('Una sola entrada', () => {
  it('Dos grupos: la interfaz en «Audio», la batería en «MIDI», y no hay lista «Batería»', () => {
    const app = startInDesktopApp({ drums: { selected: null, connected: false, options: [] } });
    openSound();
    expect(groups()).toEqual([['Audio', [USB.name]]]);

    app.sendState({ drums: { selected: null, connected: false, options: [KIT] } });

    expect(groups()).toEqual([
      ['Audio', [USB.name]],
      ['MIDI', ['TD-07']],
    ]);
    expect(findVisible('select', 'Batería')).toEqual([]);
    expect(chosenInput()).toBe(USB.name);
  });

  it('elegir en cada grupo pide a la app esa clase de entrada', () => {
    const app = startInDesktopApp();
    openSound();

    chooseInput('TD-07');
    expect(app.commands().at(-1)).toEqual({ type: 'setDrums', id: 'TD-07' });

    app.sendState(MIDI);
    expect(chosenInput()).toBe('TD-07');
    chooseInput(USB.name);
    expect(app.commands().at(-1)).toEqual({ type: 'setInput', id: USB.id });
  });

  it('sin ninguna elegida, pide elegir', () => {
    startInDesktopApp({ inputKind: null, input: { selected: null, connected: false, options: [USB] } });
    openSound();

    expect(chosenInput()).toBe('Elige una entrada');
  });

  it.each<{ kind: string; changes: Partial<SoundState>; name: string }>([
    { kind: 'audio', changes: { input: { selected: USB, connected: false, options: [] } }, name: USB.name },
    { kind: 'midi', changes: { inputKind: 'midi', drums: { selected: KIT, connected: false, options: [] } }, name: 'TD-07' },
  ])('La elegida que no está se ve como no conectada: $kind', ({ changes, name }) => {
    startInDesktopApp(changes);
    openSound();

    expect(chosenInput()).toBe(`${name} (no conectada)`);
  });

  it('Ida y vuelta: con la batería se ven los pads y no el plugin, y con la interfaz, el plugin y no los pads', () => {
    const app = startInDesktopApp();
    openSound();
    expect(dependsOnInput()).toEqual(AUDIO_ONLY);

    app.sendState(MIDI);
    app.sendDrumHit({ note: 38, pad: 'snare' });
    expect(dependsOnInput()).toEqual(MIDI_ONLY);
    expect(textOf(visible('section', 'Sonido'))).toContain('Último golpe: Caja');

    app.sendState({ inputKind: 'audio', drums: { selected: KIT, connected: false, options: [KIT] } });
    expect(dependsOnInput()).toEqual(AUDIO_ONLY);
    expect(textOf(visible('section', 'Sonido'))).not.toContain('Último golpe');
    expect(visible<HTMLSelectElement>('select', 'Plugin').selectedOptions[0]!.textContent).toBe('ToneGrid (VST3)');
  });

  it.each([
    { kind: 'una de audio', changes: {}, first: 'Plugin' },
    { kind: 'una batería', changes: MIDI, first: 'Pads' },
  ])('el panel sigue el orden del boceto con $kind', ({ changes, first }) => {
    startInDesktopApp(changes);
    openSound();

    const order = [...visible('section', 'Sonido').querySelectorAll('select, input[type="range"], [role="meter"]')]
      .filter(isVisible)
      .map((control) => accessibleName(control as HTMLElement));

    expect(order).toEqual(['Entrada', 'Salida', first, 'Nivel de entrada', 'Volumen de mi instrumento', 'Volumen principal']);
  });

  it('Con batería, si falla la salida, «Volver a intentarlo» reenvía la salida y no cambia de entrada', () => {
    const app = startInDesktopApp({ ...MIDI, canListen: false, notices: [{ code: 'deviceFailed', name: 'Altavoces' }] });

    click('Volver a intentarlo');

    expect(app.commands()).toEqual([{ type: 'setOutput', id: OUTPUT.id }]);
  });
});

describe('Escuchar mi instrumento', () => {
  const LISTEN = 'Escuchar mi instrumento';
  /** Los botones para escucharse que se ven, con el que sea su nombre. */
  const listenButtons = () =>
    [...root.querySelectorAll('button')].filter((each) => isVisible(each) && textOf(each).startsWith('Escuchar')).map(textOf);

  it.each([
    { kind: 'una de audio', changes: {} },
    { kind: 'una batería', changes: MIDI },
  ])('Con $kind hay un solo botón en el panel y en el juego, y enciende y apaga lo elegido', async ({ changes }) => {
    const app = startInDesktopApp(changes);
    await openQuintet();
    playOption('Batería').click();

    for (const enter of [openSound, play]) {
      enter();
      expect(listenButtons()).toEqual([LISTEN]);
      click(LISTEN);
      expect(app.commands().at(-1)).toEqual({ type: 'setListening', on: true });
      app.sendState({ listening: true });
      expect(button(LISTEN).getAttribute('aria-pressed')).toBe('true');
      click(LISTEN);
      expect(app.commands().at(-1)).toEqual({ type: 'setListening', on: false });
      app.sendState({ listening: false });
    }
    expect(root.querySelector('section[aria-label="Juego"] header')!.contains(button(LISTEN))).toBe(true);
  });

  it('Falta la salida: con una batería elegida y sin salida, el botón está desactivado', () => {
    startInDesktopApp({ ...MIDI, canListen: false });
    openSound();

    expect(button(LISTEN).disabled).toBe(true);
  });
});

describe('Abrir y cerrar el afinador', () => {
  it('Con batería: «Afinar» está desactivado en la preparación y en el juego, y con una de audio, activado', async () => {
    const app = startInDesktopApp(MIDI);
    await openQuintet();
    playOption('Batería').click();

    expect(button('Afinar').disabled).toBe(true);
    play();
    expect(button('Afinar').disabled).toBe(true);

    app.sendState({ inputKind: 'audio' });
    expect(button('Afinar').disabled).toBe(false);
    click('Volver a la preparación');
    expect(button('Afinar').disabled).toBe(false);
  });
});

describe('Lo que depende de la entrada: el plugin', () => {
  it.each([
    ['audio', 'Cargando el plugin…'],
    ['midi', ''],
  ] as const)('con la entrada «%s», la carga del plugin dice «%s»', (inputKind, message) => {
    startInDesktopApp({ inputKind, plugin: { selected: 'tone', status: 'loading' } });
    openSound();

    const shown = [...preparation().querySelectorAll('[role="status"]')].map(textOf).join('');

    expect(shown.includes('Cargando el plugin…')).toBe(message !== '');
  });
});
