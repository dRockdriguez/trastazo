import { describe, expect, it, vi } from 'vitest';
import type { DeviceChoice, Notice, Option, PluginOption, SoundState } from '../src/sound-bridge';
import {
  accessibleName,
  button,
  chooseSpacing,
  click,
  correctClock,
  createFakeDesktopApp,
  disableCountIn,
  drag,
  drawnSeparation,
  drumsView,
  elapse,
  findButton,
  findVisible,
  foldingPanel,
  frame,
  game,
  goToPreparation,
  isVisible,
  near,
  open,
  openQuintet,
  openRepeats,
  openSound,
  play,
  playOption,
  preparation,
  root,
  seconds,
  select,
  setLead,
  songClock,
  spacing,
  startApp,
  chooseSpeed,
  textOf,
  view,
  visible,
  type FakeDesktopApp,
  pressSpace,
} from './screen-helpers';

// El módulo real carga Three.js. La pantalla usa la autopista del entorno.
vi.mock('../src/highway', () => ({
  No3DError: class No3DError extends Error {},
  createHighway: () => {
    throw new Error('La pantalla tiene que usar la autopista del entorno');
  },
}));

// El nombre de la interfaz de David lleva dos espacios.
const INPUT_1: Option = { id: 'USB AUDIO  CODEC#0', name: 'USB AUDIO  CODEC, entrada 1' };
const INPUT_2: Option = { id: 'USB AUDIO  CODEC#1', name: 'USB AUDIO  CODEC, entrada 2' };
const MICROPHONE: Option = { id: 'mic#0', name: 'Micrófono del MacBook Pro' };
const CODEC: Option = { id: 'USB AUDIO  CODEC', name: 'USB AUDIO  CODEC' };
const SPEAKERS: Option = { id: 'speakers', name: 'Altavoces del MacBook Pro' };
const TONEGRID: PluginOption = { id: 'AudioUnit:aufx,tone,grid', name: 'ToneGrid', format: 'AudioUnit' };
const TONEGRID_VST3: PluginOption = { id: '/VST3/ToneGrid.vst3', name: 'ToneGrid', format: 'VST3' };
const NEURONTUBE: PluginOption = { id: '/VST3/Neurontube.vst3', name: 'Neurontube', format: 'VST3' };

const using = (selected: Option, options: Option[]): DeviceChoice => ({ selected, connected: true, options });
const unplugged = (selected: Option, options: Option[]): DeviceChoice => ({ selected, connected: false, options });
const notChosen = (options: Option[]): DeviceChoice => ({ selected: null, connected: false, options });

const INPUTS = [INPUT_1, INPUT_2, MICROPHONE];
const OUTPUTS = [CODEC, SPEAKERS];

/** Entrada y salida en uso, sin plugin y con la guitarra apagada. */
const IN_USE: SoundState = {
  system: 'mac',
  inputKind: 'audio',
  input: using(INPUT_1, INPUTS),
  output: using(CODEC, OUTPUTS),
  drums: { selected: null, connected: false, options: [] },
  drumLearning: null,
  plugins: [TONEGRID, TONEGRID_VST3, NEURONTUBE],
  plugin: { selected: null, status: 'none' },
  canListen: true,
  listening: false,
  volume: 50,
  masterVolume: 100,
  metronomeVolume: 50,
  noteSpacing: 150,
  tracksPanelOpen: true,
  notices: [],
};
const FIRST_TIME: Partial<SoundState> = {
  input: notChosen(INPUTS),
  output: notChosen(OUTPUTS),
  canListen: false,
  notices: [{ code: 'chooseDevices' }],
};

/** Abre la página dentro de la app de escritorio, que ya ha mandado su primer estado. */
function startInDesktopApp(changes: Partial<SoundState> = {}): FakeDesktopApp {
  const app = createFakeDesktopApp({ ...IN_USE, ...changes });
  startApp(undefined, app.bridge);
  app.sendState();
  openSound();
  return app;
}

/** Deja la partitura abierta y la pista elegida, todavía en la preparación. */
async function chooseSong(): Promise<void> {
  await openQuintet();
  playOption('Guitarra solista').click();
}

/** Hace la misma comprobación en la preparación y en el juego. Necesita la pista ya elegida. */
function inBothStages(check: (stage: HTMLElement) => void): void {
  goToPreparation();
  // En el navegador no hay Sonido.
  if (root.querySelector('section[aria-label="Sonido"]')) openSound();
  check(preparation());
  play();
  check(game());
}

const LISTEN = 'Escuchar mi instrumento';
const PLUGIN_WINDOW = 'Abrir la ventana del plugin';

const findSoundSection = () => findVisible('section', 'Sonido');
const soundSection = () => visible('section', 'Sonido');
const list = (name: 'Entrada' | 'Salida' | 'Plugin') => visible<HTMLSelectElement>('select', name);
const volume = () => visible<HTMLInputElement>('input[type="range"]', 'Volumen de mi instrumento');
/** El medidor del panel o el del juego, sin contar el del botón «Sonido». */
const findMeters = () =>
  findVisible('[role="meter"]', 'Nivel de entrada').filter(
    (found) => isVisible(game()) || findSoundSection().some((section) => section.contains(found)),
  );
function meter(): HTMLElement {
  const found = findMeters();
  if (found.length !== 1) throw new Error(`Se esperaba un medidor y hay ${found.length}`);
  return found[0]!;
}
const level = () => Number(meter().getAttribute('aria-valuenow'));
const guitar = () => ({
  on: button(LISTEN).getAttribute('aria-pressed'),
  disabled: button(LISTEN).disabled,
});

// Con `textContent`, porque `text` junta los espacios seguidos.
const optionText = (option: Element | undefined) => (option?.textContent ?? '').trim();
/** Las opciones, sin la que pide elegir. */
const choices = (control: HTMLSelectElement) =>
  [...control.options].map(optionText).filter((text) => !text.startsWith('Elige '));
const chosen = (control: HTMLSelectElement) => optionText(control.selectedOptions[0]);

function choose(control: HTMLSelectElement, matches: (text: string) => boolean): void {
  const index = [...control.options].findIndex((option) => matches(optionText(option)));
  if (index === -1) throw new Error(`No está esa opción entre: ${[...control.options].map(optionText).join(' | ')}`);
  control.selectedIndex = index;
  control.dispatchEvent(new Event('input', { bubbles: true }));
  control.dispatchEvent(new Event('change', { bubbles: true }));
}

