import type { CameraFrame } from './camera-frame';
import {
  cameraDelay,
  createFrameTimes,
  createSoundTimes,
  highwayFor,
  type FrameTimes,
  type SoundTimes,
} from './recording-times';
import type { VideoBridge, VideoEvent } from './video-bridge';
import { fitInside, SAMPLE_RATE, type CameraImage, type VideoEncoding, type VideoRecording } from './video-encoder';

/** Lo que tarda en apagarse el sonido al pausar, en segundos. */
const FADE_OUT = 0.02;
/** Lo que puede tardar en llegar el sonido, en segundos: la cola del motor guarda 2. */
const MAX_SOUND_DELAY = 2.5;
/** Lo que se espera al terminar si ya no llegaba sonido, en segundos. */
const NO_SOUND_WAIT = 0.5;
/**
 * El silencio que se añade, como mucho, en cada fotograma, en segundos. Si la página se ha quedado parada, da tiempo a
 * que llegue el sonido atrasado.
 */
const MAX_SILENCE_PER_FRAME = 0.2;
/** Las copias de la autopista que se guardan para esperar a la cámara: a 60 por segundo, algo más de 150 ms. */
const MAX_COPIES = 11;
const CHANNELS = 2;
/** Cuántos bytes se pasan a texto de una vez: con más, se podría llenar la pila. */
const TEXT_BLOCK = 0x8000;

export type WriteFailure = Extract<VideoEvent, { type: 'failed' }>['reason'];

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
  /** La app no puede escribir más. Si queda algo que ver, el vídeo se cierra y llega a `ready`. */
  onWriteFailure?(reason: WriteFailure): void;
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

interface HighwayCopy {
  /** Hora en el vídeo a la que se pintó. */
  seconds: number;
  canvas: HTMLCanvasElement;
}

interface Session extends Pick<RecordingStart, 'songEnd'> {
  id: number;
  from: number;
  /** null mientras no se sabe. */
  end: number | null;
  recording: VideoRecording;
  frameTimes: FrameTimes;
  soundTimes: SoundTimes;
  /** Muestras ya grabadas. */
  soundLength: number;
  /** Cuándo llegó el último sonido o, si no ha llegado ninguno, cuándo se empezó. */
  lastSound: number;
  /** Hora en el vídeo de la última imagen, o -Infinity si no hay ninguna. */
  lastImage: number;
  /** Si en la última imagen salía la cámara. */
  hasCamera: boolean;
  /** Las últimas, en orden, si la cámara llega con retraso. */
  copies: HighwayCopy[];
  /** Posiciones de los trozos del archivo que la app aún no ha escrito, en el orden en que contesta. */
  unwritten: number[];
  hasWritten: boolean;
  /** La app no ha podido escribir algún trozo: ya no se esperan sus respuestas. */
  hasWriteFailed: boolean;
  /** El codificador ya ha entregado todos los trozos. */
  isDelivered: boolean;
  /** Ya se ha mandado `finish`. */
  isFinished: boolean;
  /** Cancela el codificador. */
  cancellation: AbortController;
}

