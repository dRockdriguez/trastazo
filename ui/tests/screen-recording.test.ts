import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SoundState } from '../src/sound-bridge';
import { createVideoBridge, type VideoCommand } from '../src/video-bridge';
import type { VideoEncoding } from '../src/video-encoder';
import { installFakeDialogs, isReachable, pressEscape, pressKey } from './fake-dialog';
import { createFakeEncoding, createFakeVideoApp, flush, soundEvent, soundOf } from './fake-video';
import {
  button,
  chooseSpeed,
  click,
  createFakeDesktopApp,
  createFakeHighway,
  disableCountIn,
  drag,
  elapse,
  elapseMinimized,
  findButton,
  findVisible,
  frame,
  game,
  goToPreparation,
  highways,
  isVisible,
  key,
  openQuintet,
  play,
  pressSpace,
  preparation,
  root,
  select,
  setLead,
  songClock,
  startApp,
  startAppInBrowser,
  statusMessage,
  textOf,
  visible,
  visibleBar,
} from './screen-helpers';

const { No3DError } = vi.hoisted(() => ({ No3DError: class No3DError extends Error {} }));
// El módulo real carga Three.js. La pantalla usa la autopista del entorno.
vi.mock('../src/highway', () => ({
  No3DError,
  createHighway: () => {
    throw new Error('La pantalla tiene que usar la autopista del entorno');
  },
}));

beforeEach(() => {
  installFakeDialogs();
  // jsdom no carga ni reproduce vídeos.
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
});
afterEach(() => void vi.restoreAllMocks());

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
  tracksPanelOpen: true,
  noteSpacing: 150,
  notices: [],
};

const FRONT = 'Cámara integrada';
const DESK = 'Cámara de mesa';
const PHONE = 'Cámara del móvil';

const DENIED_ON_MAC =
  'macOS no deja que la app use tu cámara. Dale permiso en Ajustes del Sistema, en Privacidad y seguridad, Cámara.';
const DENIED_ON_WINDOWS =
  'Windows no deja que la app use tu cámara. Dale permiso en Configuración, en Privacidad y seguridad (en Windows 10, Privacidad), Cámara, también para las aplicaciones de escritorio.';
const NO_CAMERA = 'No hay ninguna cámara conectada. Enchufa una y vuelve a pulsar «Grabar vídeo».';
const CAMERA_BUSY =
  'No se ha podido usar la cámara. Si la tiene abierta otro programa, ciérralo y vuelve a pulsar «Grabar vídeo».';
const CAMERA_BUSY_ON_WINDOWS =
  'No se ha podido usar la cámara. Si la tiene abierta otro programa, ciérralo y vuelve a pulsar «Grabar vídeo». Si no, dale permiso en Configuración, en Privacidad y seguridad (en Windows 10, Privacidad), Cámara, también para las aplicaciones de escritorio.';
const ENCODER_FAILED = 'No se ha podido preparar la grabación. Vuelve a pulsar «Grabar vídeo» para intentarlo otra vez.';
const OLD_MAC = 'Para grabar vídeo hace falta macOS 13.3 o posterior.';
const OLD_WINDOWS = 'Para grabar vídeo, actualiza Microsoft Edge WebView2 y vuelve a abrir Trastazo.';
const RECORDING_FAILED = 'No se ha podido grabar el vídeo. Vuelve a intentarlo.';
// De estos avisos, la spec solo dice de qué tratan.
const CAMERA_GONE = /desconectado.*cámara|cámara.*desconectado/i;
const DISK_FULL = /disco/i;
const NO_HIGHWAY = 'Para grabar vídeo hace falta la autopista, y aquí no se puede mostrar.';

/** Una espera que termina cuando lo dice el test. */
function createGate() {
  let open = () => {};
  const passed = new Promise<void>((resolve) => (open = resolve));
  return { passed, open };
}

interface FakeTrack extends EventTarget {
  camera: string;
  live: boolean;
}