const isPluginText = ({ name, format }: PluginOption) => (text: string) => text.includes(name) && text.includes(format);

/** Texto de todos los avisos a la vista, con sus espacios. */
const notices = () =>
  [...root.querySelectorAll('[role="alert"], [role="status"]')]
    .filter(isVisible)
    .map((element) => element.textContent ?? '')
    .join('\n')
    .trim();

describe('3.1 Entrada y salida', () => {
  it('Página de prueba: Sonido y los controles de la guitarra se ven en la app, y en el navegador no hay nada', async () => {
    const guitarControls = () => [
      ...(findButton(LISTEN) ? [LISTEN] : []),
      ...findVisible('input[type="range"]', 'Volumen de mi instrumento').map(accessibleName),
      ...findMeters().map(accessibleName),
    ];
    startInDesktopApp();
    await chooseSong();
    expect(preparation().contains(soundSection())).toBe(true);
    inBothStages(() => expect(guitarControls()).toEqual([LISTEN, 'Volumen de mi instrumento', 'Nivel de entrada']));

    startApp();
    await chooseSong();

    inBothStages(() => {
      expect(findSoundSection()).toEqual([]);
      expect(guitarControls()).toEqual([]);
      expect([...root.querySelectorAll('select')].filter(isVisible)).toEqual([]);
    });
  });

  it('la página escucha el estado de la app una sola vez', () => {
    expect(startInDesktopApp().stateSubscriptions()).toBe(1);
  });

  it('Primera vez: pide elegir entrada y salida, y no elige ninguna por su cuenta', () => {
    const app = startInDesktopApp(FIRST_TIME);

    expect(chosen(list('Entrada'))).toBe('Elige una entrada');
    expect(chosen(list('Salida'))).toBe('Elige una salida');
    expect(app.commands()).toEqual([]);
  });

  it('Interfaz con dos entradas: las listas tienen todo lo conectado, con sus dos espacios, y lo elegido', () => {
    startInDesktopApp({ input: using(INPUT_2, INPUTS) });

    expect(choices(list('Entrada'))).toEqual(INPUTS.map(({ name }) => name));
    expect(chosen(list('Entrada'))).toBe('USB AUDIO  CODEC, entrada 2');
    expect(choices(list('Salida'))).toEqual(OUTPUTS.map(({ name }) => name));
    expect(chosen(list('Salida'))).toBe('USB AUDIO  CODEC');
  });

  it('Interfaz con dos entradas: elegir la segunda manda su identificador tal cual', () => {
    const app = startInDesktopApp(FIRST_TIME);

    choose(list('Entrada'), (text) => text === INPUT_2.name);

    expect(app.commands()).toEqual([{ type: 'setInput', id: 'USB AUDIO  CODEC#1' }]);
  });

  it('elegir la salida manda su identificador tal cual', () => {
    const app = startInDesktopApp(FIRST_TIME);

    choose(list('Salida'), (text) => text === CODEC.name);

    expect(app.commands()).toEqual([{ type: 'setOutput', id: 'USB AUDIO  CODEC' }]);
  });

  it('Abrir la app sin la interfaz: lo elegido sale como no conectado, y se puede elegir otra', () => {
    const app = startInDesktopApp({
      input: unplugged(INPUT_1, [MICROPHONE]),
      output: unplugged(CODEC, [SPEAKERS]),
      canListen: false,
    });

    expect(chosen(list('Entrada'))).toBe('USB AUDIO  CODEC, entrada 1 (no conectada)');
    expect(chosen(list('Salida'))).toBe('USB AUDIO  CODEC (no conectada)');
    expect(choices(list('Entrada'))).toHaveLength(2);

    choose(list('Entrada'), (text) => text === MICROPHONE.name);
    expect(app.commands()).toEqual([{ type: 'setInput', id: MICROPHONE.id }]);
  });

  it('Volver a enchufarla: deja de salir como no conectada', () => {
    const app = startInDesktopApp({ input: unplugged(INPUT_1, [MICROPHONE]), canListen: false });
    expect(chosen(list('Entrada'))).toBe('USB AUDIO  CODEC, entrada 1 (no conectada)');

    app.sendState({ input: using(INPUT_1, INPUTS), canListen: true });

    expect(chosen(list('Entrada'))).toBe(INPUT_1.name);
    expect(choices(list('Entrada'))).toEqual(INPUTS.map(({ name }) => name));
  });

  it('un estado con las mismas opciones no vuelve a crear las listas, que pueden estar abiertas', () => {
    const app = startInDesktopApp();
    const lists = [list('Entrada'), list('Salida'), list('Plugin')];
    const options = lists.map((control) => [...control.options]);

    app.sendState({ input: using(INPUT_2, INPUTS), listening: true, notices: [{ code: 'feedbackRisk' }] });

    expect(chosen(list('Entrada'))).toBe(INPUT_2.name);
    [list('Entrada'), list('Salida'), list('Plugin')].forEach((control, index) => {
      expect(control).toBe(lists[index]);
      expect(control.options).toHaveLength(options[index]!.length);
      [...control.options].forEach((option, position) => expect(option).toBe(options[index]![position]));
    });
  });
});