/** Graba la autopista, la cámara y el sonido, y manda el archivo a la app. */
export function createRecorder({
  bridge,
  now,
  onEachFrame,
  camera,
  onChange = () => {},
  onError = () => {},
  onWriteFailure = () => {},
}: RecorderOptions): Recorder {
  let state: RecorderState = 'idle';
  let video: RecordedVideo | null = null;
  let session: Session | null = null;
  let lastId = 0;
  /** Lo que ha tardado en llegar la imagen de la cámara que se ve. */
  let delay = 0;

  onEachFrame(() =>
    protect(() => {
      advance();
      fillSilence();
    }),
  );
  bridge.onEvent((event) => protect(() => receive(event)));
  watchCamera();

  function watchCamera(): void {
    // No existe en todos los sistemas.
    camera.video.requestVideoFrameCallback?.((time, { captureTime }) => {
      delay = cameraDelay(captureTime === undefined ? undefined : captureTime / 1000, time / 1000);
      watchCamera();
    });
  }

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
    bridge.send({ type: 'discard', id });
    forget();
  }

  /** Deja sitio para otra grabación. */
  function forget(): void {
    const cancellation = session?.cancellation;
    session = null;
    video = null;
    cancellation?.abort();
    setState('idle');
  }

  function receive(event: VideoEvent): void {
    if (event.type === 'failed') {
      if (event.id !== (session ?? video)?.id) return;
      if (session) endAfterWriteFailure(session);
      onWriteFailure(event.reason);
      return;
    }
    if (event.type === 'saved' || event.type === 'discarded') {
      // También llegan sin pedirlo, al cerrar la app.
      if (event.id === (session ?? video)?.id) forget();
      return;
    }
    if (!session) return;
    if (event.type === 'sound') {
      if (state === 'recording') addSound(session, event);
      return;
    }
    if (!('id' in event) || event.id !== session.id) return;
    if (event.type === 'written') {
      if (session.hasWriteFailed) return;
      session.hasWritten = true;
      session.unwritten.shift();
      session.recording.written(event.position);
      finishIfWritten(session);
    }
    if (event.type === 'ready') {
      video = { id: event.id, url: event.url };
      session = null;
      setState('ready');
    }
  }

  function endAfterWriteFailure(current: Session): void {
    // Sin nada escrito, o si falla al terminar el archivo, no queda ningún vídeo.
    if (!current.hasWritten || current.isFinished) {
      discard(current);
      return;
    }
    current.hasWriteFailed = true;
    stop(now());
    // El codificador no acaba si no se contesta a todos los trozos.
    for (const position of current.unwritten.splice(0)) current.recording.written(position);
    finishIfWritten(current);
  }

  function openSession(id: number, from: number, { encoding, highway, songEnd }: RecordingStart): Session {
    const cancellation = new AbortController();
    const recording = encoding.start({
      highway,
      onChunk(position, data) {
        if (session !== current) return;
        bridge.send({ type: 'write', id, position, data: toBase64(data) });
        if (current.hasWriteFailed) recording.written(position);
        else current.unwritten.push(position);
      },
      onError(error) {
        if (session === current) fail(error);
      },
      signal: cancellation.signal,
    });
    const current: Session = {
      id,
      from,
      songEnd,
      end: null,
      recording,
      frameTimes: createFrameTimes(from),
      soundTimes: createSoundTimes(from, SAMPLE_RATE),
      soundLength: 0,
      lastSound: from,
      lastImage: -Infinity,
      hasCamera: false,
      copies: [],
      unwritten: [],
      hasWritten: false,
      hasWriteFailed: false,
      isDelivered: false,
      isFinished: false,
      cancellation,
    };
    return current;
  }

  function recordImage(current: Session, seconds: number, highway: HTMLCanvasElement): void {
    const image = cameraImage(current.recording, highway);
    // Si la cámara se apaga al terminar, el recuadro no puede desaparecer justo al final.
    if (!image && current.hasCamera && current.end !== null) return;
    current.hasCamera = image !== null;
    current.lastImage = seconds;
    current.recording.addImage(seconds, highway, image);
  }

  /** Guarda la autopista hasta que llegue la imagen de la cámara de su momento. */
  function recordDelayed(current: Session, seconds: number, highway: HTMLCanvasElement): void {
    const { copies } = current;
    const canvas = copies.length < MAX_COPIES ? document.createElement('canvas') : copies.shift()!.canvas;
    copyInto(canvas, highway);
    copies.push({ seconds, canvas });
    recordMatching(current, seconds);
  }

  /** Graba, de las autopistas guardadas, las que ya van con la imagen de la cámara que se ve. */
  function recordMatching(current: Session, seconds: number): void {
    const { copies } = current;
    const times = copies.map((copy) => copy.seconds);
    for (const copy of copies.slice(0, highwayFor(times, seconds, delay) + 1)) {
      if (copy.seconds > current.lastImage) recordImage(current, copy.seconds, copy.canvas);
    }
  }

  function cameraImage(recording: VideoRecording, highway: HTMLCanvasElement): CameraImage | null {
    // Si ha cambiado la ventana, la autopista no ocupa el vídeo entero.
    const { x, y, width, height } = fitInside(highway, recording);
    const rectangle = camera.rectangleIn(width, height);
    return rectangle && { video: camera.video, rectangle: { ...rectangle, x: x + rectangle.x, y: y + rectangle.y } };
  }

  /** Al terminar, graba las autopistas que esperaban a la cámara. Devuelve si aún falta alguna. */
  function recordLastCopies(current: Session, seconds: number): boolean {
    const last = current.copies.at(-1);
    // Con la cámara ya apagada se dejan, para que el recuadro no desaparezca justo al final.
    if (!last || !cameraImage(current.recording, last.canvas)) return false;
    recordMatching(current, seconds);
    return last.seconds > current.lastImage;
  }

  /** La hora en la que acaba el vídeo, según lo que se sabe hasta ahora. */
  const limitOf = ({ end, songEnd }: Session) => end ?? songEnd() ?? Infinity;

  function addSound(current: Session, { seconds, sampleRate, data }: Extract<VideoEvent, { type: 'sound' }>): void {
    if (sampleRate !== SAMPLE_RATE) return;
    current.lastSound = now();
    placeSound(current, seconds, toSamples(data));
    // Con la ventana minimizada no se pinta nada, y la canción también puede acabar.
    advance();
  }

  function placeSound(current: Session, seconds: number, samples: Float32Array): void {
    const { silence, skip, take } = current.soundTimes.place(seconds, samples.length / CHANNELS, limitOf(current));
    appendSilence(current, silence);
    append(current, samples.subarray(skip * CHANNELS, (skip + take) * CHANNELS));
  }

  /** Si hace rato que no llega sonido, añade silencio poco a poco: entero al final ocuparía mucha memoria. */
  function fillSilence(): void {
    if (!session || state !== 'recording') return;
    const { from, soundTimes, soundLength } = session;
    const missing = soundTimes.silenceUntil(now() - MAX_SOUND_DELAY);
    const count = Math.min(missing, Math.round(MAX_SILENCE_PER_FRAME * SAMPLE_RATE));
    placeSound(session, from + soundLength / SAMPLE_RATE, new Float32Array(count * CHANNELS));
  }

  function append(current: Session, samples: Float32Array): void {
    if (samples.length === 0) return;
    current.recording.addSound(current.soundLength / SAMPLE_RATE, samples);
    current.soundLength += samples.length / CHANNELS;
  }

  const appendSilence = (current: Session, count: number) => append(current, new Float32Array(count * CHANNELS));

  /** Hasta cuándo se espera al sonido que falta. Si hace mucho que no llega, es que no hay salida de audio. */
  function soundDeadline({ lastSound }: Session, end: number): number {
    return Math.max(end + NO_SOUND_WAIT, Math.min(lastSound, end) + MAX_SOUND_DELAY);
  }

  /** Hace lo que toque por el paso del tiempo. */
  function advance(): void {
    if (!session || state !== 'recording') return;
    const time = now();
    const end = limitOf(session);
    if (time < end) return;
    session.end = end;
    const isMissingImages = recordLastCopies(session, time - session.from);
    const missing = session.soundTimes.silenceUntil(end);
    if (missing > 0 && time < soundDeadline(session, end)) return;
    if (isMissingImages) return;
    appendSilence(session, missing);
    void close(session, end);
  }

  async function close(current: Session, end: number): Promise<void> {
    setState('closing');
    try {
      await current.recording.finish(end - current.from);
    } catch (error) {
      if (session === current) fail(error);
    }
    if (session !== current) return;
    if (current.lastImage === -Infinity) {
      discard(current);
      return;
    }
    current.isDelivered = true;
    finishIfWritten(current);
  }

  function finishIfWritten(current: Session): void {
    if (!current.isDelivered || current.unwritten.length > 0 || current.isFinished) return;
    current.isFinished = true;
    bridge.send({ type: 'finish', id: current.id });
  }

  function stop(at: number): void {
    if (session) session.end ??= at + FADE_OUT;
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
      const id = ++lastId;
      bridge.send({ type: 'start', id, from });
      try {
        session = openSession(id, from, options);
      } catch (error) {
        bridge.send({ type: 'discard', id });
        onError(error);
        return;
      }
      setState('recording');
    },
    addImage(highway) {
      protect(() => {
        if (!session || state !== 'recording') return;
        const time = now();
        if (time > limitOf(session)) return;
        const seconds = session.frameTimes.next(time);
        if (seconds === null) return;
        if (delay === 0) recordImage(session, seconds, highway);
        else recordDelayed(session, seconds, highway);
      });
    },
    stop,
  };
}

/** WebGL no conserva el dibujo, así que para usarlo más tarde hay que copiarlo. */
function copyInto(copy: HTMLCanvasElement, highway: HTMLCanvasElement): HTMLCanvasElement {
  const { width, height } = highway;
  // Cambiar el tamaño, aunque sea al mismo, vuelve a reservar la memoria.
  if (copy.width !== width || copy.height !== height) Object.assign(copy, { width, height });
  // Sin `willReadFrequently`, que haría pasar la imagen por la memoria del procesador.
  const context = copy.getContext('2d');
  context?.clearRect(0, 0, width, height);
  context?.drawImage(highway, 0, 0);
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
