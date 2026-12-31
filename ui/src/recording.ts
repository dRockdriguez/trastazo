import { createCamera, type CameraFailure, type CameraOption } from './camera';
import { createCameraFrame } from './camera-frame';
import { createButton, createElementWithText } from './elements';
import type { Environment, VideoEnvironment } from './playback-panel';
import { createRecordedVideo } from './recorded-video';
import { createRecorder, type Recorder, type WriteFailure } from './recorder';
import type { SoundState } from './sound-bridge';
import type { VideoEvent } from './video-bridge';
import type { VideoEncoding } from './video-encoder';

type System = SoundState['system'];

const WINDOWS_PERMISSION =
  'permiso en Configuración, en Privacidad y seguridad (en Windows 10, Privacidad), Cámara, también para las aplicaciones de escritorio.';

const CAMERA_DENIED: Record<System, string> = {
  mac: 'macOS no deja que la app use tu cámara. Dale permiso en Ajustes del Sistema, en Privacidad y seguridad, Cámara.',
  windows: `Windows no deja que la app use tu cámara. Dale ${WINDOWS_PERMISSION}`,
};

const CAMERA_BUSY =
  'No se ha podido usar la cámara. Si la tiene abierta otro programa, ciérralo y vuelve a pulsar «Grabar vídeo».';

const CAMERA_FAILURES: Record<CameraFailure, (system: System) => string> = {
  denied: (system) => CAMERA_DENIED[system],
  missing: () => 'No hay ninguna cámara conectada. Enchufa una y vuelve a pulsar «Grabar vídeo».',
  // Windows puede dar el mismo error si falta el permiso.
  busy: (system) => (system === 'windows' ? `${CAMERA_BUSY} Si no, dale ${WINDOWS_PERMISSION}` : CAMERA_BUSY),
};

const ENCODER_FAILED = 'No se ha podido preparar la grabación. Vuelve a pulsar «Grabar vídeo» para intentarlo otra vez.';

const RECORDING_FAILED = 'No se ha podido grabar el vídeo. Vuelve a intentarlo.';

const CAMERA_GONE = 'Se ha desconectado la cámara. Enchúfala o usa otra, y vuelve a pulsar «Grabar vídeo».';

const WRITE_FAILURES: Record<WriteFailure, string> = {
  diskFull: 'El disco está lleno y no se puede grabar más. Haz sitio y vuelve a pulsar «Grabar vídeo».',
  writeFailed: 'No se ha podido escribir el vídeo y no se puede grabar más. Vuelve a pulsar «Grabar vídeo».',
};

const OLD_SYSTEM: Record<System, string> = {
  mac: 'Para grabar vídeo hace falta macOS 13.3 o posterior.',
  windows: 'Para grabar vídeo, actualiza Microsoft Edge WebView2 y vuelve a abrir Trastazo.',
};

const NO_HIGHWAY = 'Para grabar vídeo hace falta la autopista, y aquí no se puede mostrar.';

/** Segundos que se perdonan por redondeo, para que el tiempo grabado cambie justo a su hora. */
const ROUNDING_MARGIN = 1e-6;

export interface Recording {
  /** El botón, la lista de cámaras y el tiempo grabado, para los controles del juego. */
  controls: HTMLElement;
  /** El recuadro de la cámara. Se mueve por el elemento que lo contiene. */
  cameraFrame: HTMLElement;
  /** Por qué no se puede grabar. */
  notice: HTMLElement;
  /** Lo que falla cuando ya se ha vuelto a la preparación. Va en ella. */
  preparationNotice: HTMLElement;
  /** El aviso de que el vídeo se está cerrando. Va fuera de las dos pantallas, para que se vea en cualquiera. */
  closingNotice: HTMLElement;
  /** La vista del vídeo por decidir, también fuera de las dos pantallas. */
  recordedVideo: HTMLElement;
  /** Avisa si hay que parar la canción, porque al cerrar la app se ha elegido guardar lo que se está grabando. */
  onFinishRequested(listener: () => void): void;
  /** Al entrar en el juego: deja usar el botón o dice por qué no se puede. */
  enterGame(hasHighway: boolean): void;
  /** Al empezar a reproducir, siempre. Solo graba con el botón encendido. */
  start(highway: HTMLCanvasElement, songEnd: () => number | null): void;
  addImage: Recorder['addImage'];
  stop: Recorder['stop'];
  /** Al volver a la preparación: apaga el botón y la cámara. */
  leaveGame(): void;
}