describe('3.2 Controles de la guitarra', () => {
  it.each([
    { name: 'apagada', state: { listening: false, canListen: true }, expected: { on: 'false', disabled: false } },
    { name: 'encendida', state: { listening: true, canListen: true }, expected: { on: 'true', disabled: false } },
    { name: 'sin entrada y salida en uso', state: { listening: false, canListen: false }, expected: { on: 'false', disabled: true } },
  ])('Encender y apagar: el botón dice lo mismo en las dos pantallas, con la guitarra $name', async ({ state, expected }) => {
    const app = startInDesktopApp();
    await chooseSong();

    app.sendState(state);

    inBothStages((stage) => {
      expect(stage.contains(button(LISTEN))).toBe(true);
      expect(guitar()).toEqual(expected);
    });
  });

  it('Encender y apagar: cada pulsación pide lo contrario de lo que hay, desde las dos pantallas', async () => {
    const app = startInDesktopApp();
    await chooseSong();

    click(LISTEN);
    expect(app.commands()).toEqual([{ type: 'setListening', on: true }]);
    app.sendState({ listening: true });
    play();
    click(LISTEN);

    expect(app.commands()).toEqual([
      { type: 'setListening', on: true },
      { type: 'setListening', on: false },
    ]);
  });

  it('Cambiar de pantalla: la canción se pausa, la guitarra sigue encendida y no se manda ninguna orden', async () => {
    const app = startInDesktopApp({ listening: true });
    await openRepeats();
    select('Guitarra');
    disableCountIn();
    click('Reproducir');
    elapse(5);

    goToPreparation();
    openSound();
    elapse(10);

    expect(guitar()).toEqual({ on: 'true', disabled: false });
    play();
    expect(guitar()).toEqual({ on: 'true', disabled: false });
    expect(findButton('Pausar')).toBeUndefined();
    expect(seconds()).toBeCloseTo(5, 3);
    expect(app.commands()).toEqual([]);
  });

  const pointer = (kind: string) => volume().dispatchEvent(new MouseEvent(kind, { bubbles: true }));
  function dragVolumeTo(percentage: number): void {
    volume().value = String(percentage);
    volume().dispatchEvent(new Event('input', { bubbles: true }));
  }
  function releaseVolume(): void {
    pointer('pointerup');
    volume().dispatchEvent(new Event('change', { bubbles: true }));
  }
  function chooseVolume(percentage: number): void {
    pointer('pointerdown');
    dragVolumeTo(percentage);
    releaseVolume();
  }

  it('el volumen va de 0 a 100, de uno en uno, y empieza en el de la app', async () => {
    startInDesktopApp({ volume: 35 });
    await chooseSong();

    inBothStages(() => {
      const { min, max, step, value } = volume();
      expect({ min, max, step: step || '1', value }).toEqual({ min: '0', max: '100', step: '1', value: '35' });
    });
  });

  it.each([0, 33, 100])('mover el volumen manda el número entero: %i', (percentage) => {
    const app = startInDesktopApp();

    chooseVolume(percentage);

    // Soltar puede repetir el último valor.
    const sent = app.commands();
    expect(sent.length).toBeGreaterThan(0);
    for (const command of sent) expect(command).toEqual({ type: 'setVolume', volume: percentage });
  });

  it('Mismo valor en las dos pantallas: el 80 % puesto en el juego se ve en la preparación', async () => {
    startInDesktopApp();
    await chooseSong();
    play();
    expect(volume().value).toBe('50');

    // La app no contesta a esta orden.
    chooseVolume(80);
    goToPreparation();
    openSound();

    expect(volume().value).toBe('80');
  });

  it('un estado que llega mientras se arrastra el volumen no mueve el control, y al soltarlo vuelve a seguir a la app', () => {
    const app = startInDesktopApp();
    pointer('pointerdown');
    dragVolumeTo(80);

    app.sendState({ volume: 50, listening: true });

    expect(volume().value).toBe('80');
    expect(guitar().on).toBe('true');

    dragVolumeTo(90);
    releaseVolume();
    expect(app.commands().at(-1)).toEqual({ type: 'setVolume', volume: 90 });
    app.sendState({ volume: 30 });
    expect(volume().value).toBe('30');
  });

  it('al llegar un estado, el control del volumen es el mismo y conserva el foco', async () => {
    const app = startInDesktopApp();
    await chooseSong();

    inBothStages(() => {
      const control = volume();
      control.focus();

      app.sendState({ listening: true, notices: [{ code: 'feedbackRisk' }] });
      app.sendState({ listening: false, notices: [] });

      expect(volume()).toBe(control);
      expect(document.activeElement).toBe(control);
    });
  });

  it('Tocar con la guitarra apagada: el nivel sube y baja en las dos pantallas, en decibelios de -60 a 0', async () => {
    const app = startInDesktopApp({ listening: false });
    await chooseSong();

    inBothStages(() => {
      expect(meter().getAttribute('aria-valuemin')).toBe('-60');
      expect(meter().getAttribute('aria-valuemax')).toBe('0');
      const levels = [0.1, 0.5, 1, 0.0001, 0].map((peak) => {
        app.sendInputLevel(peak);
        return level();
      });
      expect(levels).toEqual([-20, -6, 0, -60, -60]);
    });
    expect(guitar().on).toBe('false');
  });
});

describe('3.3 Plugin', () => {
  it('la lista tiene «Sin plugin» y cada plugin con su nombre y su formato', () => {
    startInDesktopApp();

    const texts = choices(list('Plugin'));
    expect(texts).toHaveLength(4);
    expect(texts).toContain('Sin plugin');
    for (const plugin of [TONEGRID, TONEGRID_VST3, NEURONTUBE]) {
      expect(texts.filter(isPluginText(plugin))).toHaveLength(1);
    }
    expect(chosen(list('Plugin'))).toBe('Sin plugin');
  });

  it('Elegir y abrir su ventana: manda el plugin elegido y, cuando está listo, la orden de abrir su ventana', () => {
    const app = startInDesktopApp();

    choose(list('Plugin'), isPluginText(TONEGRID));
    expect(app.commands()).toEqual([{ type: 'selectPlugin', id: TONEGRID.id }]);

    app.sendState({ plugin: { selected: TONEGRID.id, status: 'ready' } });
    expect(chosen(list('Plugin'))).toSatisfy(isPluginText(TONEGRID));
    click(PLUGIN_WINDOW);
    expect(app.commands().slice(1)).toEqual([{ type: 'openPluginWindow' }]);
  });

  it('Quitar el plugin: «Sin plugin» manda un plugin nulo', () => {
    const app = startInDesktopApp({ plugin: { selected: TONEGRID.id, status: 'ready' } });

    choose(list('Plugin'), (text) => text === 'Sin plugin');

    expect(app.commands()).toEqual([{ type: 'selectPlugin', id: null }]);
  });

  it.each([
    { status: 'none', selected: null, disabled: true },
    { status: 'loading', selected: TONEGRID.id, disabled: true },
    { status: 'ready', selected: TONEGRID.id, disabled: false },
    { status: 'unavailable', selected: null, disabled: true },
  ] as const)('el botón de la ventana solo se activa con un plugin listo: $status', ({ status, selected, disabled }) => {
    startInDesktopApp({ plugin: { selected, status } });

    expect(soundSection().contains(button(PLUGIN_WINDOW))).toBe(true);
    expect(button(PLUGIN_WINDOW).disabled).toBe(disabled);
  });

  /** Los textos a la vista en la preparación que dicen que algo se está cargando. */
  const loadingTexts = () =>
    [...preparation().querySelectorAll('*')]
      .filter((element) => element.children.length === 0 && isVisible(element))
      .map((element) => element.textContent ?? '')
      .filter((text) => /cargando/i.test(text));

  it('mientras el plugin carga, lo dice y sale elegido en la lista', () => {
    const app = startInDesktopApp({ plugin: { selected: NEURONTUBE.id, status: 'loading' } });
    expect(loadingTexts()).toHaveLength(1);
    expect(chosen(list('Plugin'))).toSatisfy(isPluginText(NEURONTUBE));

    app.sendState({ plugin: { selected: NEURONTUBE.id, status: 'ready' } });

    expect(loadingTexts()).toEqual([]);
  });

  it('Ya no está: la lista queda en «Elige un plugin», y se puede elegir uno o ninguno', () => {
    const app = startInDesktopApp({ plugin: { selected: null, status: 'unavailable' } });
    expect(chosen(list('Plugin'))).toBe('Elige un plugin');

    choose(list('Plugin'), isPluginText(TONEGRID));
    app.sendState();
    expect(chosen(list('Plugin'))).toBe('Elige un plugin');
    choose(list('Plugin'), (text) => text === 'Sin plugin');

    expect(app.commands()).toEqual([
      { type: 'selectPlugin', id: TONEGRID.id },
      { type: 'selectPlugin', id: null },
    ]);
  });

  it('Falla al elegirlo: la lista vuelve al plugin anterior', () => {
    const app = startInDesktopApp({ plugin: { selected: TONEGRID.id, status: 'ready' } });
    choose(list('Plugin'), isPluginText(NEURONTUBE));

    app.sendState({ notices: [{ code: 'pluginFailed', name: NEURONTUBE.name }] });

    expect(chosen(list('Plugin'))).toSatisfy(isPluginText(TONEGRID));
  });
});

