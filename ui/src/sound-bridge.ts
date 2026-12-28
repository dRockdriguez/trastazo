export interface Option {
  /** Opaco: se devuelve a la app tal cual. */
  id: string;
  name: string;
}

export interface PluginOption extends Option {
  format: 'VST3' | 'AudioUnit';
}

export interface DeviceChoice {
  /** Lo elegido, aunque no esté conectado; null si no se ha elegido nada. */
  selected: Option | null;
  /** Falso si no hay nada elegido. */
  connected: boolean;
  /** Solo lo conectado. */
  options: Option[];
}

export type NoticeCode =
  | 'chooseDevices'
  | 'permissionDenied'
  | 'inputMissing'
  | 'outputMissing'
  /** La interfaz no se ha podido abrir. */
  | 'deviceFailed'
  | 'feedbackRisk'
  | 'pluginMissing'
  | 'pluginFailed'
  /** El plugin cerró la app al cargarse. */
  | 'pluginCrashed'
  | 'pluginNotEffect';

export interface Notice {
  code: NoticeCode;
  /** La interfaz o el plugin del aviso, si se refiere a uno. */
  name?: string;
}

export interface SoundState {
  input: DeviceChoice;
  output: DeviceChoice;
  plugins: PluginOption[];
  plugin: {
    /** Identificador del plugin en uso o cargándose; null si no hay ninguno. */
    selected: string | null;
    status: 'none' | 'loading' | 'ready' | 'unavailable';
  };
  /** Hay entrada y salida en uso, y permiso. */
  canListen: boolean;
  guitarOn: boolean;
  /** Entero, de 0 a 100. */
  volume: number;
  tracksPanelOpen: boolean;
  /** En el orden en que se muestran. */
  notices: Notice[];
}

export type SoundCommand =
  | { type: 'ready' }
  | { type: 'setInput'; id: string }
  | { type: 'setOutput'; id: string }
  | { type: 'setGuitarOn'; on: boolean }
  | { type: 'setVolume'; volume: number }
  | { type: 'selectPlugin'; id: string | null }
  | { type: 'openPluginWindow' }
  | { type: 'setTracksPanelOpen'; open: boolean }
  | { type: 'reportFrames'; frames: number; milliseconds: number; slowFrames: number };

/** Mensajes con la app de escritorio. */
export interface SoundBridge {
  /** Además, pide el estado a la app, que responde a `listener`. */
  onState(listener: (state: SoundState) => void): void;
  /** El nivel va de 0 a 1. */
  onInputLevel(listener: (peak: number) => void): void;
  send(command: SoundCommand): void;
}

/** Lo que JUCE pone en la ventana. */
interface JuceWindow extends Window {
  __JUCE__?: {
    backend: {
      addEventListener(name: string, listener: (data: unknown) => void): void;
      emitEvent(name: string, data: unknown): void;
    };
  };
}

/** Devuelve `null` en el navegador, donde no hay app al otro lado. */
export function createSoundBridge(target: Window): SoundBridge | null {
  const backend = (target as JuceWindow).__JUCE__?.backend;
  if (!backend) return null;

  const send = (command: SoundCommand) => backend.emitEvent('soundCommand', command);

  target.document.addEventListener('visibilitychange', () => {
    if (target.document.visibilityState === 'visible') send({ type: 'ready' });
  });

  return {
    onState(listener) {
      backend.addEventListener('soundState', (data) => listener(data as SoundState));
      send({ type: 'ready' });
    },
    onInputLevel(listener) {
      backend.addEventListener('inputLevel', (data) => listener((data as { peak: number }).peak));
    },
    send,
  };
}
