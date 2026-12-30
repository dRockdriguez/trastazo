import { expect, vi } from 'vitest';
import type { VideoBridge, VideoCommand, VideoEvent } from '../src/video-bridge';
import type { CameraImage, RecordingOptions, VideoEncoding } from '../src/video-encoder';

interface FakeImage {
  seconds: number;
  highway: HTMLCanvasElement;
  /** El `data-paint` del lienzo al grabarlo: qué pintada de la autopista lleva. */
  paint: number;
  camera: CameraImage | null;
  /** El `data-taken` de la cámara al grabarla: cuándo se tomó la imagen que se veía. */
  taken: number;
}

/** Los trozos que el codificador de verdad entrega sin que se conteste a ninguno. */
const MAX_UNANSWERED_CHUNKS = 4;

/** Un vídeo que apunta lo que recibe. Como el de verdad, al cerrarlo no admite nada más. */
export interface FakeRecording {
  options: RecordingOptions;
  images: FakeImage[];
  sounds: { seconds: number; samples: number[] }[];
  /** Las posiciones de los trozos que la app ya ha escrito. */
  written: number[];
  /** Con qué final se ha cerrado, una vez por cada llamada. */
  ends: number[];
  /** Entrega un trozo. Como el de verdad, si hay 4 sin respuesta espera a que se conteste a alguno. */
  deliver(position: number): Promise<void>;
}

/** El codificador. `finishing` es lo que hace un vídeo al cerrarse; por defecto, entregar un trozo. */
export function createFakeEncoding(
  finishing: (recording: FakeRecording) => Promise<void> = async ({ options }) =>
    options.onChunk(0, new Uint8Array([1, 2, 3])),
) {
  const recordings: FakeRecording[] = [];
  const encoding: VideoEncoding = {
    start(options) {
      let unanswered = 0;
      const waiting: (() => void)[] = [];
      function deliverWaiting(): void {
        while (waiting.length > 0 && unanswered < MAX_UNANSWERED_CHUNKS) waiting.shift()!();
      }
      const recording: FakeRecording = {
        options,
        images: [],
        sounds: [],
        written: [],
        ends: [],
        deliver: (position) =>
          new Promise((resolve) => {
            waiting.push(() => {
              unanswered++;
              options.onChunk(position, new Uint8Array([1, 2, 3]));
              resolve();
            });
            deliverWaiting();
          }),
      };
      recordings.push(recording);
      const isOpen = () => recording.ends.length === 0;
      return {
        width: 1920,
        height: 1080,
        addImage(seconds, highway, camera) {
          if (!isOpen()) return;
          const paint = Number(highway.dataset.paint);
          recording.images.push({ seconds, highway, paint, camera, taken: Number(camera?.video.dataset.taken) });
        },
        addSound(seconds, samples) {
          if (isOpen() && samples.length > 0) recording.sounds.push({ seconds, samples: [...samples] });
        },
        written(position) {
          recording.written.push(position);
          unanswered = Math.max(unanswered - 1, 0);
          deliverWaiting();
        },
        finish(end) {
          recording.ends.push(end);
          return finishing(recording);
        },
      };
    },
  };
  return { encoding, recordings };
}

/** La frecuencia del vídeo, en hercios. */
const SAMPLE_RATE = 48000;
/** Para poder contarlas, los tests dan una muestra por milisegundo, que en el vídeo son 48 iguales. */
const REPEATS = SAMPLE_RATE / 1000;

/**
 * El sonido del vídeo, en estéreo intercalado, con una muestra por milisegundo. Comprueba que cada trozo empieza donde
 * acabó el anterior y que no falta ni sobra ninguna de las 48 de cada milisegundo.
 */
export function soundOf({ sounds }: FakeRecording): number[] {
  const joined: number[] = [];
  for (const { seconds, samples } of sounds) {
    expect(seconds * SAMPLE_RATE).toBeCloseTo(joined.length / 2, 2);
    for (const sample of samples) joined.push(sample);
  }
  const step = REPEATS * 2;
  const misplaced = joined.findIndex((sample, index) => sample !== joined[index - (index % step) + (index % 2)]);
  expect(misplaced).toBe(-1);
  return joined.filter((_, index) => index % step < 2);
}

/** `samples`, en estéreo intercalado, con una muestra por milisegundo. */
export function soundEvent(seconds: number, samples: number[], sampleRate = SAMPLE_RATE): VideoEvent {
  const repeated = new Float32Array(samples.length * REPEATS);
  for (let index = 0; index < repeated.length; index++) {
    repeated[index] = samples[Math.floor(index / 2 / REPEATS) * 2 + (index % 2)]!;
  }
  return { type: 'sound', seconds, sampleRate, data: Buffer.from(repeated.buffer).toString('base64') };
}

/** jsdom no dibuja: aquí, copiar un lienzo en otro copia su `data-paint`. Se quita con `vi.restoreAllMocks`. */
export function fakeCanvasCopies(): void {
  const getContext = function (this: HTMLCanvasElement) {
    return {
      canvas: this,
      clearRect: () => {},
      fillRect: () => {},
      drawImage: (source: HTMLElement) => void (this.dataset.paint = source.dataset.paint),
    };
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    getContext as unknown as HTMLCanvasElement['getContext'],
  );
}

type FailureReason = Extract<VideoEvent, { type: 'failed' }>['reason'];

/** La app al otro lado del puente. Con `replies`, contesta que ha escrito cada trozo y que el vídeo está listo. */
export function createFakeVideoApp({ replies = false } = {}) {
  const commands: VideoCommand[] = [];
  const listeners: ((event: VideoEvent) => void)[] = [];
  const emit = (event: VideoEvent) => listeners.forEach((listener) => listener(event));

  let failure: { at: 'start' | 'write'; reason: FailureReason } | null = null;
  /** La grabación que ha fallado y si no ha llegado a empezar: entonces ya no se contesta a nada suyo. */
  let failed: { id: number; neverStarted: boolean } | null = null;

  function reply(command: VideoCommand): void {
    if (!('id' in command)) return;
    const { id } = command;
    if (failed?.id === id && failed.neverStarted) return;
    if (failure && command.type === failure.at) {
      // Avisa una sola vez, y de lo que no se ha escrito no dice nada más.
      if (failed?.id === id) return;
      failed = { id, neverStarted: failure.at === 'start' };
      emit({ type: 'failed', id, reason: failure.reason });
      return;
    }
    if (command.type === 'write') emit({ type: 'written', id: command.id, position: command.position });
    if (command.type === 'finish') emit({ type: 'ready', id: command.id, url: `http://127.0.0.1:1/${command.id}` });
  }

  const bridge: VideoBridge = {
    onEvent: (listener) => void listeners.push(listener),
    send(command) {
      commands.push(command);
      // Como en la app, la respuesta nunca llega dentro de la propia llamada.
      if (replies) queueMicrotask(() => reply(command));
    },
  };

  return {
    bridge,
    commands,
    emit,
    /** Desde ahora no puede empezar ningún vídeo, o escribir ningún trozo. Con `null`, vuelve a poder. */
    failWith: (newFailure: typeof failure) => void (failure = newFailure),
    /** Las órdenes de ese tipo, en orden. */
    sent: <T extends VideoCommand['type']>(type: T) =>
      commands.filter((command): command is Extract<VideoCommand, { type: T }> => command.type === type),
  };
}

/** Deja que termine todo lo que ya tiene respuesta. No pasa el tiempo ni se pinta nada. */
export async function flush(): Promise<void> {
  for (let turn = 0; turn < 50; turn++) await Promise.resolve();
}