describe('3.4 Avisos', () => {
  const NOTICES: { scenario: string; notice: Notice; words: RegExp[] }[] = [
    {
      scenario: 'Primera vez',
      notice: { code: 'chooseDevices' },
      words: [/eli[gj]/i, /salida/i, /canción/i, /entrada/i, /instrumento/i],
    },
    { scenario: 'Solo la salida', notice: { code: 'chooseInput' }, words: [/eli[gj]/i, /entrada/i, /instrumento/i] },
    { scenario: 'Solo la entrada', notice: { code: 'chooseOutput' }, words: [/eli[gj]/i, /salida/i, /canción/i] },
    {
      scenario: 'Permiso denegado',
      notice: { code: 'permissionDenied' },
      words: [/Ajustes del Sistema/, /Privacidad y seguridad/, /Micrófono/],
    },
    { scenario: 'Falta la entrada', notice: { code: 'inputMissing', name: CODEC.name }, words: [/entrada/i, /conectad|enchufad/i] },
    { scenario: 'Falta la salida', notice: { code: 'outputMissing', name: CODEC.name }, words: [/salida/i, /conectad|enchufad/i] },
    { scenario: 'No se puede abrir', notice: { code: 'deviceFailed', name: CODEC.name }, words: [/abrir/i] },
    { scenario: 'Micrófono y altavoces del Mac', notice: { code: 'feedbackRisk' }, words: [/acopl/i] },
    { scenario: 'Ya no está', notice: { code: 'pluginMissing', name: 'ToneGrid' }, words: [/enc(ue|o)ntr/i] },
    { scenario: 'Falla al elegirlo', notice: { code: 'pluginFailed', name: 'ToneGrid' }, words: [/carg/i] },
    { scenario: 'Cierra la app al cargarse', notice: { code: 'pluginCrashed', name: 'ToneGrid' }, words: [/cerr|cierr/i] },
    { scenario: 'Plugin que no es un efecto', notice: { code: 'pluginNotEffect', name: 'ToneGrid' }, words: [/sirve|efecto/i] },
  ];

  it.each(NOTICES)(
    '$scenario: el aviso $notice.code se ve en las dos pantallas y desaparece al salir del estado',
    async ({ notice, words }) => {
      const app = startInDesktopApp();
      await chooseSong();

      inBothStages(() => {
        app.sendState({ notices: [] });
        expect(notices()).toBe('');

        app.sendState({ notices: [notice] });
        for (const word of words) expect(notices()).toMatch(word);
        // Con sus dos espacios, si los lleva.
        expect(notices()).toContain(notice.name ?? '');

        app.sendState({ notices: [] });
        expect(notices()).toBe('');
      });
    },
  );

  it('Textos según el sistema: en Windows, el aviso del permiso dice dónde se activa y no nombra el Mac', async () => {
    const app = startInDesktopApp({ system: 'windows' });
    await chooseSong();

    inBothStages(() => {
      app.sendState({ canListen: false, notices: [{ code: 'permissionDenied' }] });

      expect(notices()).toMatch(/Windows/);
      expect(notices()).toMatch(/Configuración[^]*Privacidad y seguridad[^]*Micrófono/);
      // Allí el apartado se llama solo «Privacidad».
      expect(notices()).toMatch(/Windows 10/);
      expect(notices()).toMatch(/Privacidad(?! y seguridad)/);
      expect(notices()).toMatch(/aplicaciones de escritorio/);
      expect(notices()).not.toMatch(/\bmac|Ajustes del Sistema/i);
    });
  });

  it('Micrófono y altavoces del PC: en Windows, el aviso de acople habla del PC y no nombra el Mac', async () => {
    const app = startInDesktopApp({ system: 'windows' });
    await chooseSong();

    inBothStages(() => {
      app.sendState({ notices: [{ code: 'feedbackRisk' }] });

      expect(notices()).toMatch(/acopl/i);
      expect(notices()).toMatch(/\bPC\b/);
      expect(notices()).not.toMatch(/\bmac/i);
      expect(guitar().disabled).toBe(false);
    });
  });

  it.each([
    {
      code: 'permissionDenied',
      text: 'macOS no deja que la app oiga tu instrumento. Dale permiso en Ajustes del Sistema, en Privacidad y seguridad, Micrófono.',
    },
    {
      code: 'feedbackRisk',
      text: 'El micrófono y los altavoces del Mac se pueden acoplar y dar un pitido fuerte. Es mejor usar auriculares.',
    },
  ] as const)('Textos según el sistema: en Mac, el aviso $code no cambia', async ({ code, text }) => {
    const app = startInDesktopApp({ system: 'mac' });
    await chooseSong();
    app.sendState({ notices: [{ code }] });

    inBothStages(() => expect(notices()).toBe(text));
  });

  it.each([
    { scenario: 'Solo la salida', code: 'chooseInput', other: /salida|canción/i },
    { scenario: 'Solo la entrada', code: 'chooseOutput', other: /entrada/i },
  ] as const)('$scenario: el aviso $code solo dice lo que falta', ({ code, other }) => {
    startInDesktopApp({ canListen: false, notices: [{ code }] });

    expect(notices()).not.toBe('');
    expect(notices()).not.toMatch(other);
  });

  it('No se puede abrir: se puede volver a intentar con la misma interfaz', async () => {
    const app = startInDesktopApp();
    expect(findButton('Volver a intentarlo')).toBeUndefined();

    app.sendState({ canListen: false, notices: [{ code: 'deviceFailed', name: CODEC.name }] });
    const sentBefore = app.commands().length;
    click('Volver a intentarlo');
    expect(app.commands().slice(sentBefore)).toEqual([{ type: 'setInput', id: INPUT_1.id }]);

    app.sendState({ canListen: true, notices: [] });
    expect(findButton('Volver a intentarlo')).toBeUndefined();
  });

  it('varios avisos a la vez se ven todos, en el orden de la app', async () => {
    const app = startInDesktopApp();
    await chooseSong();
    app.sendState({
      notices: [
        { code: 'pluginMissing', name: 'ToneGrid' },
        { code: 'inputMissing', name: 'Interfaz A' },
        { code: 'outputMissing', name: 'Interfaz B' },
      ],
    });

    inBothStages(() => expect(notices()).toMatch(/ToneGrid[^]*Interfaz A[^]*Interfaz B/));
  });

  /** Pone la canción en marcha y la deja en el segundo 5. */
  async function playFiveSeconds(): Promise<void> {
    await openRepeats();
    select('Guitarra');
    disableCountIn();
    click('Reproducir');
    elapse(5);
  }

  it('Sin elegir nada en Sonido: a los 5 segundos la canción está en el 5,000 y la guitarra no se puede encender', async () => {
    startInDesktopApp(FIRST_TIME);

    await playFiveSeconds();

    expect(seconds()).toBeCloseTo(5, 3);
    expect(guitar()).toEqual({ on: 'false', disabled: true });
  });

  it('Permiso denegado: no se puede encender la guitarra, y se puede pasar al juego y reproducir la canción', async () => {
    startInDesktopApp({ canListen: false, notices: [{ code: 'permissionDenied' }] });
    expect(guitar()).toEqual({ on: 'false', disabled: true });

    await playFiveSeconds();

    expect(notices()).toMatch(/Privacidad y seguridad/);
    expect(guitar()).toEqual({ on: 'false', disabled: true });
    expect(seconds()).toBeCloseTo(5, 3);
  });

  it('Desenchufar mientras se toca y volver a enchufarla: avisa, apaga la guitarra y la canción sigue', async () => {
    const app = startInDesktopApp({ listening: true });
    await playFiveSeconds();
    expect(guitar()).toEqual({ on: 'true', disabled: false });

    app.sendState({
      input: unplugged(INPUT_1, [MICROPHONE]),
      canListen: false,
      listening: false,
      notices: [{ code: 'inputMissing', name: CODEC.name }],
    });
    elapse(1);

    expect(notices()).toContain(CODEC.name);
    expect(guitar()).toEqual({ on: 'false', disabled: true });
    expect(findButton('Pausar')).toBeDefined();
    expect(seconds()).toBeCloseTo(6, 3);

    app.sendState({ input: using(INPUT_1, INPUTS), canListen: true, notices: [] });
    elapse(1);

    expect(notices()).toBe('');
    expect(guitar()).toEqual({ on: 'false', disabled: false });
    expect(seconds()).toBeCloseTo(7, 3);
    expect(app.commands()).toEqual([]);
  });
});

