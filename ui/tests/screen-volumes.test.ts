import { describe, expect, it, vi } from 'vitest';
import type { SoundState } from '../src/sound-bridge';
import {
  accessibleName,
  button,
  click,
  createFakeDesktopApp,
  findButton,
  findVisible,
  foldingPanel,
  game,
  goToPreparation,
  openSound,
  isVisible,
  openQuintet,
  openRepeats,
  play,
  preparation,
  root,
  select,
  startApp,
  trackSwitch,
  visible,
  type FakeDesktopApp,
} from './screen-helpers';

// El módulo real carga Three.js. La pantalla usa la autopista del entorno.
vi.mock('../src/highway', () => ({
  No3DError: class No3DError extends Error {},
  createHighway: () => {
    throw new Error('La pantalla tiene que usar la autopista del entorno');
  },
}));

const STATE: SoundState = {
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
  noteSpacing: 150,
  tracksPanelOpen: true,
  notices: [],
};

const MASTER = 'Volumen principal';
const INSTRUMENT = 'Volumen de mi instrumento';
const METRONOME = 'Volumen del metrónomo';
const BASS = 'Volumen de Bajo';
/** Posición del bajo en quintet.gp, desde 0. */
const BASS_INDEX = 1;
const TRACKS = ['Guitarra solista', 'Bajo', 'Batería', 'Voz', 'Teclado'];

/** Abre la app de escritorio con la guitarra solista elegida, ya en el juego. */
async function startInGame(changes: Partial<SoundState> = {}): Promise<FakeDesktopApp> {
  const app = createFakeDesktopApp({ ...STATE, ...changes });
  startApp(undefined, app.bridge);
  app.sendState();
  await openQuintet();
  select('Guitarra solista');
  return app;
}

const slider = (name: string) => visible<HTMLInputElement>('input[type="range"]', name);
const metronome = () => button('Metrónomo').getAttribute('aria-pressed');

const pointer = (name: string, kind: string) => slider(name).dispatchEvent(new MouseEvent(kind, { bubbles: true }));
function dragTo(name: string, percentage: number): void {
  slider(name).value = String(percentage);
  slider(name).dispatchEvent(new Event('input', { bubbles: true }));
}
function release(name: string): void {
  pointer(name, 'pointerup');
  slider(name).dispatchEvent(new Event('change', { bubbles: true }));
}
function chooseVolume(name: string, percentage: number): void {
  pointer(name, 'pointerdown');
  dragTo(name, percentage);
  release(name);
}

/** Las órdenes que se mandan al hacer algo, sin repetir seguidas: soltar un control puede repetir el último valor. */
function commandsDuring(app: FakeDesktopApp, action: () => void) {
  const before = app.commands().length;
  action();
  const sent = app.commands().slice(before);
  return sent.filter((command, index) => JSON.stringify(command) !== JSON.stringify(sent[index - 1]));
}

describe('Dónde está cada control', () => {
  const sliders = () =>
    [...root.querySelectorAll<HTMLInputElement>('input[type="range"]')].filter(isVisible).map(accessibleName).sort();

  it('en la app, el principal y el del instrumento están en las dos pantallas, y los demás, solo en el juego', async () => {
    await startInGame();

    expect(sliders()).toEqual(
      ['Velocidad', 'Separación entre notas', MASTER, INSTRUMENT, METRONOME, ...TRACKS.map((track) => `Volumen de ${track}`)].sort(),
    );
    expect(game().contains(button('Metrónomo'))).toBe(true);

    goToPreparation();
    openSound();
    expect(sliders()).toEqual([MASTER, INSTRUMENT].sort());
    expect(preparation().contains(slider(MASTER))).toBe(true);
    expect(findButton('Metrónomo')).toBeUndefined();
  });

  it('Página de prueba: en el navegador no hay ningún volumen ni el botón del metrónomo', async () => {
    await startInGame();
    expect(findButton('Metrónomo')).toBeDefined();

    startApp();
    await openQuintet();
    expect(sliders()).toEqual([]);
    expect(findButton('Metrónomo')).toBeUndefined();

    select('Guitarra solista');
    expect(sliders()).toEqual(['Separación entre notas', 'Velocidad']);
    expect(findButton('Metrónomo')).toBeUndefined();
  });

  it('a la vista se llaman «Principal» y «Mi instrumento»', async () => {
    await startInGame();

    expect(slider(MASTER).labels![0]!.textContent).toMatch(/^\s*Principal/);
    expect(slider(INSTRUMENT).labels![0]!.textContent).toMatch(/^\s*Mi instrumento/);
  });
});

