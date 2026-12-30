import type { CameraFrame } from './camera-frame';
import { createFrameTimes, createSoundTimes, type FrameTimes, type SoundTimes } from './recording-times';
import type { VideoBridge, VideoEvent } from './video-bridge';
import type { CameraImage, VideoEncoding, VideoRecording } from './video-encoder';

/** Lo que tarda en apagarse el sonido al pausar, en segundos. */
const FADE_OUT = 0.02;
/** Lo que se espera, como mucho, al sonido que falta, en segundos. */
const MAX_SOUND_WAIT = 0.5;
/** La frecuencia del vídeo si no hay salida de audio. */
const DEFAULT_SAMPLE_RATE = 48000;
const CHANNELS = 2;
/** Cuántos bytes se pasan a texto de una vez: con más, se podría llenar la pila. */
const TEXT_BLOCK = 0x8000;

export interface RecorderOptions {
  bridge: VideoBridge;
  /** Hora de la canción, en segundos: la del audio que se oye. */
  now(): number;
  onEachFrame(callback: () => void): void;
  camera: Pick<CameraFrame, 'video' | 'rectangleIn'>;
  /** Ha cambiado `state`. */
  onChange?(): void;
  /** Ha fallado la grabación, que ya se ha descartado. */
  onError?(error: unknown): void;
}

export interface RecordingStart {
  encoding: VideoEncoding;
  highway: HTMLCanvasElement;
  /** La hora a la que acaba la canción, o null si repite un trozo. */
  songEnd(): number | null;
}

export interface RecordedVideo {
  id: number;
  url: string;
}

/**
 * `recording` dura hasta que llega el último sonido; `closing`, hasta que la app tiene el archivo entero.
 * En `ready` hay un vídeo por decidir.
 */
export type RecorderState = 'idle' | 'recording' | 'closing' | 'ready';

/** Ninguna de sus funciones falla: si algo va mal, se descarta la grabación y la canción sigue. */
export interface Recorder {
  readonly state: RecorderState;
  readonly video: RecordedVideo | null;
  /** El tiempo grabado. */
  readonly seconds: number;
  /** No hace nada si la grabación anterior no ha terminado o su vídeo está por decidir. */
  start(options: RecordingStart): void;
  /** Hay que llamarla justo después de pintar la autopista. */
  addImage(highway: HTMLCanvasElement): void;
  /** La canción se para a esa hora. */
  stop(at: number): void;
}

/** Lo que solo existe desde que se sabe la frecuencia del sonido. */
interface Output {
  recording: VideoRecording;
  sampleRate: number;
  soundTimes: SoundTimes;
  /** Muestras ya grabadas. */
  soundLength: number;
}

interface Session extends RecordingStart {
  id: number;
  from: number;
  /** null mientras no se sabe. */
  end: number | null;
  frameTimes: FrameTimes;
  /** Copia de la primera imagen, si se pinta antes de que exista `output`. */
  firstImage: HTMLCanvasElement | null;
  hasImages: boolean;
  output: Output | null;
  /** Trozos del archivo que la app aún no ha escrito. */
  unwritten: number;
  /** El codificador ya ha entregado todos los trozos. */
  isDelivered: boolean;
}