describe('3.5 Panel de pistas recordado', () => {
  const panel = () => foldingPanel('Pistas');
  /** Deja que salgan los `toggle` pendientes: el navegador avisa después de plegar, no en el momento. */
  const pendingToggles = () => new Promise((resolve) => setTimeout(resolve));

  async function clickPanelTitle(): Promise<void> {
    panel().querySelector('summary')!.click();
    await pendingToggles();
  }

  it('Cerrar y volver a abrir: el panel sale plegado si así quedó, y no se manda ninguna orden', async () => {
    const app = startInDesktopApp({ tracksPanelOpen: false });
    await pendingToggles();
    await chooseSong();
    play();

    expect(panel().open).toBe(false);
    await pendingToggles();
    expect(app.commands()).toEqual([]);
  });

  it('plegar y desplegar manda cada cambio una sola vez, y cambiar de pantalla no manda nada', async () => {
    const app = startInDesktopApp({ tracksPanelOpen: true });
    await pendingToggles();
    await chooseSong();
    play();
    expect(panel().open).toBe(true);

    await clickPanelTitle();
    expect(panel().open).toBe(false);
    expect(app.commands()).toEqual([{ type: 'setTracksPanelOpen', open: false }]);

    goToPreparation();
    play();
    await clickPanelTitle();

    expect(panel().open).toBe(true);
    expect(app.commands()).toEqual([
      { type: 'setTracksPanelOpen', open: false },
      { type: 'setTracksPanelOpen', open: true },
    ]);
  });

  it('solo cuenta el primer estado: los siguientes no pliegan ni despliegan el panel', async () => {
    const app = startInDesktopApp({ tracksPanelOpen: false });
    await pendingToggles();
    await chooseSong();
    play();

    app.sendState({ tracksPanelOpen: true });
    expect(panel().open).toBe(false);

    await clickPanelTitle();
    app.sendState({ tracksPanelOpen: false });
    expect(panel().open).toBe(true);
    await pendingToggles();
    expect(app.commands()).toEqual([{ type: 'setTracksPanelOpen', open: true }]);
  });
});