/** El botón «Grabar vídeo», con su cámara. `system` da el sistema en el que está abierta la app. */
export function createRecording(
  { now, onEachFrame, video }: Pick<Environment, 'now' | 'onEachFrame'> & { video: VideoEnvironment },
  system: () => System,
  /** Si hay otro diálogo delante: «Tu vídeo» no lo tapa, espera a que se cierre. */
  isCovered: () => boolean,
): Recording {
  const { bridge, mediaDevices, canRecord, prepare } = video;
  const camera = createCamera(mediaDevices);
  const cameraFrame = createCameraFrame();
  const recorder = createRecorder({
    bridge: {
      send: bridge.send,
      // Con una sola suscripción para los dos, porque cada una manda `reset`.
      onEvent: (listener) =>
        bridge.onEvent((event) => {
          listener(event);
          receive(event);
        }),
    },
    now,
    onEachFrame,
    camera: cameraFrame,
    onChange() {
      if (!recorder.video) {
        recordedVideo.close();
        hasSaveFailed = false;
      }
      updateControls();
      disarmIfUnused();
    },
    onError: () => showNotice(RECORDING_FAILED),
    onWriteFailure: (reason) => fail(WRITE_FAILURES[reason]),
  });
  camera.onDisconnect(() => {
    recorder.stop(now());
    fail(CAMERA_GONE);
  });

  const recordedVideo = createRecordedVideo({
    onSave: () => sendDecision('save'),
    onDiscard: () => sendDecision('discard'),
  });

  const button = createButton('');
  const cameraList = document.createElement('select');
  const cameraLabel = createElementWithText('label', 'Cámara');
  cameraLabel.append(cameraList);
  const controls = document.createElement('div');
  controls.className = 'recording';
  // Sin `role`, para que un lector de pantalla no lea cada segundo.
  const recordedTime = document.createElement('p');
  controls.append(button, cameraLabel, recordedTime);

  const notice = createNotice();
  const preparationNotice = createNotice();

  const closingNotice = createElementWithText('p', 'Cerrando el vídeo…');
  closingNotice.className = 'closing-notice';
  closingNotice.setAttribute('role', 'status');

  let state: 'off' | 'preparing' | 'on' = 'off';
  let available = true;
  /** Si la app está copiando el sonido. */
  let armed = false;
  let encoding: VideoEncoding | null = null;
  /** Cambia al encender, al cambiar de cámara y al apagar: así se sabe si lo que llega aún hace falta. */
  let attempt = 0;
  /** La hora a la que se para la canción que suena, o null si repite un trozo. */
  let currentSongEnd: () => number | null = () => null;
  let finishRequested = () => {};
  /** No se ha podido guardar el vídeo, y aún no se ha abierto su vista para decirlo. */
  let hasSaveFailed = false;

  button.addEventListener('click', () => {
    if (state === 'on') turnOff();
    else turnOn();
  });
  cameraList.addEventListener('change', () => void useCamera(cameraList.value));

  onEachFrame(() => {
    showRecordedTime();
    openRecordedVideo();
  });

  /** Tras un fallo la canción sigue, así que el vídeo espera a que se pare. */
  function openRecordedVideo(): void {
    if (!recorder.video || recordedVideo.element.open || isCovered()) return;
    if (now() < (currentSongEnd() ?? Infinity)) return;
    recordedVideo.open(recorder.video.url);
    if (hasSaveFailed) recordedVideo.saveFailed();
  }

  function sendDecision(type: 'save' | 'discard'): void {
    if (recorder.video) bridge.send({ type, id: recorder.video.id });
  }

  /** Lo que no le toca a `recorder`. */
  function receive(event: VideoEvent): void {
    if (event.type === 'finishRequested') {
      if (recorder.state === 'recording') finishRequested();
      return;
    }
    if (event.type !== 'saveCancelled' && event.type !== 'saveFailed') return;
    if (event.id !== recorder.video?.id) return;
    if (recordedVideo.element.open) recordedVideo[event.type]();
    else hasSaveFailed = event.type === 'saveFailed';
  }

  function setState(newState: typeof state): void {
    state = newState;
    updateControls();
  }

  function updateControls(): void {
    const isRecording = recorder.state === 'recording';
    button.textContent = state === 'preparing' ? 'Preparando…' : 'Grabar vídeo';
    button.setAttribute('aria-pressed', String(state === 'on'));
    button.disabled = !available || state === 'preparing' || isRecording;
    cameraList.disabled = isRecording;
    recordedTime.hidden = !isRecording;
    closingNotice.hidden = recorder.state !== 'closing';
    showRecordedTime();
  }

  function showRecordedTime(): void {
    if (recorder.state !== 'recording') return;
    const text = `Grabando ${minutesAndSeconds(recorder.seconds)}`;
    if (recordedTime.textContent !== text) recordedTime.textContent = text;
  }

  /** Mientras se graba, la app tiene que seguir mandando el sonido, aunque el botón ya esté apagado. */
  function disarmIfUnused(): void {
    if (!armed || state !== 'off' || recorder.state === 'recording') return;
    armed = false;
    bridge.send({ type: 'arm', on: false });
  }

  function showNotice(text: string): void {
    for (const element of [notice, preparationNotice]) setNotice(element, text);
  }

  function showCamera(stream: MediaStream | null, cameras: CameraOption[], selected: string): void {
    cameraFrame.show(stream);
    cameraList.replaceChildren(...cameras.map(({ id, name }) => new Option(name, id)));
    cameraList.value = selected;
    cameraLabel.hidden = stream === null;
  }

  function turnOn(): void {
    showNotice('');
    armed = true;
    bridge.send({ type: 'arm', on: true });
    const prepared = prepare().catch(() => null);
    void useCamera(undefined, prepared);
  }

  /** Sin `id`, la última que se usó. El botón se enciende cuando están la cámara y lo de `prepared`. */
  async function useCamera(id?: string, prepared = Promise.resolve(encoding)): Promise<void> {
    const ownAttempt = ++attempt;
    setState('preparing');
    const result = await camera.open(id);
    if (result.status === 'cancelled') return;
    if (result.status === 'failed') {
      fail(CAMERA_FAILURES[result.reason](system()));
      return;
    }
    const loadedEncoding = await prepared;
    if (attempt !== ownAttempt) return;
    if (!loadedEncoding) {
      fail(ENCODER_FAILED);
      return;
    }
    encoding = loadedEncoding;
    showCamera(result.stream, result.cameras, result.selected);
    setState('on');
  }

  function fail(text: string): void {
    turnOff();
    showNotice(text);
  }

  function turnOff(): void {
    if (state === 'off') return;
    attempt++;
    camera.close();
    showCamera(null, [], '');
    setState('off');
    disarmIfUnused();
  }

  function unavailableReason(hasHighway: boolean): string {
    if (!canRecord()) return OLD_SYSTEM[system()];
    return hasHighway ? '' : NO_HIGHWAY;
  }

  setState('off');
  showNotice('');
  showCamera(null, [], '');

  return {
    controls,
    cameraFrame: cameraFrame.element,
    notice,
    preparationNotice,
    closingNotice,
    recordedVideo: recordedVideo.element,
    onFinishRequested: (listener) => void (finishRequested = listener),
    enterGame(hasHighway) {
      const reason = unavailableReason(hasHighway);
      showNotice(reason);
      available = reason === '';
      updateControls();
    },
    start(highway, songEnd) {
      currentSongEnd = songEnd;
      if (state !== 'on' || !encoding || recorder.state !== 'idle') return;
      showNotice('');
      recorder.start({ encoding, highway, songEnd });
    },
    addImage: recorder.addImage,
    stop: recorder.stop,
    leaveGame() {
      turnOff();
      // Lo de antes ya se ha leído en el juego.
      setNotice(preparationNotice, '');
    },
  };
}

function createNotice(): HTMLElement {
  const notice = document.createElement('p');
  notice.className = 'recording-notice';
  notice.setAttribute('role', 'status');
  return notice;
}

function setNotice(notice: HTMLElement, text: string): void {
  notice.textContent = text;
  notice.hidden = text === '';
}

function minutesAndSeconds(seconds: number): string {
  const whole = Math.floor(seconds + ROUNDING_MARGIN);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}