/** Graba la autopista, la cámara y el sonido, y manda el archivo a la app. */
export function createRecorder({
  bridge,
  now,
  onEachFrame,
  camera,
  onChange = () => {},
  onError = () => {},
}: RecorderOptions): Recorder {
  let state: RecorderState = 'idle';
  let video: RecordedVideo | null = null;
  let session: Session | null = null;
  let lastId = 0;

  onEachFrame(() => protect(advance));
  bridge.onEvent((event) => protect(() => receive(event)));

  function setState(newState: RecorderState): void {
    state = newState;
    onChange();
  }

  function protect(action: () => void): void {
    try {
      action();
    } catch (error) {
      fail(error);
    }
  }

  function fail(error: unknown): void {
    if (!session) return;
    discard(session);
    onError(error);
  }

  function discard({ id }: Session): void {
    session = null;
    bridge.send({ type: 'discard', id });
    setState('idle');
  }

  function receive(event: VideoEvent): void {
    if (!session) return;
    if (event.type === 'sound') {
      if (state === 'recording') addSound(session, event);
      return;
    }
    if (!('id' in event) || event.id !== session.id) return;
    if (event.type === 'written') {
      session.unwritten--;
      session.output?.recording.written(event.position);
      finishIfWritten(session);
    }
    if (event.type === 'ready') {
      video = { id: event.id, url: event.url };
      session = null;
      setState('ready');
    }
  }

  function openOutput(current: Session, sampleRate: number): Output {
    const { id, from, encoding, highway, frameTimes, firstImage } = current;
    const recording = encoding.start({
      highway,
      sampleRate,
      onChunk(position, data) {
        if (session !== current) return;
        current.unwritten++;
        bridge.send({ type: 'write', id, position, data: toBase64(data) });
      },
      onError(error) {
        if (session === current) fail(error);
      },
    });
    const output: Output = {
      recording,
      sampleRate,
      soundTimes: createSoundTimes(from, sampleRate),
      soundLength: 0,
    };
    current.output = output;
    current.firstImage = null;
    if (firstImage) recording.addImage(frameTimes.next(from)!, firstImage, cameraImage(recording));
    return output;
  }

  function cameraImage({ width, height }: VideoRecording): CameraImage | null {
    const rectangle = camera.rectangleIn(width, height);
    return rectangle && { video: camera.video, rectangle };
  }

  /** La hora en la que acaba el vídeo, según lo que se sabe hasta ahora. */
  const limitOf = ({ end, songEnd }: Session) => end ?? songEnd() ?? Infinity;

  function addSound(current: Session, { seconds, sampleRate, data }: Extract<VideoEvent, { type: 'sound' }>): void {
    const output = current.output ?? openOutput(current, sampleRate);
    const samples = toSamples(data);
    const { silence, skip, take } = output.soundTimes.place(seconds, samples.length / CHANNELS, limitOf(current));
    appendSilence(output, silence);
    append(output, samples.subarray(skip * CHANNELS, (skip + take) * CHANNELS));
    // Con la ventana minimizada no se pinta nada, y la canción también puede acabar.
    advance();
  }

  function append(output: Output, samples: Float32Array): void {
    if (samples.length === 0) return;
    output.recording.addSound(output.soundLength / output.sampleRate, samples);
    output.soundLength += samples.length / CHANNELS;
  }

  const appendSilence = (output: Output, count: number) => append(output, new Float32Array(count * CHANNELS));

  /** Hace lo que toque por el paso del tiempo. */
  function advance(): void {
    if (!session || state !== 'recording') return;
    const time = now();
    if (!session.output && time >= session.from + MAX_SOUND_WAIT) openOutput(session, DEFAULT_SAMPLE_RATE);
    const end = limitOf(session);
    if (time < end) return;
    session.end = end;
    const { output } = session;
    if (!output) return;
    const missing = output.soundTimes.silenceUntil(end);
    if (missing > 0 && time < end + MAX_SOUND_WAIT) return;
    appendSilence(output, missing);
    void close(session, output, end);
  }

  async function close(current: Session, { recording }: Output, end: number): Promise<void> {
    setState('closing');
    try {
      await recording.finish(end - current.from);
    } catch (error) {
      if (session === current) fail(error);
    }
    if (session !== current) return;
    if (!current.hasImages) {
      discard(current);
      return;
    }
    current.isDelivered = true;
    finishIfWritten(current);
  }

  function finishIfWritten({ id, isDelivered, unwritten }: Session): void {
    if (isDelivered && unwritten === 0) bridge.send({ type: 'finish', id });
  }

  return {
    get state() {
      return state;
    },
    get video() {
      return video;
    },
    get seconds() {
      return session ? Math.min(now(), session.end ?? Infinity) - session.from : 0;
    },
    start(options) {
      if (state !== 'idle') return;
      const from = now();
      session = {
        ...options,
        id: ++lastId,
        from,
        end: null,
        frameTimes: createFrameTimes(from),
        firstImage: null,
        hasImages: false,
        output: null,
        unwritten: 0,
        isDelivered: false,
      };
      bridge.send({ type: 'start', id: session.id, from });
      setState('recording');
    },
    addImage(highway) {
      protect(() => {
        if (!session || state !== 'recording') return;
        const time = now();
        if (time > limitOf(session)) return;
        const { output, frameTimes } = session;
        if (!output) {
          session.firstImage ??= copyOf(highway);
          session.hasImages = true;
          return;
        }
        const seconds = frameTimes.next(time);
        if (seconds === null) return;
        output.recording.addImage(seconds, highway, cameraImage(output.recording));
        session.hasImages = true;
      });
    },
    stop(at) {
      if (session) session.end ??= at + FADE_OUT;
    },
  };
}

/** WebGL no conserva el dibujo, así que para usarlo más tarde hay que copiarlo. */
function copyOf(highway: HTMLCanvasElement): HTMLCanvasElement {
  const copy = document.createElement('canvas');
  copy.width = highway.width;
  copy.height = highway.height;
  copy.getContext('2d')?.drawImage(highway, 0, 0);
  return copy;
}

function toBase64(bytes: Uint8Array): string {
  let text = '';
  for (let start = 0; start < bytes.length; start += TEXT_BLOCK) {
    text += String.fromCharCode(...bytes.subarray(start, start + TEXT_BLOCK));
  }
  return btoa(text);
}

function toSamples(base64: string): Float32Array {
  const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
  return new Float32Array(bytes.buffer);
}