describe('Separación recordada', () => {
  it('Volver a abrirla: el control y la autopista salen al 180 %, y no se manda ninguna orden', async () => {
    const app = startInDesktopApp({ noteSpacing: 180 });
    await chooseSong();
    play();

    expect(spacing().value).toBe('180');
    expect(drawnSeparation()).toBeCloseTo(1.8, 6);
    expect(app.commands()).toEqual([]);
  });

  it('solo cuenta el primer estado: los siguientes no mueven el control, y moverlo manda su valor', async () => {
    const app = startInDesktopApp({ noteSpacing: 180 });
    await chooseSong();
    play();

    app.sendState({ noteSpacing: 120 });
    expect(spacing().value).toBe('180');
    expect(drawnSeparation()).toBeCloseTo(1.8, 6);

    chooseSpacing(130);
    app.sendState({ noteSpacing: 180 });
    expect(spacing().value).toBe('130');
    expect(drawnSeparation()).toBeCloseTo(1.3, 6);
    expect(app.commands()).toEqual([{ type: 'setNoteSpacing', spacing: 130 }]);
  });

  it('Mover el control con la canción en marcha: cambia lo que se ve y la canción sigue, sin órdenes al motor', async () => {
    const app = startInDesktopApp({ noteSpacing: 100 });
    await openRepeats();
    select('Guitarra');
    disableCountIn();
    click('Reproducir');
    elapse(5);
    const farthest = () => Math.max(...view().notes.map(({ timeLeft }) => timeLeft));
    expect(farthest()).toBeGreaterThan(3);
    const songCommands = app.songCommands().length;

    chooseSpacing(200);

    expect(drawnSeparation()).toBeCloseTo(2, 6);
    expect(farthest()).toBeLessThanOrEqual(2);
    expect(seconds()).toBeCloseTo(5, 3);
    elapse(1);
    expect(seconds()).toBeCloseTo(6, 3);
    expect(findButton('Pausar')).toBeDefined();
    expect(app.songCommands()).toHaveLength(songCommands);
  });
});

describe('3.6 Medida de imágenes', () => {
  // Fracciones exactas en binario, para que un segundo sea justo un segundo.
  const FAST = 1 / 64;
  const SLOW = 1 / 32;

  function frames(count: number, interval = FAST): void {
    for (let index = 0; index < count; index++) elapse(interval);
  }

  async function startInGame(): Promise<FakeDesktopApp> {
    const app = startInDesktopApp();
    await openRepeats();
    select('Guitarra');
    frame();
    return app;
  }

  const report = (frameCount: number, slowFrames: number) => ({
    type: 'reportFrames',
    frames: frameCount,
    milliseconds: expect.closeTo(1000, 3),
    slowFrames,
  });

  it('Cinco minutos tocando: con la canción en marcha manda cada segundo las imágenes, el tiempo y las lentas', async () => {
    const app = await startInGame();
    disableCountIn();
    click('Reproducir');

    frames(63);
    expect(app.frameReports()).toEqual([]);
    frames(1);
    expect(app.frameReports()).toEqual([report(64, 0)]);

    frames(60);
    frames(2, SLOW);
    expect(app.frameReports()).toEqual([report(64, 0), report(62, 2)]);
  });

  it('una imagen es lenta si tarda más de 25 ms: 26 lo es y 24, no', async () => {
    const app = await startInGame();
    disableCountIn();
    click('Reproducir');

    frames(20, 0.024);
    frames(20, 0.026);
    // Por si el redondeo deja la suma un poco por debajo del segundo.
    frames(1);

    expect(app.frameReports().map(({ slowFrames }) => slowFrames)).toEqual([20]);
  });

  it('las correcciones del reloj de la canción no cuentan como imágenes lentas ni como tiempo', async () => {
    const app = await startInGame();
    disableCountIn();
    click('Reproducir');

    frames(32);
    correctClock(0.04);
    frames(32);

    expect(app.frameReports()).toEqual([report(64, 0)]);
  });

  it('la cuenta atrás no se mide', async () => {
    const app = await startInGame();
    click('Reproducir');

    // Cuatro pulsos a 120: dos segundos.
    frames(128);
    expect(app.frameReports()).toEqual([]);

    frames(64);
    expect(app.frameReports()).toEqual([report(64, 0)]);
  });

  it.each([
    { where: 'en pausa', stop: () => click('Pausar'), resume: () => {} },
    { where: 'en la preparación', stop: goToPreparation, resume: play },
  ])('$where no manda nada, y ese tiempo no cuenta al seguir', async ({ stop, resume }) => {
    const app = await startInGame();
    disableCountIn();
    click('Reproducir');
    frames(64);
    stop();
    expect(app.frameReports()).toHaveLength(1);

    frames(200, SLOW);
    expect(app.frameReports()).toHaveLength(1);

    resume();
    click('Reproducir');
    frames(128);
    expect(app.frameReports()).toEqual([report(64, 0), report(64, 0), report(64, 0)]);
  });
});

describe('3.7 Qué se comprueba', () => {
  const openTechniques = () => open('techniques.gp', 'Técnicas');
  const lastChecked = (app: FakeDesktopApp) => app.checkedNotes().at(-1)!;

  it('Notas muertas, ligados y slides: se manda lo que se pica, agrupado por instante, con la afinación de la pista', async () => {
    const app = startInDesktopApp();
    await openTechniques();
    select('Técnicas');

    expect(lastChecked(app)).toEqual({
      type: 'setCheckedNotes',
      target: expect.any(Number),
      since: 0,
      strings: [40, 45, 50, 55, 59, 64],
      notes: [
        [0.5, [50]],
        [1.5, [57]],
        [3, [60]],
        [4, [64]],
        [4.5, [66]],
        [6, [47, 52, 57]],
      ],
    });
  });

  it('Sin marcas: con batería van vacías', async () => {
    const app = startInDesktopApp();
    await openQuintet();
    select('Batería');

    expect(lastChecked(app)).toMatchObject({ strings: [], notes: [] });
  });

  it('al cambiar de pista o de archivo se mandan con un `target` mayor, y volver a la misma no manda nada', async () => {
    const app = startInDesktopApp();
    await openQuintet();
    select('Guitarra solista');
    select('Guitarra solista');
    select('Bajo');
    await openTechniques();
    select('Técnicas');

    const targets = app.checkedNotes().map(({ target }) => target);
    expect(targets).toHaveLength(3);
    expect(targets).toEqual([...new Set(targets)].sort((a, b) => a - b));
  });
});