/** Las cámaras del ordenador, con su nombre también como identificador. Contestan enseguida, salvo tras `hold`. */
function createFakeCameras(names: string[]) {
  const requests: MediaStreamConstraints[] = [];
  const tracks: FakeTrack[] = [];
  let error: string | null = null;
  let held: ReturnType<typeof createGate>[] | null = null;
  let listing: ReturnType<typeof createGate> | null = null;
  let connected = names;

  const mediaDevices = {
    async getUserMedia(constraints: MediaStreamConstraints) {
      requests.push(constraints);
      if (held) {
        const gate = createGate();
        held.push(gate);
        await gate.passed;
      }
      if (error) throw new DOMException('', error);
      const { exact, ideal } = (constraints.video as { deviceId: { exact?: string; ideal?: string } }).deviceId;
      const camera = exact ?? (ideal !== undefined && connected.includes(ideal) ? ideal : connected[0]!);
      const track: FakeTrack = Object.assign(new EventTarget(), {
        camera,
        live: true,
        kind: 'video',
        getSettings: () => ({ deviceId: camera }),
        stop: () => void (track.live = false),
      });
      tracks.push(track);
      return { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream;
    },
    async enumerateDevices() {
      await listing?.passed;
      return connected.map((name) => ({ kind: 'videoinput', deviceId: name, label: name }));
    },
  } as unknown as MediaDevices;

  return {
    mediaDevices,
    requests,
    /** Las que están encendidas. */
    live: () => tracks.filter(({ live }) => live).map(({ camera }) => camera),
    /** Con `null` vuelven a funcionar. */
    failWith: (name: string | null) => void (error = name),
    /** Desde ahora, ninguna petición se contesta hasta llamar a `answer`. */
    hold: () => void (held = []),
    /** Contesta a una de las peticiones que esperan, por orden de llegada. */
    answer: (index: number) => held![index]!.open(),
    /** Desde ahora, la lista de cámaras no llega hasta abrir la puerta que devuelve. */
    holdList: () => (listing = createGate()),
    /** Desenchufa una cámara encendida. */
    unplug(name: string) {
      connected = connected.filter((other) => other !== name);
      const track = tracks.find(({ camera, live }) => live && camera === name)!;
      track.live = false;
      track.dispatchEvent(new Event('ended'));
    },
  };
}

interface Options {
  system?: SoundState['system'];
  cameras?: string[];
  canRecord?: boolean;
  createHighway?: typeof createFakeHighway;
  /** Con `false`, las respuestas de la app sobre el vídeo las da el test. */
  replies?: boolean;
  /** En lugar del codificador falso. */
  encoding?: VideoEncoding;
}

/** Abre la app de escritorio con la guitarra solista elegida, ya en el juego. */
async function startInGame({
  system = 'mac',
  cameras: names = [FRONT, DESK],
  canRecord = true,
  createHighway = createFakeHighway,
  replies = true,
  encoding: ownEncoding,
}: Options = {}) {
  const app = createFakeDesktopApp({ ...STATE, system });
  const cameras = createFakeCameras(names);
  const videoApp = createFakeVideoApp({ replies });
  const { encoding, recordings } = createFakeEncoding();
  const prepare = vi.fn(async () => ownEncoding ?? encoding);
  startApp(createHighway, app.bridge, {
    bridge: videoApp.bridge,
    mediaDevices: cameras.mediaDevices,
    canRecord: () => canRecord,
    prepare,
  });
  app.sendState();
  await openQuintet();
  select('Guitarra solista');
  return { app, cameras, videoApp, videoCommands: videoApp.commands, prepare, recordings };
}

/** Deja que termine todo lo que ya tiene respuesta. No pasa el tiempo. */
async function settle(): Promise<void> {
  await flush();
  frame();
}

const RECORD = 'Grabar vídeo';
const PREPARING = 'Preparando…';

const OFF = { text: RECORD, on: false, disabled: false };
const ON = { text: RECORD, on: true, disabled: false };
const BUSY = { text: PREPARING, on: false, disabled: true };
const UNAVAILABLE = { text: RECORD, on: false, disabled: true };

const findRecordButtons = () =>
  [...root.querySelectorAll('button')].filter((found) => isVisible(found) && [RECORD, PREPARING].includes(textOf(found)));

function recordButton() {
  const found = findRecordButtons();
  if (found.length !== 1) throw new Error(`Se esperaba un botón para grabar y hay ${found.length}`);
  const { disabled } = found[0]!;
  return { text: textOf(found[0]!), on: found[0]!.getAttribute('aria-pressed') === 'true', disabled };
}

async function pressRecord(): Promise<void> {
  click(RECORD);
  await settle();
}

const findCameraFrames = () => findVisible('[role="group"]', 'Tu cámara. Muévela con las flechas');
/** La cámara que se ve en el recuadro, o null si no hay recuadro. */
function shownCamera(): string | null {
  const [found] = findCameraFrames();
  if (!found) return null;
  const stream = found.querySelector('video')!.srcObject as MediaStream;
  return (stream.getVideoTracks()[0] as unknown as FakeTrack).camera;
}

const findCameraLists = () => findVisible<HTMLSelectElement>('select', 'Cámara');
const cameraList = () => visible<HTMLSelectElement>('select', 'Cámara');
const cameraChoices = () => [...cameraList().options].map(textOf);
const chosenCamera = () => textOf(cameraList().selectedOptions[0]!);

function chooseCamera(name: string): void {
  const list = cameraList();
  const index = cameraChoices().indexOf(name);
  if (index === -1 || list.disabled) throw new Error(`No se puede elegir la cámara "${name}"`);
  list.selectedIndex = index;
  list.dispatchEvent(new Event('input', { bubbles: true }));
  list.dispatchEvent(new Event('change', { bubbles: true }));
}

/** Ni recuadro ni lista de cámaras a la vista, ninguna encendida y el botón apagado. */
function expectAllOff(cameras: ReturnType<typeof createFakeCameras>): void {
  expect(recordButton()).toEqual(OFF);
  expect(findCameraFrames()).toEqual([]);
  expect(findCameraLists()).toEqual([]);
  expect(cameras.live()).toEqual([]);
}

function expectSongPlays(): void {
  disableCountIn();
  click('Reproducir');
  elapse(3);
  expect(findButton('Pausar')).toBeDefined();
  expect(visibleBar()).toBe('Compás 2 de 8');
}

/** Los textos de cada elemento a la vista. */
const visibleTexts = () => [...game().querySelectorAll('*')].filter(isVisible).map(textOf);

const ARM: VideoCommand = { type: 'arm', on: true };
const DISARM: VideoCommand = { type: 'arm', on: false };

describe('Botón para grabar', () => {
  it('Botón apagado: al reproducir 10 segundos y pausar, no se pide la cámara ni se manda nada a la app', async () => {
    const { cameras, videoCommands, prepare } = await startInGame();
    expect(game().contains(findRecordButtons()[0]!)).toBe(true);
    expectAllOff(cameras);

    click('Reproducir');
    elapse(10);
    click('Pausar');
    await settle();

    expectAllOff(cameras);
    expect(cameras.requests).toEqual([]);
    expect(prepare).not.toHaveBeenCalled();
    expect(videoCommands).toEqual([]);
  });

  it('al encenderlo avisa a la app enseguida y dice «Preparando…» hasta que están la cámara y el codificador', async () => {
    const { cameras, videoCommands, prepare } = await startInGame();
    const encoder = createGate();
    prepare.mockImplementation(async () => {
      await encoder.passed;
      return {} as VideoEncoding;
    });
    cameras.hold();

    click(RECORD);
    expect(videoCommands).toEqual([ARM]);
    expect(recordButton()).toEqual(BUSY);

    await settle();
    cameras.answer(0);
    await settle();
    expect(recordButton()).toEqual(BUSY);

    encoder.open();
    await settle();
    expect(recordButton()).toEqual(ON);
    expect(shownCamera()).toBe(FRONT);
    expect(videoCommands).toEqual([ARM]);
  });

  it('con el codificador listo antes que la cámara, sigue en «Preparando…» hasta que esta llega', async () => {
    const { cameras } = await startInGame();
    cameras.hold();

    await pressRecord();
    expect(recordButton()).toEqual(BUSY);

    cameras.answer(0);
    await settle();
    expect(recordButton()).toEqual(ON);
  });

  it('Apagarlo: la cámara se apaga, el recuadro desaparece y se avisa a la app', async () => {
    const { cameras, videoCommands } = await startInGame();
    await pressRecord();
    expect(cameras.live()).toEqual([FRONT]);

    await pressRecord();

    expectAllOff(cameras);
    expect(videoCommands).toEqual([ARM, DISARM]);
  });

  it('se puede volver a encender después de apagarlo', async () => {
    const { cameras, videoCommands } = await startInGame();
    await pressRecord();
    await pressRecord();
    await pressRecord();

    expect(recordButton()).toEqual(ON);
    expect(shownCamera()).toBe(FRONT);
    expect(cameras.live()).toEqual([FRONT]);
    expect(videoCommands).toEqual([ARM, DISARM, ARM]);
  });

  it('Volver a la preparación: la cámara se apaga y, al entrar otra vez, el botón está apagado', async () => {
    const { cameras, videoCommands } = await startInGame();
    await pressRecord();

    goToPreparation();
    expect(cameras.live()).toEqual([]);
    expect(videoCommands).toEqual([ARM, DISARM]);

    play();
    await settle();
    expectAllOff(cameras);
    expect(videoCommands).toEqual([ARM, DISARM]);
  });

  it('Volver a la preparación mientras prepara: se apaga, y la cámara que llega tarde no se queda encendida', async () => {
    const { cameras, videoCommands } = await startInGame();
    cameras.hold();
    await pressRecord();

    goToPreparation();
    expect(videoCommands).toEqual([ARM, DISARM]);
    play();
    expect(recordButton()).toEqual(OFF);
    cameras.answer(0);
    await settle();

    expectAllOff(cameras);
    expect(videoCommands).toEqual([ARM, DISARM]);
  });

  it('Volver a la preparación mientras se prepara el codificador: si termina o falla después, sigue apagado', async () => {
    for (const fails of [false, true]) {
      const { cameras, videoCommands, prepare } = await startInGame();
      const encoder = createGate();
      prepare.mockImplementation(async () => {
        await encoder.passed;
        if (fails) throw new Error('El sistema no puede codificar vídeo en H.264');
        return {} as VideoEncoding;
      });
      await pressRecord();

      goToPreparation();
      play();
      encoder.open();
      await settle();

      expectAllOff(cameras);
      expect(statusMessage()).toBe('');
      expect(videoCommands).toEqual([ARM, DISARM]);
    }
  });

  it('En el navegador: en el juego no existe el botón', async () => {
    startAppInBrowser();
    expect(textOf(root)).not.toContain(RECORD);

    startApp();
    await openQuintet();
    select('Guitarra solista');

    expect(textOf(root)).not.toContain(RECORD);
  });
});

describe('Elegir la cámara', () => {
  it('Dos cámaras: al elegir la segunda, el recuadro la muestra y la primera queda apagada', async () => {
    const { cameras, videoCommands } = await startInGame();
    await pressRecord();
    expect(cameraChoices()).toEqual([FRONT, DESK]);
    expect(chosenCamera()).toBe(FRONT);

    chooseCamera(DESK);
    await settle();

    expect(shownCamera()).toBe(DESK);
    expect(chosenCamera()).toBe(DESK);
    expect(cameras.live()).toEqual([DESK]);
    expect(recordButton()).toEqual(ON);
    expect(videoCommands.at(-1)).toEqual(ARM);
  });

  it('Sin micrófono: ni al encenderlo ni al cambiar de cámara se pide el micrófono', async () => {
    const { cameras } = await startInGame();
    await pressRecord();
    chooseCamera(DESK);
    await settle();

    expect(cameras.requests).toHaveLength(2);
    for (const { audio } of cameras.requests) expect(audio ?? false).toBe(false);
  });

  it('mientras cambia de cámara, el botón dice «Preparando…» y no se puede pulsar', async () => {
    const { cameras } = await startInGame();
    await pressRecord();
    cameras.hold();

    chooseCamera(DESK);
    await settle();
    expect(recordButton()).toEqual(BUSY);

    cameras.answer(0);
    await settle();
    expect(recordButton()).toEqual(ON);
    expect(shownCamera()).toBe(DESK);
  });

  it('si se elige otra antes de que llegue la anterior, solo cuenta la última', async () => {
    const { cameras } = await startInGame({ cameras: [FRONT, DESK, PHONE] });
    await pressRecord();
    cameras.hold();
    chooseCamera(DESK);
    await settle();
    chooseCamera(PHONE);
    await settle();

    cameras.answer(0);
    await settle();
    expect(recordButton()).toEqual(BUSY);

    cameras.answer(1);
    await settle();
    expect(recordButton()).toEqual(ON);
    expect(shownCamera()).toBe(PHONE);
    expect(chosenCamera()).toBe(PHONE);
    expect(cameras.live()).toEqual([PHONE]);
  });

  it('si la cámara elegida no se puede usar, avisa y se apaga todo', async () => {
    const { cameras, videoCommands } = await startInGame();
    await pressRecord();
    cameras.failWith('NotReadableError');

    chooseCamera(DESK);
    await settle();

    expectAllOff(cameras);
    expect(statusMessage()).toBe(CAMERA_BUSY);
    expect(videoCommands.at(-1)).toEqual(DISARM);
  });

  it('Volver a la preparación mientras cambia de cámara: se apaga todo', async () => {
    const { cameras, videoCommands } = await startInGame();
    await pressRecord();
    cameras.hold();
    chooseCamera(DESK);
    await settle();

    goToPreparation();
    play();
    cameras.answer(0);
    await settle();

    expectAllOff(cameras);
    expect(videoCommands.at(-1)).toEqual(DISARM);
  });
});

describe('Recuadro de la cámara', () => {
  it('Moverlo: al arrastrarlo sobre la autopista, se queda donde se suelta', async () => {
    await startInGame();
    await pressRecord();
    const cameraFrame = findCameraFrames()[0]!;
    expect(cameraFrame.style.getPropertyValue('--x')).toBe('1');
    // jsdom no calcula medidas ni captura el puntero. Los dos elementos ocupan lo mismo en la app.
    const { container } = highways.at(-1)!;
    for (const area of [container, container.parentElement!]) {
      area.getBoundingClientRect = () => new DOMRect(1000, 500, 1000, 600);
    }
    cameraFrame.getBoundingClientRect = () => new DOMRect(1740, 945, 240, 135);
    cameraFrame.setPointerCapture = () => {};

    for (const [kind, clientX, clientY] of [
      ['pointerdown', 1800, 1000],
      ['pointermove', 1440, 787.5],
      ['pointerup', 1440, 787.5],
    ] as const) {
      const event = new MouseEvent(kind, { bubbles: true, clientX, clientY });
      Object.defineProperty(event, 'pointerId', { value: 1 });
      cameraFrame.dispatchEvent(event);
    }

    expect(Number(cameraFrame.style.getPropertyValue('--x'))).toBeCloseTo(0.5, 6);
    expect(Number(cameraFrame.style.getPropertyValue('--y'))).toBeCloseTo(0.5, 6);
  });
});

describe('Cuando no se puede encender', () => {
  it.each([
    ['Denegado en Mac', 'mac', 'NotAllowedError', DENIED_ON_MAC],
    ['Denegado en Windows', 'windows', 'NotAllowedError', DENIED_ON_WINDOWS],
    ['Sin cámara', 'mac', 'NotFoundError', NO_CAMERA],
    ['Cámara ocupada por otro programa, en Mac', 'mac', 'NotReadableError', CAMERA_BUSY],
    ['Cámara ocupada o sin permiso, en Windows', 'windows', 'NotReadableError', CAMERA_BUSY_ON_WINDOWS],
  ] as const)('%s: dice qué pasa, queda apagado y se puede reproducir', async (_, system, error, text) => {
    const { cameras, videoCommands } = await startInGame({ system });
    cameras.failWith(error);

    await pressRecord();

    expect(statusMessage()).toBe(text);
    expectAllOff(cameras);
    expect(videoCommands).toEqual([ARM, DISARM]);
    expectSongPlays();
  });

  it('el aviso se quita al volver a intentarlo', async () => {
    const { cameras } = await startInGame();
    cameras.failWith('NotFoundError');
    await pressRecord();
    expect(statusMessage()).toBe(NO_CAMERA);
    cameras.failWith(null);

    await pressRecord();

    expect(statusMessage()).toBe('');
    expect(recordButton()).toEqual(ON);
  });

  it('si falla al preparar el codificador, avisa, apaga la cámara y se puede volver a intentar', async () => {
    const { cameras, videoCommands, prepare } = await startInGame();
    prepare.mockRejectedValueOnce(new Error('El sistema no puede codificar vídeo en H.264'));

    await pressRecord();
    expect(statusMessage()).toBe(ENCODER_FAILED);
    expectAllOff(cameras);
    expect(videoCommands).toEqual([ARM, DISARM]);

    await pressRecord();
    expect(statusMessage()).toBe('');
    expect(recordButton()).toEqual(ON);
    expectSongPlays();
  });
});

describe('Sistema que no puede grabar', () => {
  it.each([
    ['macOS antiguo', 'mac', OLD_MAC],
    ['Windows con WebView2 antiguo', 'windows', OLD_WINDOWS],
  ] as const)('%s: el botón está desactivado, se lee por qué y se puede reproducir', async (_, system, text) => {
    const { cameras, videoCommands } = await startInGame({ system, canRecord: false });

    expect(recordButton()).toEqual(UNAVAILABLE);
    expect(visibleTexts()).toContain(text);
    expectSongPlays();
    expect(cameras.requests).toEqual([]);
    expect(videoCommands).toEqual([]);
  });

  it('Sin autopista en 3D: el botón está desactivado y se lee por qué', async () => {
    const { cameras, videoCommands } = await startInGame({
      createHighway: () => {
        throw new No3DError();
      },
    });

    expect(recordButton()).toEqual(UNAVAILABLE);
    expect(visibleTexts()).toContain(NO_HIGHWAY);
    expectSongPlays();
    expect(cameras.requests).toEqual([]);
    expect(videoCommands).toEqual([]);
  });
});

/** Las muestras por segundo que dan y leen los tests. */
const SAMPLE_RATE = 1000;
/** Cada cuánto manda sonido la app, en segundos. */
const SOUND_PERIOD = 0.05;
const QUINTET_SECONDS = 50 / 3;

/** Abre el juego con el botón ya encendido. */
async function startReadyToRecord(options: Options = {}) {
  const context = await startInGame(options);
  await pressRecord();
  const { videoApp } = context;

  /** Como la app: solo manda sonido desde `start` y mientras el botón siga encendido para ella. */
  const isSending = () => videoApp.sent('start').length > 0 && videoApp.sent('arm').at(-1)!.on;

  /** Pasa el tiempo poco a poco, con un fotograma y un trozo de sonido cada vez. */
  function run(seconds: number, pass: (seconds: number) => void = elapse): void {
    for (let index = 0; index < Math.round(seconds / SOUND_PERIOD); index++) {
      const heardFrom = songClock();
      pass(SOUND_PERIOD);
      const samples = Array.from({ length: SOUND_PERIOD * SAMPLE_RATE * 2 }, () => 0.5);
      if (isSending()) videoApp.emit(soundEvent(heardFrom, samples));
    }
  }

  return { ...context, run };
}

/** Lo que dura cada vídeo cerrado, en segundos. */
const durations = (recordings: Awaited<ReturnType<typeof startInGame>>['recordings']) =>
  recordings.flatMap(({ ends }) => ends);

/** El tiempo grabado que se lee en el juego, o null si no hay aviso. */
const recordedTime = () =>
  [...game().querySelectorAll('*')]
    .filter(isVisible)
    // Solo el texto propio, porque el de dentro puede estar oculto.
    .map((element) => [...element.childNodes].map((node) => (node instanceof Text ? node.data : '')).join(''))
    .map((text) => /(?<![\d:])\d+:\d\d(?![\d:])/.exec(text)?.[0])
    .find((found) => found !== undefined) ?? null;

describe('Al cargar la página', () => {
  it('le dice a la app que borre lo que hubiera, una sola vez', async () => {
    const sent: unknown[] = [];
    const backend = {
      addEventListener: () => {},
      emitEvent: (event: string, data: unknown) => void sent.push([event, data]),
    };
    startApp(createFakeHighway, createFakeDesktopApp(STATE).bridge, {
      bridge: createVideoBridge({ __JUCE__: { backend } } as unknown as Window)!,
      mediaDevices: createFakeCameras([FRONT]).mediaDevices,
      canRecord: () => true,
      prepare: async () => createFakeEncoding().encoding,
    });

    expect(sent).toEqual([['videoCommand', { type: 'reset' }]]);
  });
});

describe('Cuándo empieza y termina', () => {
  it('Con cuenta atrás: al pausar en el segundo 3 de la canción, el vídeo dura 5 segundos', async () => {
    const { recordings, videoApp, run } = await startReadyToRecord();
    const pressedAt = songClock();
    click('Reproducir');
    expect(videoApp.sent('start')).toEqual([expect.objectContaining({ from: pressedAt })]);

    run(5);
    expect(visibleBar()).toBe('Compás 2 de 8');
    expect(durations(recordings)).toEqual([]);
    click('Pausar');
    run(0.1);
    await settle();

    expect(durations(recordings)).toEqual([expect.closeTo(5.02, 3)]);
    expect(recordings[0]!.images[0]!.seconds).toBeLessThanOrEqual(0.2);
    expect(videoApp.sent('finish')).toHaveLength(1);
    expect(videoApp.sent('discard')).toEqual([]);
  });

  it('con antelación en las órdenes, acaba 20 ms después de que la canción se pare', async () => {
    const { recordings, run } = await startReadyToRecord();
    setLead(0.1);
    click('Reproducir');
    run(3);
    click('Pausar');
    run(0.3);
    await settle();

    expect(durations(recordings)).toEqual([expect.closeTo(3.12, 3)]);
    expect(recordings[0]!.images.at(-1)!.seconds).toBeGreaterThan(3.04);
  });

  it('Repetir un trozo: tres vueltas de 4 segundos son un solo vídeo de 12', async () => {
    const { recordings, videoApp, run } = await startReadyToRecord();
    disableCountIn();
    drag(0.5, 3.5, QUINTET_SECONDS);
    click('Reproducir');
    run(12);
    click('Pausar');
    run(0.1);
    await settle();

    expect(durations(recordings)).toEqual([expect.closeTo(12.02, 3)]);
    expect(videoApp.sent('start')).toHaveLength(1);
    expect(videoApp.sent('finish')).toHaveLength(1);
  });

  it('saltar, volver al principio y cambiar la velocidad no la cortan', async () => {
    const { recordings, videoApp, run } = await startReadyToRecord();
    disableCountIn();
    click('Reproducir');
    run(1);
    drag(10, 10, QUINTET_SECONDS);
    run(1);
    click('Volver al principio');
    run(1);
    chooseSpeed(50);
    run(1);
    await settle();
    expect(durations(recordings)).toEqual([]);

    click('Pausar');
    run(0.1);
    await settle();

    expect(durations(recordings)).toEqual([expect.closeTo(4.02, 3)]);
    expect(videoApp.sent('start')).toHaveLength(1);
  });

  it('Final de la canción: termina en su último instante, sin pulsar nada, también a otra velocidad', async () => {
    const { recordings, videoApp, run } = await startReadyToRecord();
    disableCountIn();
    chooseSpeed(50);
    // El último compás dura 1,714 segundos: a la mitad de velocidad, 3,429.
    drag(16, 16, QUINTET_SECONDS);
    click('Reproducir');
    run(3.3);
    expect(durations(recordings)).toEqual([]);
    run(0.4);
    await settle();

    expect(durations(recordings)).toEqual([expect.closeTo(3.429, 2)]);
    expect(videoApp.sent('finish')).toHaveLength(1);
  });

  it('Final de la canción, minimizada: termina igual sin que se pinte ningún fotograma', async () => {
    const { recordings, videoApp, run } = await startReadyToRecord();
    disableCountIn();
    drag(16, 16, QUINTET_SECONDS);
    click('Reproducir');
    run(1);
    run(2, elapseMinimized);
    await flush();

    expect(durations(recordings)).toEqual([expect.closeTo(1.714, 2)]);
    const sound = soundOf(recordings[0]!);
    expect(sound.length / 2 / SAMPLE_RATE).toBeCloseTo(1.714, 2);
    expect(sound.every((sample) => sample === 0.5)).toBe(true);
    expect(videoApp.sent('finish')).toHaveLength(1);
  });

  it('Volver a la preparación mientras graba: termina con todo su sonido, y la cámara y el botón se apagan', async () => {
    const { cameras, recordings, videoApp, run } = await startReadyToRecord();
    setLead(0.1);
    click('Reproducir');
    run(3);
    goToPreparation();
    expect(cameras.live()).toEqual([]);
    run(0.8);
    await settle();

    expect(durations(recordings)).toEqual([expect.closeTo(3.12, 3)]);
    const sound = soundOf(recordings[0]!);
    expect(sound).toHaveLength(3.12 * SAMPLE_RATE * 2);
    expect(sound.at(-1)).toBe(0.5);
    expect(videoApp.sent('finish')).toHaveLength(1);
    expect(videoApp.sent('arm').at(-1)).toEqual(DISARM);
    play();
    expectAllOff(cameras);
  });

  it('Encenderlo con la canción en marcha: no graba hasta que se pausa y se vuelve a reproducir', async () => {
    const { recordings, videoApp } = await startInGame();
    click('Reproducir');
    elapse(3);
    await pressRecord();
    expect(recordButton()).toEqual(ON);
    elapse(1);
    click('Pausar');
    elapse(1);
    await settle();
    expect(recordings).toEqual([]);
    expect(videoApp.sent('start')).toEqual([]);

    click('Reproducir');
    expect(videoApp.sent('start')).toHaveLength(1);
  });

  it('Apagarlo: la siguiente reproducción no se graba', async () => {
    const { recordings, videoApp, run } = await startReadyToRecord();
    await pressRecord();
    click('Reproducir');
    run(3);
    click('Pausar');
    run(0.1);
    await settle();

    expect(recordings).toEqual([]);
    expect(videoApp.sent('start')).toEqual([]);
    expect(recordedTime()).toBeNull();
  });
});

describe('Mientras graba', () => {
  it('cada imagen es la autopista recién pintada, en el mismo fotograma', async () => {
    const { recordings, run } = await startReadyToRecord();
    click('Reproducir');
    run(1);
    const { canvas } = highways.at(-1)!;
    const { images, options } = recordings[0]!;
    expect(options.highway).toBe(canvas);

    for (let index = 0; index < 3; index++) {
      const before = images.length;
      elapse(SOUND_PERIOD);
      expect(images).toHaveLength(before + 1);
      expect(images.at(-1)!.highway).toBe(canvas);
      expect(images.at(-1)!.paint).toBe(Number(canvas.dataset.paint));
    }
  });

  // Pasa 65 segundos imagen a imagen, y en GitHub eso puede tardar más de los 5 segundos que hay por defecto.
  it('Tiempo grabado: a los 65 segundos el aviso dice 1:05, y al terminar desaparece', { timeout: 20_000 }, async () => {
    const { recordings, run } = await startReadyToRecord();
    drag(0.5, 3.5, QUINTET_SECONDS);
    expect(recordedTime()).toBeNull();
    click('Reproducir');
    run(5);
    expect(recordedTime()).toBe('0:05');
    // Más de lo que dura la canción, que al repetir un trozo no acaba.
    run(60);
    await settle();
    expect(durations(recordings)).toEqual([]);
    expect(recordedTime()).toBe('1:05');

    click('Pausar');
    run(0.1);
    await settle();
    expect(recordedTime()).toBeNull();
  });

  it('no se puede apagar el botón ni cambiar de cámara hasta que termina', async () => {
    const { cameras, run } = await startReadyToRecord();
    expect(cameraList().disabled).toBe(false);
    click('Reproducir');
    run(1);
    expect(recordButton()).toEqual({ ...ON, disabled: true });
    expect(cameraList().disabled).toBe(true);
    expect(cameras.live()).toEqual([FRONT]);

    click('Pausar');
    run(0.1);
    await settle();
    expect(recordButton()).toEqual(ON);
    expect(cameraList().disabled).toBe(false);
  });
});

/** Todo lo que ha mandado la página al motor, salvo las medidas de imágenes. */
const soundCommands = ({ app }: Awaited<ReturnType<typeof startInGame>>) => [...app.songCommands(), ...app.commands()];

describe('Al terminar: lo que queda por comprobar', () => {
  it('«Reproducir» mientras se cierra el vídeo anterior: la canción suena, y ese vídeo ni se pisa ni se pierde', async () => {
    const { recordings, videoApp, run } = await startReadyToRecord({ replies: false });
    disableCountIn();
    click('Reproducir');
    run(1);
    click('Pausar');
    run(0.1);
    await settle();
    const { id } = videoApp.sent('start')[0]!;
    expect(videoApp.sent('write')).toHaveLength(1);
    expect(videoApp.sent('finish')).toEqual([]);

    click('Reproducir');
    run(2);
    await settle();
    expect(findButton('Pausar')).toBeDefined();
    expect(visibleBar()).toBe('Compás 2 de 8');
    expect(videoApp.sent('start')).toHaveLength(1);

    videoApp.emit({ type: 'written', id, position: 0 });
    await settle();
    expect(videoApp.sent('finish')).toEqual([{ type: 'finish', id }]);
    expect(videoApp.sent('discard')).toEqual([]);
    expect(durations(recordings)).toEqual([expect.closeTo(1.02, 3)]);
  });

  it('Volver a la preparación mientras graba: la app sigue copiando el sonido hasta que llega el último', async () => {
    const { recordings, videoApp, run } = await startReadyToRecord();
    setLead(0.1);
    click('Reproducir');
    run(3);
    goToPreparation();
    // La canción se para en el segundo 3,1.
    run(0.1);
    await flush();
    expect(durations(recordings)).toEqual([]);
    expect(videoApp.sent('arm')).toEqual([ARM]);

    run(0.1);
    await flush();
    expect(durations(recordings)).toEqual([expect.closeTo(3.12, 3)]);
    expect(videoApp.sent('arm')).toEqual([ARM, DISARM]);
  });
});

describe('Si falla el codificador con la canción en marcha', () => {
  it.each(['al empezar', 'a mitad'])('%s: avisa, deja de grabar y la canción sigue', async (moment) => {
    const broken: VideoEncoding = {
      start: () => {
        throw new Error('El codificador no arranca');
      },
    };
    const context = await startReadyToRecord(moment === 'al empezar' ? { encoding: broken } : {});
    const { recordings, videoApp, run } = context;
    disableCountIn();
    click('Reproducir');
    const before = soundCommands(context);

    run(1);
    if (moment === 'a mitad') recordings[0]!.options.onError!(new Error('El codificador ha fallado'));
    run(2);
    await settle();

    expect(statusMessage()).toBe(RECORDING_FAILED);
    expect(recordedTime()).toBeNull();
    expect(videoApp.sent('discard')).toHaveLength(1);
    expect(videoApp.sent('finish')).toEqual([]);
    expect(findButton('Pausar')).toBeDefined();
    expect(visibleBar()).toBe('Compás 2 de 8');
    expect(soundCommands(context)).toEqual(before);
  });
});

describe('Cámara desconectada o disco lleno', () => {
  /** Graba 20 segundos repitiendo un trozo, porque la canción dura menos, con un trozo del archivo ya escrito. */
  async function recordTwentySeconds() {
    const context = await startReadyToRecord();
    disableCountIn();
    drag(0.5, 3.5, QUINTET_SECONDS);
    click('Reproducir');
    context.run(20);
    void context.recordings[0]!.deliver(0);
    await settle();
    expect(context.recordings[0]!.written).toEqual([0]);
    expect(recordedTime()).toBe('0:20');
    return { ...context, before: soundCommands(context) };
  }

  /** La canción sigue sola, no se graba nada más y, al pausarla, el vídeo sigue siendo el mismo. */
  async function expectSongContinues(context: Awaited<ReturnType<typeof recordTwentySeconds>>): Promise<void> {
    const { recordings, videoApp, run, before } = context;
    run(1);
    await settle();
    expectAllOff(context.cameras);
    expect(recordedTime()).toBeNull();
    expect(findButton('Pausar')).toBeDefined();
    expect(soundCommands(context)).toEqual(before);
    const [duration] = durations(recordings);
    expect(videoApp.sent('finish')).toHaveLength(1);
    expect(videoApp.sent('arm')).toEqual([ARM, DISARM]);

    click('Pausar');
    run(0.6);
    await settle();
    expect(durations(recordings)).toEqual([duration]);
    expect(videoApp.sent('start')).toHaveLength(1);
    expect(videoApp.sent('finish')).toHaveLength(1);
    expect(videoApp.sent('discard')).toEqual([]);
  }

  it('Se desconecta la cámara: avisa, se apaga, la canción sigue y el vídeo dura 20 segundos, con su sonido', async () => {
    const context = await recordTwentySeconds();

    context.cameras.unplug(FRONT);

    expect(statusMessage()).toMatch(CAMERA_GONE);
    await expectSongContinues(context);
    expect(statusMessage()).toMatch(CAMERA_GONE);
    const [duration] = durations(context.recordings);
    expect(Math.abs(duration! - 20)).toBeLessThanOrEqual(0.5);
    const sound = soundOf(context.recordings[0]!);
    expect(sound).toHaveLength(Math.round(duration! * SAMPLE_RATE) * 2);
    expect(sound.every((sample) => sample === 0.5)).toBe(true);
  });

  it.each([
    ['Se llena el disco', 'diskFull'],
    ['No se puede escribir', 'writeFailed'],
  ] as const)('%s: avisa, se apaga, la canción sigue y al vídeo le faltan 2 segundos como mucho', async (_, reason) => {
    const context = await recordTwentySeconds();

    // Con `writeFailed`, la app de verdad contesta después que el vídeo no vale: está en recorder.test.ts.
    context.videoApp.failWith({ at: 'write', reason });
    void context.recordings[0]!.deliver(1);
    await settle();

    if (reason === 'diskFull') expect(statusMessage()).toMatch(DISK_FULL);
    else expect(statusMessage()).not.toBe('');
    const shown = statusMessage();
    await expectSongContinues(context);
    expect(statusMessage()).toBe(shown);
    const [duration] = durations(context.recordings);
    expect(duration).toBeGreaterThanOrEqual(18);
    expect(duration).toBeLessThanOrEqual(20.5);
  });

  it('Sin sitio para empezar: avisa del disco, se apaga, la canción sigue y después se puede grabar', async () => {
    const context = await startReadyToRecord();
    const { cameras, recordings, videoApp, run } = context;
    disableCountIn();
    videoApp.failWith({ at: 'start', reason: 'diskFull' });
    click('Reproducir');
    const before = soundCommands(context);
    await settle();
    run(3);
    await settle();

    expect(statusMessage()).toMatch(DISK_FULL);
    expectAllOff(cameras);
    expect(recordedTime()).toBeNull();
    expect(videoApp.sent('finish')).toEqual([]);
    expect(findButton('Pausar')).toBeDefined();
    expect(visibleBar()).toBe('Compás 2 de 8');
    expect(soundCommands(context)).toEqual(before);

    click('Pausar');
    videoApp.failWith(null);
    await pressRecord();
    expect(statusMessage()).toBe('');
    click('Reproducir');
    run(1);
    // El aviso repetido de la anterior no cuenta.
    videoApp.emit({ type: 'failed', id: videoApp.sent('start')[0]!.id, reason: 'diskFull' });
    run(1);
    expect(statusMessage()).toBe('');
    expect(recordedTime()).toBe('0:02');
    click('Pausar');
    run(0.1);
    await settle();
    expect(durations(recordings).at(-1)).toBeCloseTo(2.02, 3);
    expect(videoApp.sent('finish')).toHaveLength(1);
  });

  it.each([
    ['antes', ['failed', 'ready']],
    ['después', ['ready', 'failed']],
  ])('Se llena el disco al cerrar el vídeo, y se sabe %s de que esté listo: avisa y se apaga', async (_, order) => {
    const { cameras, recordings, videoApp, run } = await startReadyToRecord({ replies: false });
    click('Reproducir');
    run(1);
    const { id } = videoApp.sent('start')[0]!;
    void recordings[0]!.deliver(50);
    videoApp.emit({ type: 'written', id, position: 50 });
    click('Pausar');
    run(0.1);
    await settle();
    // Al disco le ha faltado sitio para el último trozo o, si ya está listo, avisa tarde.
    if (order[0] === 'ready') videoApp.emit({ type: 'written', id, position: 0 });
    await settle();

    for (const type of order) {
      if (type === 'ready') videoApp.emit({ type, id, url: 'http://127.0.0.1:1/este' });
      else videoApp.emit({ type: 'failed', id, reason: 'diskFull' });
      await settle();
    }

    expect(statusMessage()).toMatch(DISK_FULL);
    expectAllOff(cameras);
    expect(videoApp.sent('discard')).toEqual([]);
  });

  it('Se desconecta sin grabar: solo avisa y se apaga, y se puede encender con otra cámara', async () => {
    const context = await startReadyToRecord();
    const { cameras, videoCommands } = context;
    const before = soundCommands(context);

    cameras.unplug(FRONT);
    await settle();

    expect(statusMessage()).toMatch(CAMERA_GONE);
    expectAllOff(cameras);
    expect(videoCommands).toEqual([ARM, DISARM]);
    expect(soundCommands(context)).toEqual(before);

    await pressRecord();
    expect(statusMessage()).toBe('');
    expect(recordButton()).toEqual(ON);
    expect(shownCamera()).toBe(DESK);
  });

  it('Se desconecta mientras se listan las cámaras: avisa y el botón no se queda en «Preparando…»', async () => {
    const { cameras, videoCommands } = await startInGame();
    const list = cameras.holdList();
    await pressRecord();
    expect(recordButton()).toEqual(BUSY);

    cameras.unplug(FRONT);
    list.open();
    await settle();

    expect(statusMessage()).toMatch(CAMERA_GONE);
    expectAllOff(cameras);
    expect(videoCommands).toEqual([ARM, DISARM]);
  });

  it('Se desconecta mientras se prepara el codificador: avisa y se queda apagado cuando este termina', async () => {
    const { cameras, videoCommands, prepare } = await startInGame();
    const encoder = createGate();
    prepare.mockImplementation(async () => {
      await encoder.passed;
      return {} as VideoEncoding;
    });
    await pressRecord();

    cameras.unplug(FRONT);
    encoder.open();
    await settle();

    expect(statusMessage()).toMatch(CAMERA_GONE);
    expectAllOff(cameras);
    expect(videoCommands).toEqual([ARM, DISARM]);
  });
});

type Context = Awaited<ReturnType<typeof startReadyToRecord>>;
type Reply = 'saved' | 'saveCancelled' | 'saveFailed' | 'discarded';

/** La vista del vídeo por decidir, o null si no está abierta. */
const videoView = () => findButton('Guardar')?.closest<HTMLElement>('dialog, [role="dialog"]') ?? null;
/** La dirección del vídeo que se ve, o null si la vista no está abierta. */
const shownVideo = () => videoView()?.querySelector('video')!.src ?? null;
const lastId = ({ videoApp }: Context) => videoApp.sent('start').at(-1)!.id;
const lastUrl = (context: Context) => `http://127.0.0.1:1/${lastId(context)}`;

/** Con el ratón o el teclado: solo si se puede llegar al botón, que se queda con el foco. */
function press(name: string): void {
  if (!isReachable(button(name))) throw new Error(`No se puede pulsar "${name}"`);
  button(name).focus();
  click(name);
}

async function reply(context: Context, type: Reply, id = lastId(context)): Promise<void> {
  context.videoApp.emit({ type, id });
  await settle();
}

/** Graba un segundo de cuenta atrás y pausa. */
async function recordVideo({ run }: Context): Promise<void> {
  press('Reproducir');
  run(1);
  press('Pausar');
  run(0.1);
  await settle();
}

async function startWithVideo(options: Options = {}): Promise<Context> {
  const context = await startReadyToRecord(options);
  await recordVideo(context);
  expect(shownVideo()).toBe(lastUrl(context));
  return context;
}

/** La vista se ha ido, no queda nada de ella en medio y se puede grabar otro vídeo. */
async function expectCanRecordAgain(context: Context): Promise<void> {
  const previous = lastId(context);
  expect(videoView()).toBeNull();
  expect(recordButton()).toEqual(ON);
  expect(isReachable(button(RECORD))).toBe(true);
  expect(context.cameras.live()).toEqual([FRONT]);
  await recordVideo(context);
  expect(lastId(context)).not.toBe(previous);
  expect(shownVideo()).toBe(lastUrl(context));
}

describe('Ver el vídeo al terminar', () => {
  it('Pausar: mientras se cierra lo dice y, cuando está listo, se abre con «Guardar» y «Descartar»', async () => {
    const context = await startReadyToRecord({ replies: false });
    const { videoApp } = context;
    await recordVideo(context);
    const id = lastId(context);
    const closing = statusMessage();
    expect(closing).not.toBe('');
    expect(closing.length).toBeLessThanOrEqual(40);
    expect(videoView()).toBeNull();

    videoApp.emit({ type: 'written', id, position: 0 });
    await settle();
    videoApp.emit({ type: 'ready', id, url: lastUrl(context) });
    await settle();

    expect(statusMessage()).toBe('');
    expect(shownVideo()).toBe(lastUrl(context));
    expect(isReachable(button('Guardar'))).toBe(true);
    expect(isReachable(button('Descartar'))).toBe(true);
  });

  it('si falla mientras se cierra, el aviso de que se cierra se cambia por el del fallo y no se abre nada', async () => {
    const context = await startReadyToRecord({ replies: false });
    await recordVideo(context);
    expect(statusMessage()).not.toBe('');

    context.recordings[0]!.options.onError!(new Error('El codificador ha fallado'));
    await settle();

    expect(statusMessage()).toBe(RECORDING_FAILED);
    expect(videoView()).toBeNull();
  });

  it.each([
    ['el codificador', RECORDING_FAILED],
    ['la escritura', /disco/i],
  ])('si falla %s ya en la preparación, el aviso se ve allí, y al volver a entrar y salir ya no está', async (what, text) => {
    const context = await startReadyToRecord({ replies: false });
    press('Reproducir');
    context.run(1);
    press('Volver a la preparación');
    context.run(0.1);
    await settle();

    if (what === 'el codificador') context.recordings[0]!.options.onError!(new Error('El codificador ha fallado'));
    else context.videoApp.emit({ type: 'failed', id: lastId(context), reason: 'diskFull' });
    await settle();

    expect(isVisible(preparation())).toBe(true);
    // Con el panel Sonido cerrado.
    expect(findVisible('section', 'Sonido')).toEqual([]);
    expect(statusMessage()).toMatch(text);
    play();
    expect(statusMessage()).toBe('');
    goToPreparation();
    expect(statusMessage()).toBe('');
  });

  it('un aviso que ya se ha leído en el juego no sale en la preparación', async () => {
    const { cameras } = await startInGame();
    cameras.failWith('NotFoundError');
    await pressRecord();
    expect(statusMessage()).toBe(NO_CAMERA);

    goToPreparation();

    expect(statusMessage()).toBe('');
  });

  it('Final de la canción: se abre sin pulsar nada', async () => {
    const context = await startReadyToRecord();
    disableCountIn();
    drag(16, 16, QUINTET_SECONDS);
    press('Reproducir');
    context.run(1.5);
    await settle();
    expect(videoView()).toBeNull();

    context.run(0.4);
    await settle();

    expect(shownVideo()).toBe(lastUrl(context));
  });

  it('Volver a la preparación mientras graba: se abre encima y, al descartarlo, se sigue en la preparación', async () => {
    const context = await startReadyToRecord();
    press('Reproducir');
    context.run(1);
    press('Volver a la preparación');
    context.run(0.1);
    await settle();

    expect(isVisible(preparation())).toBe(true);
    expect(shownVideo()).toBe(lastUrl(context));
    expect(isReachable(button('Tocar'))).toBe(false);

    press('Descartar');
    await reply(context, 'discarded');
    expect(videoView()).toBeNull();
    expect(isReachable(button('Tocar'))).toBe(true);
    expect(preparation().contains(document.activeElement)).toBe(true);
    play();
    expectAllOff(context.cameras);
  });

  it.each([
    ['Se desconecta la cámara', 'al pausar'],
    ['Se desconecta la cámara', 'al acabar la canción'],
    ['Se desconecta la cámara', 'al volver a la preparación'],
    ['Se llena el disco', 'al pausar'],
  ])('%s: la canción sigue y el vídeo se abre %s', async (failure, stop) => {
    const context = await startReadyToRecord();
    const { cameras, videoApp, recordings, run } = context;
    disableCountIn();
    press('Reproducir');
    run(2);
    void recordings[0]!.deliver(0);
    await settle();
    if (failure === 'Se llena el disco') {
      videoApp.failWith({ at: 'write', reason: 'diskFull' });
      void recordings[0]!.deliver(1);
    } else cameras.unplug(FRONT);
    await settle();
    run(1);
    await settle();
    expect(videoApp.sent('finish')).toHaveLength(1);
    expect(findButton('Pausar')).toBeDefined();
    expect(videoView()).toBeNull();

    if (stop === 'al pausar') press('Pausar');
    else if (stop === 'al acabar la canción') run(QUINTET_SECONDS);
    else press('Volver a la preparación');
    await settle();

    expect(shownVideo()).toBe(lastUrl(context));
    press('Descartar');
    await reply(context, 'discarded');
    expect(videoView()).toBeNull();
    if (stop !== 'al volver a la preparación') {
      expect(recordButton()).toEqual(OFF);
      expect(isReachable(button(RECORD))).toBe(true);
    }
  });

  it('con la vista abierta no se puede reproducir la canción, ni con el teclado, ni llegar a otro control', async () => {
    const context = await startWithVideo();
    const view = videoView()!;
    const before = soundCommands(context);
    expect(view.contains(document.activeElement)).toBe(true);

    const outside = [...root.querySelectorAll('button, input, select, summary, [tabindex]')].filter(
      (element) => !view.contains(element),
    );
    expect(outside).toContain(button('Reproducir'));
    expect(outside.filter(isReachable)).toEqual([]);
    for (const key of [' ', 'Enter', 'k', 'p', 'r', 'MediaPlayPause']) pressKey(key);
    await settle();

    expect(soundCommands(context)).toEqual(before);
    expect(findButton('Reproducir')).toBeDefined();
    expect(context.videoApp.sent('start')).toHaveLength(1);
  });

  it('Escape no cierra la vista ni descarta el vídeo', async () => {
    const context = await startWithVideo();

    for (let time = 0; time < 3; time++) pressEscape();
    await settle();

    expect(shownVideo()).toBe(lastUrl(context));
    expect(context.videoApp.sent('discard')).toEqual([]);
  });
});

describe('Guardar', () => {
  it('Elegir nombre y carpeta: se cierra al guardarse, el foco vuelve al juego y se puede grabar otra vez', async () => {
    const context = await startWithVideo();
    const { videoApp } = context;
    const shown = videoView()!.querySelector('video')!;

    press('Guardar');
    expect(videoApp.sent('save')).toEqual([{ type: 'save', id: lastId(context) }]);
    expect(isReachable(button('Guardar'))).toBe(false);
    expect(isReachable(button('Descartar'))).toBe(false);
    expect(shownVideo()).toBe(lastUrl(context));

    await reply(context, 'saved');
    expect(shown.hasAttribute('src')).toBe(false);
    expect(document.activeElement).toBe(button('Reproducir'));
    expect(videoApp.sent('discard')).toEqual([]);
    await expectCanRecordAgain(context);
  });

  it.each([
    ['Cancelar', 'saveCancelled'],
    ['No se puede guardar', 'saveFailed'],
  ] as const)('%s: el vídeo sigue abierto y se puede repetir', async (_, type) => {
    const context = await startWithVideo();
    press('Guardar');

    await reply(context, type);

    expect(shownVideo()).toBe(lastUrl(context));
    if (type === 'saveFailed') expect(statusMessage()).toMatch(/guardar/i);
    else expect(statusMessage()).toBe('');
    press('Guardar');
    expect(context.videoApp.sent('save')).toHaveLength(2);
    await reply(context, 'saved');
    expect(statusMessage()).toBe('');
    await expectCanRecordAgain(context);
  });
});

describe('Descartar', () => {
  it('Descartar un vídeo: se cierra, el foco vuelve al juego y se puede grabar otra vez', async () => {
    const context = await startWithVideo();
    const shown = videoView()!.querySelector('video')!;

    press('Descartar');
    expect(context.videoApp.sent('discard')).toEqual([{ type: 'discard', id: lastId(context) }]);
    await reply(context, 'discarded');

    expect(shown.hasAttribute('src')).toBe(false);
    expect(document.activeElement).toBe(button('Reproducir'));
    expect(context.videoApp.sent('save')).toEqual([]);
    await expectCanRecordAgain(context);
  });

  it('un aviso repetido del vídeo anterior no toca la grabación nueva ni su vídeo', async () => {
    const context = await startWithVideo();
    const previous = lastId(context);
    press('Descartar');
    await reply(context, 'discarded');
    press('Reproducir');
    context.run(1);

    for (const type of ['saved', 'discarded'] as const) await reply(context, type, previous);
    expect(recordedTime()).toBe('0:01');

    press('Pausar');
    context.run(0.1);
    await settle();
    for (const type of ['saveFailed', 'saved', 'discarded'] as const) await reply(context, type, previous);
    expect(shownVideo()).toBe(lastUrl(context));
    expect(statusMessage()).toBe('');
  });
});

describe('Cerrar la app con un vídeo sin guardar', () => {
  it.each(['saved', 'discarded'] as const)('llega `%s` sin haberlo pedido: la vista se cierra', async (type) => {
    const context = await startWithVideo();

    await reply(context, type);

    expect(context.videoApp.sent('save')).toEqual([]);
    expect(context.videoApp.sent('discard')).toEqual([]);
    await expectCanRecordAgain(context);
  });

  it.each(['saveCancelled', 'saveFailed'] as const)(
    'llega `%s` sin haberlo pedido: el vídeo sigue a la vista y se puede decidir',
    async (type) => {
      const context = await startWithVideo();

      await reply(context, type);

      expect(shownVideo()).toBe(lastUrl(context));
      if (type === 'saveFailed') expect(statusMessage()).toMatch(/guardar/i);
      else expect(statusMessage()).toBe('');
      press('Guardar');
      expect(context.videoApp.sent('save')).toHaveLength(1);
      await reply(context, 'saved');
      await expectCanRecordAgain(context);
    },
  );

  it.each(['saved', 'discarded'] as const)(
    'llega `%s` con la canción aún en marcha tras un fallo: al pausar ya no se abre',
    async (type) => {
      const context = await startReadyToRecord();
      const { cameras, videoApp, run } = context;
      press('Reproducir');
      run(1);
      cameras.unplug(FRONT);
      run(1);
      await settle();
      expect(videoApp.sent('finish')).toHaveLength(1);

      await reply(context, type);
      press('Pausar');
      await settle();
      expect(videoView()).toBeNull();

      await pressRecord();
      await recordVideo(context);
      expect(videoApp.sent('start')).toHaveLength(2);
      expect(shownVideo()).toBe(lastUrl(context));
    },
  );

  it.each([
    [['saveFailed'], true],
    [['saveFailed', 'saveCancelled'], false],
  ] as const)('llega %j antes de abrir la vista: al abrirla, el aviso sale (%s), y en el vídeo siguiente no', async (types, isShown) => {
    const context = await startReadyToRecord();
    press('Reproducir');
    context.run(1);
    context.cameras.unplug(FRONT);
    context.run(1);
    await settle();
    expect(videoView()).toBeNull();

    for (const type of types) await reply(context, type);
    press('Pausar');
    await settle();

    const notice = videoView()!.querySelector('[role="status"]')!;
    expect(isVisible(notice)).toBe(isShown);
    if (isShown) expect(textOf(notice)).toMatch(/no se ha podido guardar/i);

    press('Descartar');
    await reply(context, 'discarded');
    await pressRecord();
    await recordVideo(context);
    expect(shownVideo()).toBe(lastUrl(context));
    expect(statusMessage()).toBe('');
  });

  it('Descartar al cerrar mientras graba: deja de grabar, sin vídeo ni aviso de fallo', async () => {
    const context = await startReadyToRecord();
    press('Reproducir');
    context.run(1);

    await reply(context, 'discarded');

    expect(recordedTime()).toBeNull();
    expect(statusMessage()).toBe('');
    if (findButton('Pausar')) press('Pausar');
    context.run(0.6);
    await settle();
    expect(context.videoApp.sent('finish')).toEqual([]);
    await expectCanRecordAgain(context);
  });

  it('Guardar al cerrar: `finishRequested` termina la grabación, pausa la canción y abre el vídeo', async () => {
    const context = await startReadyToRecord();
    const { app, recordings, videoApp, run } = context;
    disableCountIn();
    press('Reproducir');
    run(3);

    videoApp.emit({ type: 'finishRequested' });
    frame();
    expect(findButton('Reproducir')).toBeDefined();
    expect(app.songCommands().at(-1)).toMatchObject({ type: 'setTransport', playing: false });
    run(0.1);
    await settle();

    expect(durations(recordings)).toEqual([expect.closeTo(3.02, 3)]);
    expect(videoApp.sent('finish')).toHaveLength(1);
    expect(shownVideo()).toBe(lastUrl(context));

    // Cancela la elección: la app sigue abierta, con el vídeo a la vista.
    await reply(context, 'saveCancelled');
    expect(shownVideo()).toBe(lastUrl(context));
    expect(isReachable(button('Guardar'))).toBe(true);
  });

  it('`finishRequested` sin grabar no hace nada, ni con la canción en marcha ni con el vídeo a la vista', async () => {
    const context = await startReadyToRecord();
    const { videoApp, run } = context;
    await pressRecord();
    press('Reproducir');
    run(1);
    const before = soundCommands(context);
    const sentBefore = videoApp.commands.length;
    videoApp.emit({ type: 'finishRequested' });
    await settle();
    expect(soundCommands(context)).toEqual(before);
    expect(findButton('Pausar')).toBeDefined();
    expect(videoApp.commands).toHaveLength(sentBefore);
    press('Pausar');

    await pressRecord();
    await recordVideo(context);
    videoApp.emit({ type: 'finishRequested' });
    await settle();
    expect(shownVideo()).toBe(lastUrl(context));
    expect(videoApp.sent('finish')).toHaveLength(1);
  });
});

describe('Con la barra espaciadora', () => {
  it('empieza y termina la grabación como el botón', async () => {
    const { recordings, videoApp, run } = await startReadyToRecord();
    pressSpace();
    expect(videoApp.sent('start')).toHaveLength(1);
    run(5);
    pressSpace();
    run(0.1);
    await settle();

    expect(durations(recordings)).toEqual([expect.closeTo(5.02, 3)]);
    expect(videoApp.sent('finish')).toHaveLength(1);
  });

  it('Vídeo sin decidir: con «Tu vídeo» abierta, Esc no la cierra ni cambia de pantalla', async () => {
    const { run } = await startReadyToRecord();
    pressSpace();
    run(5);
    pressSpace();
    run(0.1);
    await settle();
    expect(root.querySelector('dialog')!.open).toBe(true);

    for (let index = 0; index < 2; index++) {
      key('keydown', { key: 'Escape', code: 'Escape' });
      key('keyup', { key: 'Escape', code: 'Escape' });
    }

    expect(root.querySelector('dialog')!.open).toBe(true);
    expect(isVisible(game())).toBe(true);
    expect(isVisible(preparation())).toBe(false);
  });

  it('«Afinar» mientras se graba: «Tu vídeo» espera a que se cierre el afinador', async () => {
    const context = await startReadyToRecord();
    press('Reproducir');
    context.run(1);
    press('Afinar');
    context.run(0.1);
    await settle();
    expect(shownVideo()).toBeNull();

    click('Cerrar');
    context.run(0.1);
    await settle();
    expect(shownVideo()).toBe(lastUrl(context));
  });

  it('con «Tu vídeo» abierta, no pone en marcha la canción', async () => {
    const { run } = await startReadyToRecord();
    pressSpace();
    run(5);
    pressSpace();
    run(0.1);
    await settle();
    expect(root.querySelector('dialog')!.open).toBe(true);

    expect(key('keydown').defaultPrevented).toBe(false);
    expect(key('keyup').defaultPrevented).toBe(false);
    run(1);
    expect(findButton('Pausar')).toBeUndefined();
  });
});
