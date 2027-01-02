import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SoundState } from '../src/sound-bridge';
import { frequencyOf } from '../src/tuning';
import { installFakeDialogs, pressEscape } from './fake-dialog';
import { createFakeLibraryApp } from './fake-library';
import {
  click,
  createFakeDesktopApp,
  createFakeHighway,
  disableCountIn,
  elapse,
  findButton,
  game,
  goToPreparation,
  isVisible,
  open,
  openQuintet,
  play,
  playOption,
  preparation,
  root,
  seconds,
  select,
  startApp,
  textOf,
  type FakeDesktopApp,
} from './screen-helpers';

// El módulo real carga Three.js. La pantalla usa la autopista del entorno.
vi.mock('../src/highway', () => ({
  No3DError: class No3DError extends Error {},
  createHighway: () => {
    throw new Error('La pantalla tiene que usar la autopista del entorno');
  },
}));

const IN_USE: SoundState = {
  system: 'mac',
  inputKind: 'audio',
  input: { selected: { id: 'in', name: 'Interfaz' }, connected: true, options: [] },
  output: { selected: { id: 'out', name: 'Altavoces' }, connected: true, options: [] },
  drums: { selected: null, connected: false, options: [] },
  drumLearning: null,
  plugins: [],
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

beforeEach(() => installFakeDialogs());

function startInDesktopApp(changes: Partial<SoundState> = {}): FakeDesktopApp {
  const app = createFakeDesktopApp({ ...IN_USE, ...changes });
  startApp(undefined, app.bridge);
  app.sendState();
  return app;
}

const dialog = () => root.querySelector<HTMLDialogElement>('dialog.tuner')!;
const isOpen = () => dialog()?.open === true;
/** El último `setTunerOpen` que ha mandado la página. */
const sentOpen = (app: FakeDesktopApp) =>
  app
    .commands()
    .flatMap((command) => (command.type === 'setTunerOpen' ? [command.open] : []));
const closed = () => new Promise<void>(queueMicrotask);

describe('Abrir y cerrar el afinador', () => {
  it('Desde la preparación: al cerrarlo vuelve a la preparación, con la misma pista elegida', async () => {
    const app = startInDesktopApp();
    await openQuintet();
    playOption('Bajo').click();

    click('Afinar');
    expect(isOpen()).toBe(true);
    expect(sentOpen(app)).toEqual([true]);

    click('Cerrar');
    await closed();
    expect(isOpen()).toBe(false);
    expect(sentOpen(app)).toEqual([true, false]);
    expect(isVisible(preparation())).toBe(true);
    expect(playOption('Bajo').checked).toBe(true);
  });

  it('Desde el juego: la canción queda en pausa en el punto en el que estaba, y Esc lo cierra', async () => {
    const app = startInDesktopApp();
    await open('repeats.gp', 'Con repeticiones');
    select('Guitarra');
    disableCountIn();
    click('Reproducir');
    elapse(3);
    const before = seconds();

    click('Afinar');
    elapse(5);
    pressEscape();
    await closed();

    expect(isOpen()).toBe(false);
    expect(sentOpen(app)).toEqual([true, false]);
    expect(isVisible(game())).toBe(true);
    expect(findButton('Reproducir')).toBeDefined();
    expect(seconds()).toBeCloseTo(before, 3);
  });

  it('Biblioteca y navegador: no aparece «Afinar»', async () => {
    const app = createFakeDesktopApp(IN_USE);
    startApp(createFakeHighway, app.bridge, null, createFakeLibraryApp().environment);
    app.sendState();
    expect(findButton('Afinar')).toBeUndefined();

    startApp();
    await openQuintet();
    expect(findButton('Afinar')).toBeUndefined();
    playOption('Guitarra solista').click();
    play();
    expect(findButton('Afinar')).toBeUndefined();
    goToPreparation();
  });
});

/** Las cuerdas que pide el afinador, como se ven. */
const stringButtons = () => [...dialog().querySelectorAll<HTMLButtonElement>('.tuner-strings button')];
const strings = () => stringButtons().map(textOf);
const instruments = () =>
  [...dialog().querySelectorAll<HTMLInputElement>('input[type="radio"]')].filter(isVisible);
const instrument = (name: 'Guitarra' | 'Bajo') =>
  instruments().find((control) => control.getAttribute('aria-label') === name)!;
const stringButton = (name: string) => stringButtons().find((each) => textOf(each).startsWith(name))!;
const pinned = () => stringButtons().filter((each) => each.getAttribute('aria-pressed') === 'true').map(textOf);

const GUITAR = ['1.ª Mi', '2.ª Si', '3.ª Sol', '4.ª Re', '5.ª La', '6.ª Mi'];
const BASS = ['1.ª Sol', '2.ª Re', '3.ª La', '4.ª Mi'];

describe('Afinación que se pide', () => {
  it('Drop D: la sexta cuerda pide Re, y no se deja elegir instrumento', async () => {
    startInDesktopApp();
    await open('techniques.gp', 'Técnicas');
    playOption('Drop D con cejilla').click();

    click('Afinar');

    expect(strings()).toEqual(['1.ª Mi', '2.ª Si', '3.ª Sol', '4.ª Re', '5.ª La', '6.ª Re']);
    expect(instruments()).toEqual([]);
  });

  it('Bajo de 5 cuerdas: salen las cinco, también desde el juego', async () => {
    startInDesktopApp();
    await open('strings.gp', 'Todas las cuerdas');
    select('Bajo de 5');

    click('Afinar');

    expect(strings()).toEqual(['1.ª Sol', '2.ª Re', '3.ª La', '4.ª Mi', '5.ª Si']);
  });

  it('Sin pista o con batería: se puede elegir guitarra o bajo, y empieza por la guitarra', async () => {
    startInDesktopApp();
    click('Afinar');
    expect(strings()).toEqual(GUITAR);
    instrument('Bajo').click();
    expect(strings()).toEqual(BASS);
    instrument('Guitarra').click();
    expect(strings()).toEqual(GUITAR);
    instrument('Bajo').click();
    click('Cerrar');
    await closed();

    await openQuintet();
    playOption('Batería').click();
    click('Afinar');
    expect(strings()).toEqual(GUITAR);
    expect(instrument('Guitarra').checked).toBe(true);
  });
});

describe('Fijar una cuerda', () => {
  it('al pulsar una cuerda la fija, al pulsar otra cambia y al pulsarla otra vez la suelta', () => {
    startInDesktopApp();
    click('Afinar');
    expect(pinned()).toEqual([]);

    stringButton('6.ª').click();
    expect(pinned()).toEqual(['6.ª Mi']);
    stringButton('5.ª').click();
    expect(pinned()).toEqual(['5.ª La']);
    stringButton('5.ª').click();
    expect(pinned()).toEqual([]);
  });
});

const needle = () => [...dialog().querySelectorAll<HTMLElement>('[role="meter"]')].filter(isVisible)[0];
/** Dónde señala la aguja y lo que se lee debajo, o null si no hay medida. */
const shown = () => {
  const found = needle();
  if (!found) {
    expect(textOf(dialog().querySelector('.tuner-reading')!)).toBe('');
    return null;
  }
  return {
    needle: Number(found.getAttribute('aria-valuenow')),
    text: textOf(dialog().querySelector('.tuner-reading')!),
  };
};
/** La frecuencia a `cents` centésimas de una nota MIDI. */
const hz = (key: number, cents = 0) => frequencyOf(key) * 2 ** (cents / 1200);
const tunedStrings = () => strings().filter((text) => text.includes('Afinada'));
const marked = () => stringButtons().filter((each) => each.classList.contains('tuned')).map(textOf);

function openTuner(): FakeDesktopApp {
  const app = startInDesktopApp();
  click('Afinar');
  return app;
}

/** Una nota que acaba de empezar: después de un silencio no queda nada de la anterior. */
function play440(app: FakeDesktopApp, frequency: number): void {
  app.sendTunerReading(null);
  app.sendTunerReading(frequency);
}

describe('Aguja y diferencia', () => {
  it('sin medida no hay nota ni aguja; cambian al llegar la medida y desaparecen sin ella', () => {
    const app = openTuner();
    expect(shown()).toBeNull();

    app.sendTunerReading(hz(40, -12));
    expect(shown()).toEqual({ needle: -12, text: '6.ª Mi −12 centésimas Tensa' });

    app.sendTunerReading(null);
    expect(shown()).toBeNull();
  });

  it('A 5 centésimas: baja pide tensar y alta, aflojar', () => {
    const app = openTuner();
    play440(app, hz(45, -5));
    expect(shown()).toEqual({ needle: -5, text: '5.ª La −5 centésimas Tensa' });
    play440(app, hz(45, 5));
    expect(shown()).toEqual({ needle: 5, text: '5.ª La +5 centésimas Afloja' });
    expect(tunedStrings()).toEqual([]);
  });

  it('A 3 centésimas: sale afinada y queda señalada, también después de dejar de sonar', () => {
    const app = openTuner();
    app.sendTunerReading(hz(40, 3));
    expect(shown()).toEqual({ needle: 3, text: '6.ª Mi +3 centésimas Afinada' });
    app.sendTunerReading(null);
    play440(app, hz(45, -1));
    app.sendTunerReading(null);

    expect(shown()).toBeNull();
    expect(tunedStrings()).toEqual(['5.ª La ✓ Afinada', '6.ª Mi ✓ Afinada']);
    expect(marked()).toEqual(tunedStrings());
  });

  it('si una cuerda afinada vuelve a sonar desafinada, se le quita la marca', () => {
    const app = openTuner();
    play440(app, hz(40));
    play440(app, hz(40, -20));
    expect(tunedStrings()).toEqual([]);
    expect(marked()).toEqual([]);
  });

  it('las marcas se borran al cerrar el afinador, y sin él abierto las medidas no cuentan', async () => {
    const app = openTuner();
    play440(app, hz(40));
    click('Cerrar');
    await closed();
    app.sendTunerReading(hz(45));

    click('Afinar');
    expect(tunedStrings()).toEqual([]);
    expect(shown()).toBeNull();
  });

  it('pasada de 50 centésimas, la aguja se queda en el extremo y el número es el real', () => {
    const app = openTuner();
    stringButton('6.ª').click();
    play440(app, hz(40, 130));
    expect(shown()).toEqual({ needle: 50, text: '6.ª Mi +130 centésimas Afloja' });
    play440(app, hz(40, -130));
    expect(shown()).toEqual({ needle: -50, text: '6.ª Mi −130 centésimas Tensa' });
  });

  it('Más cerca de otra: con la sexta fijada, la diferencia es respecto a ella, también con la nota ya sonando', () => {
    const app = openTuner();
    app.sendTunerReading(hz(44));
    expect(shown()!.text).toBe('5.ª La −100 centésimas Tensa');
    stringButton('6.ª').click();
    expect(shown()!.text).toBe('6.ª Mi +400 centésimas Afloja');
  });

  it('muestra la mediana de las últimas medidas, para que la aguja no baile', () => {
    const app = openTuner();
    for (const cents of [-10, -12, 30]) app.sendTunerReading(hz(40, cents));
    expect(shown()!.needle).toBe(-10);
  });

  it('al cambiar de instrumento no quedan la medida ni las marcas del anterior', () => {
    const app = openTuner();
    play440(app, hz(40));
    instrument('Bajo').click();
    expect(shown()).toBeNull();
    expect(tunedStrings()).toEqual([]);
  });
});

const notices = () =>
  [...dialog().querySelectorAll('.sound-notices p')].filter(isVisible).map(textOf);

describe('Sin entrada o sin permiso', () => {
  it('Permiso denegado: dice que falta el permiso y dónde se activa en cada sistema', () => {
    const app = startInDesktopApp({ canListen: false, notices: [{ code: 'permissionDenied' }] });
    click('Afinar');
    expect(notices()).toEqual([expect.stringMatching(/macOS .*permiso.*Ajustes del Sistema.*Micrófono/)]);

    app.sendState({ system: 'windows' });
    expect(notices()).toEqual([expect.stringMatching(/Windows .*permiso.*Configuración.*Micrófono/)]);
  });

  it.each([
    [[{ code: 'chooseInput' }], 'Para oír tu instrumento, elige la entrada en Sonido.'],
    [[{ code: 'chooseDevices' }], 'Para oír la canción, elige la salida en Sonido. Para oír tu instrumento, elige también la entrada.'],
    [[{ code: 'chooseOutput' }], 'Para oír la canción y tu instrumento, elige la salida en Sonido.'],
    [[{ code: 'inputMissing', name: 'Interfaz' }], 'La entrada "Interfaz" no está conectada. Enchúfala o elige otra en Sonido.'],
    [[{ code: 'outputMissing', name: 'Altavoces' }], 'La salida "Altavoces" no está conectada. Enchúfala o elige otra en Sonido.'],
    [[{ code: 'deviceFailed', name: 'Interfaz' }], 'No se ha podido abrir "Interfaz". Vuelve a intentarlo o elige otra en Sonido.'],
  ] as const)('Entrada que falta: dice qué falta y cómo arreglarlo: %j', (soundNotices, text) => {
    startInDesktopApp({ canListen: false, notices: [...soundNotices, { code: 'pluginFailed', name: 'ToneGrid' }] });
    click('Afinar');
    expect(notices()).toEqual([text]);
  });

  it('sin poder escuchar no hay aguja, y al volver la entrada se quita el aviso', () => {
    const app = openTuner();
    play440(app, hz(40));

    app.sendState({ canListen: false, notices: [{ code: 'inputMissing', name: 'Interfaz' }] });
    expect(shown()).toBeNull();
    app.sendTunerReading(hz(40));
    expect(shown()).toBeNull();

    app.sendState({ canListen: true, notices: [{ code: 'feedbackRisk' }] });
    expect(notices()).toEqual([]);
    app.sendTunerReading(hz(40));
    expect(shown()).not.toBeNull();
  });
});