describe('Cuándo se pone a cero la cuenta', () => {
  const LEAD = 0.25;
  /** `repeats.gp` dura 24 segundos. */
  const PAST_THE_END = 30;

  /** La guitarra encendida y «Con repeticiones» en marcha, sin cuenta atrás. */
  async function playRepeats(): Promise<FakeDesktopApp> {
    const app = startInDesktopApp({ listening: true });
    await openRepeats();
    select('Guitarra');
    disableCountIn();
    setLead(LEAD);
    click('Reproducir');
    return app;
  }

  /** Comprueba que `action` empieza la cuenta de cero desde el momento en que la canción vuelve a empezar. */
  function expectReset(app: FakeDesktopApp, action: () => void): void {
    const previous = app.checkedNotes().at(-1)!;
    const sentBefore = app.checkedNotes().length;

    action();

    expect(app.checkedNotes()).toHaveLength(sentBefore + 1);
    const sent = app.checkedNotes().at(-1)!;
    expect(sent).toEqual({ ...previous, target: expect.any(Number), since: near(songClock() + LEAD) });
    expect(sent.target).toBeGreaterThan(previous.target);
    expect(app.songCommands().at(-1)).toMatchObject({ type: 'setTransport', startsAt: sent.since });
  }

  it('Se borra: al volver al principio en marcha se mandan las notas otra vez, con `since` en la hora de la orden', async () => {
    const app = await playRepeats();
    elapse(5);

    expectReset(app, () => click('Volver al principio'));

    // La página ya espera los resultados del `target` nuevo.
    elapse(LEAD + 0.1);
    app.sendNoteMarks([[0, true]]);
    expect(view().flashes).toHaveLength(1);
  });

  it('Se borra: al volver al principio en pausa', async () => {
    const app = await playRepeats();
    elapse(5);
    click('Pausar');
    elapse(1);

    expectReset(app, () => click('Volver al principio'));
  });

  it('Se borra: al reproducir otra vez la canción acabada', async () => {
    const app = await playRepeats();
    elapse(PAST_THE_END);

    expectReset(app, () => click('Reproducir'));
  });

  it('Se borra: al reproducir con la barra espaciadora la canción acabada', async () => {
    const app = await playRepeats();
    elapse(PAST_THE_END);

    expectReset(app, pressSpace);
  });

  it('Se conserva: pausar, seguir, cambiar la velocidad, saltar, repetir un trozo y volver a la misma pista no mandan nada', async () => {
    const app = await playRepeats();
    const sentBefore = app.checkedNotes().length;

    elapse(5);
    click('Pausar');
    elapse(1);
    click('Reproducir');
    elapse(1);
    chooseSpeed(50);
    elapse(1);
    drag(10, 10, 24);
    elapse(1);
    drag(2, 6, 24);
    elapse(10);
    click('Quitar repetición');
    select('Guitarra');

    expect(app.checkedNotes()).toHaveLength(sentBefore);
  });

  it('Se borra: al cambiar de pista, con `since` 0', async () => {
    const app = startInDesktopApp({ listening: true });
    await openQuintet();
    select('Guitarra solista');
    setLead(LEAD);
    const previous = app.checkedNotes().at(-1)!;

    select('Bajo');

    const sent = app.checkedNotes().at(-1)!;
    expect(sent.since).toBe(0);
    expect(sent.target).toBeGreaterThan(previous.target);
  });

  it('Se borra: al abrir otra canción, con `since` 0', async () => {
    const app = await playRepeats();
    elapse(5);
    const previous = app.checkedNotes().at(-1)!;

    await open('techniques.gp', 'Técnicas');
    select('Técnicas');

    const sent = app.checkedNotes().at(-1)!;
    expect(sent.since).toBe(0);
    expect(sent.target).toBeGreaterThan(previous.target);
  });
});

describe('Porcentajes junto al compás', () => {
  const DASH = 'Correctas — · Incorrectas —';
  const EIGHT_OF_TEN = 'Correctas 80 % · Incorrectas 20 %';
  /** Ocho aciertos y dos fallos. */
  const RESULTS = Array.from({ length: 10 }, (_, index): [number, boolean] => [index, index < 8]);

  /** Lo que se lee de los porcentajes, o null si no se ve nada de ellos, tampoco un guion. */
  function score(): string | null {
    const found = [...root.querySelectorAll('*')]
      .filter(isVisible)
      .map(textOf)
      .find((text) => /^Correctas .* Incorrectas .*$/.test(text));
    return found ?? null;
  }

  /** En el juego, con «Con repeticiones» parada y sin cuenta atrás. */
  async function startRepeats(changes: Partial<SoundState> = { listening: true }): Promise<FakeDesktopApp> {
    const app = startInDesktopApp(changes);
    await openRepeats();
    select('Guitarra');
    disableCountIn();
    return app;
  }

  it('Sin notas todavía: en los controles del juego, junto al compás, se ve un guion en cada uno', async () => {
    await startRepeats();

    expect(score()).toBe(DASH);
    const controls = game().querySelector('.controls')!;
    expect([...controls.children].filter(isVisible).map(textOf)).toContain(DASH);
  });

  it('Ocho de diez: se ven los porcentajes de los resultados que llegan', async () => {
    const app = await startRepeats();
    click('Reproducir');
    elapse(5);

    app.sendNoteMarks(RESULTS);

    expect(score()).toBe(EIGHT_OF_TEN);
  });

  it('Canción acabada: al pausar y al acabar siguen a la vista, con las últimas notas incluidas', async () => {
    const app = await startRepeats();
    click('Reproducir');
    elapse(5);
    click('Pausar');
    app.sendNoteMarks(RESULTS);
    expect(score()).toBe(EIGHT_OF_TEN);

    click('Reproducir');
    // `repeats.gp` dura 24 segundos.
    elapse(30);
    app.sendNoteMarks([[10, false]]);

    expect(score()).toBe('Correctas 73 % · Incorrectas 27 %');
  });

  it('Se borra: al volver al principio se ve un guion', async () => {
    const app = await startRepeats();
    click('Reproducir');
    elapse(5);
    app.sendNoteMarks(RESULTS);

    click('Volver al principio');

    expect(score()).toBe(DASH);
  });

  it('Apagar la guitarra con marcas a la vista: desaparecen, y al encenderla se ven los que había', async () => {
    const app = await startRepeats();
    click('Reproducir');
    elapse(5);
    app.sendNoteMarks(RESULTS);

    app.sendState({ listening: false });
    expect(score()).toBeNull();

    app.sendState({ listening: true });
    expect(score()).toBe(EIGHT_OF_TEN);
  });

  it('Sin marcas: con la guitarra apagada desde el principio no se ve ni el guion', async () => {
    await startRepeats({ listening: false });

    expect(score()).toBeNull();
  });

  it('Sin marcas: con una pista de batería no se ve nada, y al volver a la guitarra se ve un guion', async () => {
    const app = startInDesktopApp({ listening: true });
    await openQuintet();
    select('Guitarra solista');
    app.sendNoteMarks([[0, true]]);

    select('Batería');
    expect(score()).toBeNull();

    select('Guitarra solista');
    expect(score()).toBe(DASH);
  });

  it('Sin marcas: en el navegador no se ve nada', async () => {
    startApp();
    await openRepeats();
    select('Guitarra');

    expect(score()).toBeNull();
  });
});

