import { createCamera, type CameraFailure, type CameraOption } from './camera';
import { createCameraFrame } from './camera-frame';
import { createButton, createElementWithText } from './elements';
import type { VideoEnvironment } from './playback-panel';
import type { SoundState } from './sound-bridge';

type System = SoundState['system'];

const CAMERA_DENIED: Record<System, string> = {
  mac: 'macOS no deja que la app use tu cámara. Dale permiso en Ajustes del Sistema, en Privacidad y seguridad, Cámara.',
  windows:
    'Windows no deja que la app use tu cámara. Dale permiso en Configuración, en Privacidad y seguridad (en Windows 10, Privacidad), Cámara, también para las aplicaciones de escritorio.',
};

const CAMERA_FAILURES: Record<CameraFailure, (system: System) => string> = {
  denied: (system) => CAMERA_DENIED[system],
  missing: () => 'No hay ninguna cámara conectada. Enchufa una y vuelve a pulsar «Grabar vídeo».',
  busy: () =>
    'No se ha podido usar la cámara. Si la tiene abierta otro programa, ciérralo y vuelve a pulsar «Grabar vídeo».',
};

const ENCODER_FAILED = 'No se ha podido preparar la grabación. Vuelve a pulsar «Grabar vídeo» para intentarlo otra vez.';

const OLD_SYSTEM: Record<System, string> = {
  mac: 'Para grabar vídeo hace falta macOS 13.3 o posterior.',
  windows: 'Para grabar vídeo, actualiza Microsoft Edge WebView2 y vuelve a abrir Trastazo.',
};

const NO_HIGHWAY = 'Para grabar vídeo hace falta la autopista, y aquí no se puede mostrar.';

export interface Recording {
  /** El botón y la lista de cámaras, para los controles del juego. */
  controls: HTMLElement;
  /** El recuadro de la cámara. Se coloca en una esquina del elemento que lo contiene. */
  cameraFrame: HTMLElement;
  /** Por qué no se puede grabar. */
  notice: HTMLElement;
  /** Al entrar en el juego: deja usar el botón o dice por qué no se puede. */
  enterGame(hasHighway: boolean): void;
  /** Apaga también la cámara. */
  turnOff(): void;
}

/** El botón «Grabar vídeo», con su cámara. `system` da el sistema en el que está abierta la app. */
export function createRecording(
  { bridge, mediaDevices, canRecord, prepare }: VideoEnvironment,
  system: () => System,
): Recording {
  const camera = createCamera(mediaDevices);
  const cameraFrame = createCameraFrame();

  const button = createButton('');
  const cameraList = document.createElement('select');
  const cameraLabel = createElementWithText('label', 'Cámara');
  cameraLabel.append(cameraList);
  const controls = document.createElement('div');
  controls.className = 'recording';
  controls.append(button, cameraLabel);

  const notice = document.createElement('p');
  notice.className = 'recording-notice';
  notice.setAttribute('role', 'status');

  let state: 'off' | 'preparing' | 'on' = 'off';
  /** Cambia al encender, al cambiar de cámara y al apagar: así se sabe si lo que llega aún hace falta. */
  let attempt = 0;

  button.addEventListener('click', () => {
    if (state === 'on') turnOff();
    else turnOn();
  });
  cameraList.addEventListener('change', () => void useCamera(cameraList.value));

  function setState(newState: typeof state): void {
    state = newState;
    button.textContent = state === 'preparing' ? 'Preparando…' : 'Grabar vídeo';
    button.setAttribute('aria-pressed', String(state === 'on'));
    button.disabled = state === 'preparing';
  }

  function showNotice(text: string): void {
    notice.textContent = text;
    notice.hidden = text === '';
  }

  function showCamera(stream: MediaStream | null, cameras: CameraOption[], selected: string): void {
    cameraFrame.show(stream);
    cameraList.replaceChildren(...cameras.map(({ id, name }) => new Option(name, id)));
    cameraList.value = selected;
    cameraLabel.hidden = stream === null;
  }

  function turnOn(): void {
    showNotice('');
    bridge.send({ type: 'arm', on: true });
    const prepared = prepare().then(
      () => true,
      () => false,
    );
    void useCamera(undefined, prepared);
  }

  /** Sin `id`, la última que se usó. El botón se enciende cuando están la cámara y lo de `prepared`. */
  async function useCamera(id?: string, prepared = Promise.resolve(true)): Promise<void> {
    const ownAttempt = ++attempt;
    setState('preparing');
    const result = await camera.open(id);
    if (result.status === 'cancelled') return;
    if (result.status === 'failed') {
      fail(CAMERA_FAILURES[result.reason](system()));
      return;
    }
    const isPrepared = await prepared;
    if (attempt !== ownAttempt) return;
    if (!isPrepared) {
      fail(ENCODER_FAILED);
      return;
    }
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
    bridge.send({ type: 'arm', on: false });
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
    enterGame(hasHighway) {
      const reason = unavailableReason(hasHighway);
      showNotice(reason);
      button.disabled = reason !== '';
    },
    turnOff,
  };
}
