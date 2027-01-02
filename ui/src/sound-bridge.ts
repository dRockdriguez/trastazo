import type { DrumPad, DrumPiece } from './drums';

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
  | 'chooseInput'
  | 'chooseOutput'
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
  | 'pluginNotEffect'
  /** La batería no se ha podido abrir. */
  | 'drumsFailed';

export interface Notice {
  code: NoticeCode;
  /** La interfaz o el plugin del aviso, si se refiere a uno. */
  name?: string;
}

export interface SoundState {
  /** Donde está abierta la app. */
  system: 'mac' | 'windows';
  /** La clase de la entrada en uso, de las dos que se recuerdan; null si no se ha elegido ninguna. */
  inputKind: 'audio' | 'midi' | null;
  /** La de audio. */
  input: DeviceChoice;
  output: DeviceChoice;
  /** La batería MIDI. */
  drums: DeviceChoice;
  /** La pieza que se asignará al próximo golpe; null si no se espera ninguno. */
  drumLearning: DrumPad | null;
  plugins: PluginOption[];
  plugin: {
    /** Identificador del plugin en uso o cargándose; null si no hay ninguno. */
    selected: string | null;
    status: 'none' | 'loading' | 'ready' | 'unavailable';
  };
  /** Hay entrada y salida en uso, y permiso. */
  canListen: boolean;
  /** «Escuchar mi instrumento». */
  listening: boolean;
  /** Entero, de 0 a 100. */
  volume: number;
  /** Entero, de 0 a 100. */
  masterVolume: number;
  /** Entero, de 0 a 100. */
  metronomeVolume: number;
  /** La separación entre las notas, en porcentaje. Entero, de 100 a 200. */
  noteSpacing: number;
  tracksPanelOpen: boolean;
  /** En el orden en que se muestran. */
  notices: Notice[];
}

export interface AudioClock {
  /** La hora de lo que se está oyendo. */
  seconds: number;
  /** Con cuántos segundos de antelación hay que mandar las órdenes; 0 sin aparato. */
  lead: number;
  /** Hay una salida abierta. */
  running: boolean;
}

/** Las notas de un instante de la pista que se comprueban juntas: su segundo y sus alturas MIDI. */
export type CheckedNote = [start: number, keys: number[]];

/** Lo que se distingue al puntuar la batería: el charles pisado va aparte del de baqueta. */
export type CheckedDrumPiece = DrumPiece | 'hiHatPedal';

export type CheckedDrum = [start: number, piece: CheckedDrumPiece];

/** Resultados de lo comprobado: el índice de cada grupo en la lista que mandó la página y si se ha acertado. */
export interface NoteMarks {
  /** El de las notas a las que responde. */
  target: number;
  marks: [index: number, hit: boolean][];
  /** Golpes de batería que casan con una nota que aún no ha llegado: dan destello, pero no cuentan todavía. */
  early?: number[];
}

/** Lo que oye el afinador: la frecuencia en hercios, o null si no suena ninguna nota. */
export interface TunerReading {
  hz: number | null;
}

/** Un golpe de la batería: su número MIDI y la pieza que tiene asignada, o null. */
export interface DrumHitReading {
  note: number;
  pad: DrumPad | null;
}

export interface CountIn {
  /** Lo que falta de la cuenta: puede no ser entero. 0 si no hay. */
  beats: number;
  secondsPerBeat: number;
  /** Los pulsos de la cuenta completa. */
  total: number;
}

export type SongNote = [start: number, duration: number, key: number, velocity: number, program: number];

export type SongClick = [second: number, strong: boolean];

export interface SongTrack {
  percussion: boolean;
  /** El volumen de la pista en el archivo, de 0 a 1. */
  gain: number;
  notes: SongNote[];
}