describe('Volumen principal y del metrónomo', () => {
  const CASES = [
    { name: MASTER, type: 'setMasterVolume', state: (volume: number) => ({ masterVolume: volume }) },
    { name: METRONOME, type: 'setMetronomeVolume', state: (volume: number) => ({ metronomeVolume: volume }) },
  ];

  it.each(CASES)('$name: va de 0 a 100, de uno en uno, y empieza en el valor de la app', async ({ name, state }) => {
    await startInGame(state(35));

    const { min, max, step, value } = slider(name);
    expect({ min, max, step: step || '1', value }).toEqual({ min: '0', max: '100', step: '1', value: '35' });
  });

  it.each(CASES)('$name: moverlo manda solo su orden, con el número entero', async ({ name, type }) => {
    const app = await startInGame();

    for (const volume of [33, 0, 100]) {
      expect(commandsDuring(app, () => chooseVolume(name, volume))).toEqual([{ type, volume }]);
    }
  });

  it.each(CASES)('$name: un estado no lo mueve mientras se arrastra, y al soltarlo sí', async ({ name, state }) => {
    const app = await startInGame();
    pointer(name, 'pointerdown');
    dragTo(name, 80);

    app.sendState(state(20));
    expect(slider(name).value).toBe('80');

    release(name);
    app.sendState(state(30));
    expect(slider(name).value).toBe('30');
  });

  it('Volumen principal: tiene el mismo valor en las dos pantallas, se mueva en la que se mueva', async () => {
    await startInGame();

    // La app no contesta a estas órdenes.
    chooseVolume(MASTER, 40);
    goToPreparation();
    openSound();
    expect(slider(MASTER).value).toBe('40');

    chooseVolume(MASTER, 70);
    play();
    expect(slider(MASTER).value).toBe('70');
  });

  it('A cero y de vuelta: mover el principal deja los demás controles en su sitio', async () => {
    await startInGame({ volume: 80 });
    chooseVolume(BASS, 30);

    chooseVolume(MASTER, 0);
    chooseVolume(MASTER, 100);

    expect([BASS, METRONOME, INSTRUMENT].map((name) => slider(name).value)).toEqual(['30', '50', '80']);
  });
});

describe('Apagar el metrónomo', () => {
  it('empieza encendido, y cada pulsación lo apaga o lo enciende', async () => {
    const app = await startInGame();
    expect(metronome()).toBe('true');

    expect(commandsDuring(app, () => click('Metrónomo'))).toEqual([{ type: 'setMetronomeOn', on: false }]);
    expect(metronome()).toBe('false');

    expect(commandsDuring(app, () => click('Metrónomo'))).toEqual([{ type: 'setMetronomeOn', on: true }]);
    expect(metronome()).toBe('true');
  });

  it('sigue apagado al cambiar de pista y de archivo, y al llegar un estado', async () => {
    const app = await startInGame();
    click('Metrónomo');

    select('Bajo');
    expect(metronome()).toBe('false');

    await openRepeats();
    select('Guitarra');
    app.sendState();
    expect(metronome()).toBe('false');
  });

  it('Moverlo con el metrónomo apagado: cambia su volumen y sigue apagado', async () => {
    const app = await startInGame();
    click('Metrónomo');

    expect(commandsDuring(app, () => chooseVolume(METRONOME, 25))).toEqual([{ type: 'setMetronomeVolume', volume: 25 }]);

    expect(slider(METRONOME).value).toBe('25');
    expect(metronome()).toBe('false');
  });
});

describe('Volumen de cada pista', () => {
  it('al abrir la partitura, cada pista tiene junto a su casilla un volumen de 0 a 100, al 100 %', async () => {
    await startInGame();

    const controls = [...foldingPanel('Pistas').querySelectorAll('input')].map(accessibleName);
    expect(controls).toEqual(TRACKS.flatMap((track) => [`Activar ${track}`, `Volumen de ${track}`]));
    for (const track of TRACKS) {
      const { min, max, step, value } = slider(`Volumen de ${track}`);
      expect({ min, max, step: step || '1', value }).toEqual({ min: '0', max: '100', step: '1', value: '100' });
    }
  });

  it('Bajar una pista: manda el volumen de esa pista y no mueve los demás', async () => {
    const app = await startInGame();

    expect(commandsDuring(app, () => chooseVolume(BASS, 50))).toEqual([
      { type: 'setTrackVolume', track: BASS_INDEX, volume: 50 },
    ]);

    expect(TRACKS.map((track) => slider(`Volumen de ${track}`).value)).toEqual(['100', '50', '100', '100', '100']);
  });

  it('Desactivar y volver a activar: la casilla manda su orden y el volumen sigue en el 30 %', async () => {
    const app = await startInGame();
    chooseVolume(BASS, 30);

    for (const on of [false, true]) {
      expect(commandsDuring(app, () => trackSwitch('Bajo').click())).toEqual([
        { type: 'setTrackEnabled', track: BASS_INDEX, on },
      ]);
      expect(slider(BASS).value).toBe('30');
    }
  });

  it('Mover el control con la pista desactivada: manda el volumen y la pista sigue desactivada', async () => {
    const app = await startInGame();
    trackSwitch('Bajo').click();

    expect(commandsDuring(app, () => chooseVolume(BASS, 60))).toEqual([
      { type: 'setTrackVolume', track: BASS_INDEX, volume: 60 },
    ]);

    expect(trackSwitch('Bajo').checked).toBe(false);
    expect(slider(BASS).value).toBe('60');
  });

  it('se conserva al cambiar de pantalla o de pista elegida, y al llegar un estado', async () => {
    const app = await startInGame();
    chooseVolume(BASS, 30);

    goToPreparation();
    play();
    expect(slider(BASS).value).toBe('30');

    select('Bajo');
    app.sendState();
    expect(slider(BASS).value).toBe('30');
  });

  it('Otra partitura: todas sus pistas están activadas y al 100 %', async () => {
    await startInGame();
    chooseVolume(BASS, 30);
    trackSwitch('Batería').click();

    await openRepeats();
    select('Guitarra');
    expect(slider('Volumen de Guitarra').value).toBe('100');
    expect(findVisible('input[type="range"]', BASS)).toEqual([]);

    await openQuintet();
    select('Guitarra solista');
    for (const track of TRACKS) {
      expect(slider(`Volumen de ${track}`).value).toBe('100');
      expect(trackSwitch(track).checked).toBe(true);
    }
  });
});
