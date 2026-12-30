import type { Rectangle } from './camera-frame';
import { FRAME_PERIOD } from './recording-times';

/** Lo que mide el lado mayor del vídeo. */
const LONGEST_SIDE = 1920;
const VIDEO_BITRATE = 10_000_000;
const AUDIO_BITRATE = 192_000;
const CHANNELS = 2;
/** La frecuencia del sonido, en hercios. El motor lo manda siempre así, sea cual sea la de la salida. */
export const SAMPLE_RATE = 48000;
/** Con más imágenes que estas sin codificar, se salta la siguiente. */
const MAX_WAITING_IMAGES = 4;
/** Los trozos del archivo que pueden estar sin respuesta de la app. */
const MAX_UNANSWERED_CHUNKS = 4;
const CHUNK_SIZE = 1 << 20;
/** Lo que se separan dos imágenes como mínimo, en segundos. Más juntas, podrían acabar con la misma hora. */
const MIN_IMAGE_GAP = FRAME_PERIOD / 2;

export interface Size {
  width: number;
  height: number;
}

/** Las bibliotecas pesan mucho: se cargan solo al preparar la grabación. */
export interface EncoderLoaders {
  mediabunny(): Promise<typeof import('mediabunny')>;
  aacEncoder(): Promise<typeof import('@mediabunny/aac-encoder')>;
}

export interface CameraImage {
  video: HTMLVideoElement;
  /** Dónde va, en píxeles del vídeo. */
  rectangle: Rectangle;
}

export interface RecordingOptions {
  /** Su tamaño al empezar decide el del vídeo. */
  highway: HTMLCanvasElement;
  /** Recibe cada trozo del archivo. A cada uno se responde con `written`. */
  onChunk(position: number, data: Uint8Array): void;
  /** El codificador ha fallado: ya no se graba nada más y el archivo queda a medias. Avisa una sola vez. */
  onError?(error: unknown): void;
  /** Al abortarla se cancela la grabación: se suelta el codificador, sin `onError`, y el archivo queda a medias. */
  signal?: AbortSignal;
}

/** Todas las horas van en segundos desde el principio del vídeo. */
export interface VideoRecording extends Size {
  /** Hay que llamarla justo después de pintar la autopista: WebGL no conserva el dibujo. */
  addImage(seconds: number, highway: HTMLCanvasElement, camera: CameraImage | null): void;
  /** `samples`, en estéreo intercalado y a `SAMPLE_RATE`. */
  addSound(seconds: number, samples: Float32Array): void;
  /** La app ya ha escrito el trozo de esa posición. */
  written(position: number): void;
  /** Cierra el archivo en `end`. Acaba cuando se ha entregado el último trozo, al cancelar o, si falla, después de `onError`. */
  finish(end: number): Promise<void>;
}

export interface VideoEncoding {
  start(options: RecordingOptions): VideoRecording;
}

const defaultLoaders: EncoderLoaders = {
  mediabunny: () => import('mediabunny'),
  aacEncoder: () => import('@mediabunny/aac-encoder'),
};

/** En macOS, `VideoEncoder` existe desde el 13.3. */
export const canRecord = (): boolean => typeof VideoEncoder !== 'undefined';

/** Las medidas del vídeo, pares porque H.264 lo exige. */
export function videoSize(width: number, height: number): Size {
  const scale = LONGEST_SIDE / Math.max(width, height);
  const even = (length: number) => 2 * Math.round((length * scale) / 2);
  return { width: even(width), height: even(height) };
}

