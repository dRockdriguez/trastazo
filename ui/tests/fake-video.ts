import { expect } from 'vitest';
import type { VideoBridge, VideoCommand, VideoEvent } from '../src/video-bridge';
import type { CameraImage, RecordingOptions, VideoEncoding } from '../src/video-encoder';

interface FakeImage {
  seconds: number;
  highway: HTMLCanvasElement;
  /** Cuántas veces se había pintado la autopista al copiarla. Lo apunta la autopista falsa en su lienzo. */
  paint: number;
  camera: CameraImage | null;
}

/** Un vídeo que apunta lo que recibe. Como el de verdad, al cerrarlo no admite nada más. */
export interface FakeRecording {
  options: RecordingOptions;
  images: FakeImage[];
  sounds: { seconds: number; samples: number[] }[];
  /** Las posiciones de los trozos que la app ya ha escrito. */
  written: number[];
  /** Con qué final se ha cerrado, una vez por cada llamada. */
  ends: number[];
}

/** El codificador. `finishing` es lo que hace un vídeo al cerrarse; por defecto, entregar un trozo. */
export function createFakeEncoding(
  finishing: (recording: FakeRecording) => Promise<void> = async ({ options }) =>
    options.onChunk(0, new Uint8Array([1, 2, 3])),
) {
  const recordings: FakeRecording[] = [];
  const encoding: VideoEncoding = {
    start(options) {
      const recording: FakeRecording = { options, images: [], sounds: [], written: [], ends: [] };
      recordings.push(recording);
      const isOpen = () => recording.ends.length === 0;
      return {
        width: 1920,
        height: 1080,
        addImage(seconds, highway, camera) {
          if (isOpen()) recording.images.push({ seconds, highway, paint: Number(highway.dataset.paint), camera });
        },
        addSound(seconds, samples) {
          if (isOpen() && samples.length > 0) recording.sounds.push({ seconds, samples: [...samples] });
        },
        written: (position) => void recording.written.push(position),
        finish(end) {
          recording.ends.push(end);
          return finishing(recording);
        },
      };
    },
  };
  return { encoding, recordings };
}

/** El sonido del vídeo, en estéreo intercalado. Comprueba que cada trozo empieza donde acabó el anterior. */
export function soundOf({ options, sounds }: FakeRecording): number[] {
  const joined: number[] = [];
  for (const { seconds, samples } of sounds) {
    expect(seconds * options.sampleRate).toBeCloseTo(joined.length / 2, 2);
    for (const sample of samples) joined.push(sample);
  }
  return joined;
}

export const soundEvent = (seconds: number, samples: number[], sampleRate: number): VideoEvent => ({
  type: 'sound',
  seconds,
  sampleRate,
  data: Buffer.from(new Float32Array(samples).buffer).toString('base64'),
});

/** La app al otro lado del puente. Con `replies`, contesta que ha escrito cada trozo y que el vídeo está listo. */
export function createFakeVideoApp({ replies = false } = {}) {
  const commands: VideoCommand[] = [];
  const listeners: ((event: VideoEvent) => void)[] = [];
  const emit = (event: VideoEvent) => listeners.forEach((listener) => listener(event));

  function reply(command: VideoCommand): void {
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
    /** Las órdenes de ese tipo, en orden. */
    sent: <T extends VideoCommand['type']>(type: T) =>
      commands.filter((command): command is Extract<VideoCommand, { type: T }> => command.type === type),
  };
}

/** Deja que termine todo lo que ya tiene respuesta. No pasa el tiempo ni se pinta nada. */
export async function flush(): Promise<void> {
  for (let turn = 0; turn < 50; turn++) await Promise.resolve();
}