describe('3.8 Destello al acertar', () => {
  /** El de la 5.ª cuerda, traste 5: la primera nota que se comprueba de «Técnicas», en el segundo 0,5. */
  const FIRST = { level: 1, color: '#ffd92e', fret: 5, open: false, age: 0 };

  /** La guitarra encendida y la canción de técnicas en marcha desde el principio, sin cuenta atrás. */
  async function playTechniques(): Promise<FakeDesktopApp> {
    const app = startInDesktopApp({ listening: true });
    await open('techniques.gp', 'Técnicas');
    select('Técnicas');
    disableCountIn();
    click('Reproducir');
    return app;
  }

  /** Lo mismo, con el destello de la primera nota recién salido. */
  async function hitFirst(): Promise<FakeDesktopApp> {
    const app = await playTechniques();
    elapse(0.6);
    app.sendNoteMarks([[0, true]]);
    return app;
  }

  it('Acierto y fallo: el cuadrado acertado brilla con el color de su cuerda, y el fallado no', async () => {
    const app = await playTechniques();
    elapse(0.6);
    expect(view().flashes).toEqual([]);

    app.sendNoteMarks([[0, true]]);
    expect(view().flashes).toEqual([FIRST]);

    elapse(1);
    app.sendNoteMarks([[1, false]]);
    expect(view().flashes).toEqual([]);
  });

  it('un acierto que llega fuera del juego no brilla al volver', async () => {
    const app = await playTechniques();
    elapse(0.6);
    click('Volver a la preparación');
    app.sendNoteMarks([[0, true]]);
    elapse(1);

    click('Tocar');

    expect(view().flashes).toEqual([]);
  });

  it('brilla aunque sea corta y ya haya pasado la línea', async () => {
    const app = await playTechniques();
    elapse(1.2);
    expect(view().notes.map(({ timeLeft }) => timeLeft)).not.toContainEqual(near(-0.7));

    app.sendNoteMarks([[0, true]]);

    expect(view().flashes).toEqual([FIRST]);
  });

  it('con la cuerda grave arriba, brilla donde la nota', async () => {
    const app = await playTechniques();
    click('Cuerda grave arriba');
    elapse(0.6);

    app.sendNoteMarks([[0, true]]);

    expect(view().flashes).toEqual([{ ...FIRST, level: 4 }]);
  });

  it('Acorde: brillan a la vez todos sus cuadrados, también el de la nota muerta', async () => {
    const app = await playTechniques();
    elapse(6.1);
    const squares = view()
      .notes.filter(({ timeLeft }) => Math.abs(timeLeft + 0.1) < 0.001)
      .map(({ level, color, fret, open }) => ({ level, color, fret, open, age: 0 }));
    expect(squares.map(({ level }) => level).sort()).toEqual([0, 1, 2, 3]);

    app.sendNoteMarks([[5, true]]);

    expect(view().flashes).toHaveLength(4);
    expect(view().flashes).toEqual(expect.arrayContaining(squares));
  });

  it('Cuerda al aire: brilla como nota al aire', async () => {
    const app = startInDesktopApp({ listening: true });
    await openQuintet();
    select('Guitarra solista');
    disableCountIn();
    click('Reproducir');
    elapse(0.1);

    app.sendNoteMarks([[0, true]]);

    expect(view().flashes).toEqual([{ level: 5, color: '#b566ff', fret: 0, open: true, age: 0 }]);
  });

  it('se apaga en 0,4 s', async () => {
    await hitFirst();

    elapse(0.3);
    expect(view().flashes).toEqual([{ ...FIRST, age: near(0.3) }]);
    elapse(0.2);
    expect(view().flashes).toEqual([]);
  });

  it('el tiempo es el de la página: se apaga igual en pausa', async () => {
    await hitFirst();
    click('Pausar');

    elapse(0.3);
    expect(view().flashes).toEqual([{ ...FIRST, age: near(0.3) }]);
    elapse(0.2);
    expect(view().flashes).toEqual([]);
  });

  it('y a media velocidad', async () => {
    const app = await playTechniques();
    chooseSpeed(50);
    elapse(1.2);
    app.sendNoteMarks([[0, true]]);

    elapse(0.3);
    expect(view().flashes).toEqual([{ ...FIRST, age: near(0.3) }]);
    elapse(0.2);
    expect(view().flashes).toEqual([]);
  });

  it('Apagar la guitarra: el destello desaparece y no vuelve al encenderla', async () => {
    const app = await hitFirst();

    app.sendState({ listening: false });
    expect(view().flashes).toEqual([]);
    app.sendState({ listening: true });
    expect(view().flashes).toEqual([]);
  });

  it('al volver al principio se borra', async () => {
    await hitFirst();

    click('Volver al principio');

    expect(view().flashes).toEqual([]);
  });

  it('al cambiar de pista se borra', async () => {
    await hitFirst();

    select('Drop D con cejilla');

    expect(view().flashes).toEqual([]);
  });

  it('al abrir otro archivo no queda, ni entran los del anterior', async () => {
    const app = await hitFirst();

    await openQuintet();
    app.sendNoteMarks([[0, true]]);
    select('Guitarra solista');

    expect(view().flashes).toEqual([]);
  });

  it('Sin marcas: con batería y en el navegador no hay ninguno', async () => {
    startApp();
    await openQuintet();
    select('Guitarra solista');
    expect(view().flashes).toEqual([]);

    startInDesktopApp({ listening: true });
    await openQuintet();
    select('Batería');
    expect(drumsView().flashes).toEqual([]);
  });
});

describe('Notas que no se comprueban: bending en pantalla', () => {
  const written = () =>
    [...root.querySelectorAll('*')]
      .filter(isVisible)
      .map(textOf)
      .find((text) => /^Correctas .* Incorrectas .*$/.test(text));

  it('Bending y acorde con bending: los porcentajes y los destellos salen solo de las demás notas', async () => {
    const app = startInDesktopApp({ listening: true });
    await open('articulations.gp', 'Articulaciones');
    select('Comprobación');
    disableCountIn();
    click('Reproducir');
    elapse(1.1);

    // Se piden dos grupos: la nota sin bending y el acorde sin la suya.
    expect(app.checkedNotes().at(-1)!.notes).toEqual([
      [0.5, [55]],
      [1, [50, 57]],
    ]);
    app.sendNoteMarks([[0, false], [1, true]]);

    expect(written()).toBe('Correctas 50 % · Incorrectas 50 %');
    expect(view().flashes.map(({ fret }) => fret).sort()).toEqual([5, 7]);
  });
});