/** Dónde va una imagen para que salga entera y centrada, sin deformarla. */
export function fitInside(image: Size, video: Size): Rectangle {
  const scale = Math.min(video.width / image.width, video.height / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  return { x: (video.width - width) / 2, y: (video.height - height) / 2, width, height };
}

/** Carga lo necesario para grabar. Falla si el sistema no codifica H.264. */
export async function prepare(loaders: EncoderLoaders = defaultLoaders): Promise<VideoEncoding> {
  const library = await loaders.mediabunny();
  if (!(await library.canEncodeVideo('avc', { width: LONGEST_SIDE, height: 1080, bitrate: VIDEO_BITRATE }))) {
    throw new Error('El sistema no puede codificar vídeo en H.264');
  }
  const audio = { numberOfChannels: CHANNELS, sampleRate: SAMPLE_RATE, bitrate: AUDIO_BITRATE };
  if (!(await library.canEncodeAudio('aac', audio))) (await loaders.aacEncoder()).registerAacEncoder();

  return { start: (options) => startRecording(library, options) };
}

function startRecording(
  library: typeof import('mediabunny'),
  { highway: initialHighway, onChunk, onError, signal }: RecordingOptions,
): VideoRecording {
  const size = videoSize(initialHighway.width, initialHighway.height);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext('2d')!;

  /** Admite imágenes y sonido. */
  let open = true;
  /** Por un fallo o porque se ha cancelado. */
  let released = false;
  let stopWaiting = () => {};
  const release = new Promise<void>((resolve) => (stopWaiting = resolve));

  let unanswered = 0;
  let resume = () => {};
  const writable = new WritableStream<{ position: number; data: Uint8Array }>({
    // El siguiente trozo no llega hasta que acaba este, así que solo puede haber uno esperando.
    async write({ position, data }) {
      if (!released && unanswered >= MAX_UNANSWERED_CHUNKS) await new Promise<void>((resolve) => (resume = resolve));
      if (released) return;
      unanswered++;
      onChunk(position, data);
    },
  });

  const images = new library.CanvasSource(canvas, { codec: 'avc', bitrate: VIDEO_BITRATE, latencyMode: 'realtime' });
  const sound = new library.AudioSampleSource({ codec: 'aac', bitrate: AUDIO_BITRATE });
  const output = new library.Output({
    // Con otro valor, el vídeo entero se guarda en memoria hasta el final.
    format: new library.Mp4OutputFormat({ fastStart: false }),
    target: new library.StreamTarget(writable, { chunked: true, chunkSize: CHUNK_SIZE }),
  });
  // Sin `frameRate`, que cambia las horas para llevarlas a un ritmo fijo y deja dos imágenes en la misma.
  output.addVideoTrack(images);
  output.addAudioTrack(sound);

  function cancel(): void {
    if (released || output.state === 'finalized') return;
    released = true;
    open = false;
    stopWaiting();
    // Con un trozo en espera no se podría soltar el codificador.
    resume();
    void output.cancel();
  }

  function fail(error: unknown): void {
    if (released) return;
    cancel();
    onError?.(error);
  }

  signal?.addEventListener('abort', cancel);

  /** Con Mediabunny, los fallos del codificador llegan en la siguiente llamada, no cuando ocurren. */
  async function attempt(action: () => Promise<unknown>): Promise<void> {
    try {
      await action();
    } catch (error) {
      fail(error);
    }
  }

  void attempt(() => output.start());

  let waitingImages = 0;
  let lastImage = -Infinity;
  let soundQueue = Promise.resolve();

  function paint(highway: HTMLCanvasElement, camera: CameraImage | null): void {
    context.fillStyle = '#000';
    context.fillRect(0, 0, size.width, size.height);
    const place = fitInside(highway, size);
    context.drawImage(highway, place.x, place.y, place.width, place.height);
    if (!camera) return;
    const { x, y, width, height } = camera.rectangle;
    context.drawImage(camera.video, x, y, width, height);
  }

  function encodeCanvas(seconds: number): void {
    lastImage = seconds;
    waitingImages++;
    void attempt(() => images.add(seconds, FRAME_PERIOD)).then(() => waitingImages--);
  }

  return {
    ...size,
    addImage(seconds, highway, camera) {
      if (!open || waitingImages > MAX_WAITING_IMAGES || seconds < lastImage + MIN_IMAGE_GAP) return;
      paint(highway, camera);
      // La primera dura desde el principio, para que el vídeo no empiece en negro.
      encodeCanvas(lastImage === -Infinity ? 0 : seconds);
    },
    addSound(seconds, samples) {
      if (!open) return;
      const sample = new library.AudioSample({
        data: samples,
        format: 'f32',
        numberOfChannels: CHANNELS,
        sampleRate: SAMPLE_RATE,
        timestamp: seconds,
      });
      soundQueue = soundQueue.then(() => attempt(() => sound.add(sample))).then(() => sample.close());
    },
    written() {
      unanswered--;
      resume();
    },
    async finish(end) {
      if (!open) return;
      open = false;
      if (lastImage === -Infinity) {
        paint(initialHighway, null);
        encodeCanvas(0);
      }
      // Se repite la última, que sigue en el lienzo, para que la imagen dure tanto como el sonido.
      if (end - FRAME_PERIOD > lastImage + MIN_IMAGE_GAP) encodeCanvas(end - FRAME_PERIOD);
      await Promise.race([soundQueue.then(() => attempt(() => output.finalize())), release]);
    },
  };
}
