import { describe, expect, it, vi } from 'vitest';
import type { SoundState } from '../src/sound-bridge';
import type { VideoCommand } from '../src/video-bridge';
import type { VideoEncoding } from '../src/video-encoder';
import {
  click,
  createFakeDesktopApp,
  createFakeHighway,
  disableCountIn,
  elapse,
  findButton,
  findVisible,
  frame,
  game,
  goToPreparation,
  highways,
  isVisible,
  openQuintet,
  play,
  root,
  select,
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

const STATE: SoundState = {
  system: 'mac',
  input: { selected: null, connected: false, options: [] },
  output: { selected: null, connected: false, options: [] },
  plugins: [],
  plugin: { selected: null, status: 'none' },
  canListen: false,
  guitarOn: false,
  volume: 50,
  masterVolume: 100,
  metronomeVolume: 50,
  tracksPanelOpen: true,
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
const ENCODER_FAILED = 'No se ha podido preparar la grabación. Vuelve a pulsar «Grabar vídeo» para intentarlo otra vez.';
const OLD_MAC = 'Para grabar vídeo hace falta macOS 13.3 o posterior.';
const OLD_WINDOWS = 'Para grabar vídeo, actualiza Microsoft Edge WebView2 y vuelve a abrir Trastazo.';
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
      const camera = exact ?? ideal ?? names[0]!;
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
    enumerateDevices: async () => names.map((name) => ({ kind: 'videoinput', deviceId: name, label: name })),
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
  };
}

interface Options {
  system?: SoundState['system'];
  cameras?: string[];
  canRecord?: boolean;
  createHighway?: typeof createFakeHighway;
}

/** Abre la app de escritorio con la guitarra solista elegida, ya en el juego. */
async function startInGame({
  system = 'mac',
  cameras: names = [FRONT, DESK],
  canRecord = true,
  createHighway = createFakeHighway,
}: Options = {}) {
  const app = createFakeDesktopApp({ ...STATE, system });
  const cameras = createFakeCameras(names);
  const videoCommands: VideoCommand[] = [];
  const prepare = vi.fn(async () => ({}) as VideoEncoding);
  startApp(createHighway, app.bridge, {
    bridge: { onEvent: () => {}, send: (command) => void videoCommands.push(command) },
    mediaDevices: cameras.mediaDevices,
    canRecord: () => canRecord,
    prepare,
  });
  app.sendState();
  await openQuintet();
  select('Guitarra solista');
  return { cameras, videoCommands, prepare };
}

/** Deja que termine todo lo que ya tiene respuesta. No pasa el tiempo. */
async function settle(): Promise<void> {
  for (let turn = 0; turn < 50; turn++) await Promise.resolve();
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

const findCameraFrames = () => findVisible('[role="group"]', 'Tu cámara. Con las flechas cambia de esquina');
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
  it('Cambiar de esquina: al arrastrarlo sobre la autopista, queda en la esquina de arriba a la izquierda', async () => {
    await startInGame();
    await pressRecord();
    const cameraFrame = findCameraFrames()[0]!;
    expect(cameraFrame.dataset.corner).toBe('bottom-right');
    // jsdom no calcula medidas ni captura el puntero. Los dos elementos ocupan lo mismo en la app.
    const { container } = highways.at(-1)!;
    for (const area of [container, container.parentElement!]) {
      area.getBoundingClientRect = () => new DOMRect(1000, 500, 1000, 600);
    }
    cameraFrame.getBoundingClientRect = () => new DOMRect(1740, 945, 240, 135);
    cameraFrame.setPointerCapture = () => {};

    for (const [kind, clientX, clientY] of [
      ['pointerdown', 1800, 1000],
      ['pointermove', 1100, 600],
      ['pointerup', 1100, 600],
    ] as const) {
      const event = new MouseEvent(kind, { bubbles: true, clientX, clientY });
      Object.defineProperty(event, 'pointerId', { value: 1 });
      cameraFrame.dispatchEvent(event);
    }

    expect(cameraFrame.dataset.corner).toBe('top-left');
  });
});

describe('Cuando no se puede encender', () => {
  it.each([
    ['Denegado en Mac', 'mac', 'NotAllowedError', DENIED_ON_MAC],
    ['Denegado en Windows', 'windows', 'NotAllowedError', DENIED_ON_WINDOWS],
    ['Sin cámara', 'mac', 'NotFoundError', NO_CAMERA],
    ['Cámara ocupada por otro programa', 'windows', 'NotReadableError', CAMERA_BUSY],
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