export interface Transport {
  /** En la hora del motor. */
  startsAt: number;
  playing: boolean;
  /** Punto de la canción en `startsAt`. */
  seconds: number;
  countIn: CountIn;
  /** Las vueltas no llevan cuenta: `countIn` es solo la de antes de empezar. */
  loop: { from: number; to: number } | null;
  /** 1 es el 100 %. */
  speed: number;
}

export type SoundCommand =
  | { type: 'ready' }
  | { type: 'setInput'; id: string }
  | { type: 'setOutput'; id: string }
  | { type: 'setDrums'; id: string }
  /** El próximo golpe queda asignado a `pad`; null para dejar de esperarlo. */
  | { type: 'learnDrumPad'; pad: DrumPad | null }
  | { type: 'resetDrumPads' }
  /** Como `setCheckedNotes`, con los golpes de una pista de batería. */
  | { type: 'setCheckedDrums'; target: number; since: number; notes: CheckedDrum[] }
  | { type: 'setListening'; on: boolean }
  | { type: 'setVolume'; volume: number }
  | { type: 'selectPlugin'; id: string | null }
  | { type: 'openPluginWindow' }
  | { type: 'setTracksPanelOpen'; open: boolean }
  | { type: 'reportFrames'; frames: number; milliseconds: number; slowFrames: number }
  | { type: 'loadSong'; duration: number; tracks: SongTrack[]; clicks: SongClick[] }
  | ({ type: 'setTransport' } & Transport)
  | { type: 'setMasterVolume'; volume: number }
  | { type: 'setMetronomeVolume'; volume: number }
  | { type: 'setMetronomeOn'; on: boolean }
  | { type: 'setTrackVolume'; track: number; volume: number }
  | { type: 'setTrackEnabled'; track: number; on: boolean }
  | { type: 'setNoteSpacing'; spacing: number }
  /** Abierto, la app mide la entrada limpia, avisa con `tunerReading` y no deja oír el instrumento. */
  | { type: 'setTunerOpen'; open: boolean }
  /**
   * Con `notes` vacío no se comprueba nada. `strings` son las cuerdas al aire, de grave a aguda.
   * `since` es la hora del motor desde la que se comprueba: la de la orden que empieza de nuevo, o 0.
   */
  | { type: 'setCheckedNotes'; target: number; since: number; strings: number[]; notes: CheckedNote[] };

/** Mensajes con la app de escritorio. */
export interface SoundBridge {
  /**
   * Además, pide el estado a la app, que responde a `listener`. Antes deja la canción, el metrónomo y el
   * afinador como al abrirla, porque si la página se ha recargado la app sigue con lo de antes.
   */
  onState(listener: (state: SoundState) => void): void;
  /** El nivel va de 0 a 1. */
  onInputLevel(listener: (peak: number) => void): void;
  onAudioClock(listener: (clock: AudioClock) => void): void;
  onNoteMarks(listener: (marks: NoteMarks) => void): void;
  onTunerReading(listener: (reading: TunerReading) => void): void;
  onDrumHit(listener: (hit: DrumHitReading) => void): void;
  send(command: SoundCommand): void;
}

/** Lo que JUCE pone en la ventana. */
export interface JuceWindow extends Window {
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
      send({ type: 'loadSong', duration: 0, tracks: [], clicks: [] });
      send({ type: 'setMetronomeOn', on: true });
      send({ type: 'setTunerOpen', open: false });
      send({ type: 'ready' });
    },
    onInputLevel(listener) {
      backend.addEventListener('inputLevel', (data) => listener((data as { peak: number }).peak));
    },
    onAudioClock(listener) {
      backend.addEventListener('audioClock', (data) => listener(data as AudioClock));
    },
    onNoteMarks(listener) {
      backend.addEventListener('noteMarks', (data) => listener(data as NoteMarks));
    },
    onTunerReading(listener) {
      backend.addEventListener('tunerReading', (data) => listener(data as TunerReading));
    },
    onDrumHit(listener) {
      backend.addEventListener('drumHit', (data) => listener(data as DrumHitReading));
    },
    send,
  };
}
