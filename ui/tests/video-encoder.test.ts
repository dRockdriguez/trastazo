import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { canRecord, fitInside, prepare, videoSize, type EncoderLoaders } from '../src/video-encoder';

/** Lo que se ha cargado de verdad con `import()`, sin pasar por los cargadores falsos. */
const imported = vi.hoisted((): string[] => []);
vi.mock('mediabunny', () => {
  imported.push('mediabunny');
  return createFakeLibrary().library;
});
vi.mock('@mediabunny/aac-encoder', () => {
  imported.push('aac-encoder');
  return { registerAacEncoder() {} };
});

const MEGABYTE = 1 << 20;

/** Algo pintado en un lienzo. `image` es `null` si es un color liso o se ha borrado. */
interface Paint {
  image: unknown;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** jsdom no pinta: se apunta lo pintado en cada lienzo, en orden. */
const painted = new WeakMap<HTMLCanvasElement, Paint[]>();

function createFakeContext(canvas: HTMLCanvasElement) {
  const paints: Paint[] = [];
  painted.set(canvas, paints);
  const fill = (x: number, y: number, width: number, height: number) =>
    void paints.push({ image: null, x, y, width, height });
  return {
    canvas,
    fillStyle: '#000',
    fillRect: fill,
    clearRect: fill,
    drawImage(image: unknown, ...numbers: number[]) {
      // Con recorte de la imagen de origen, el destino son los cuatro últimos.
      const [x, y, width, height] = numbers.slice(-4) as [number, number, number, number];
      paints.push({ image, x, y, width, height });
    },
  };
}

/** Una imagen que ha llegado al codificador. */
interface EncodedImage {
  seconds: number;
  duration: number;
  width: number;
  height: number;
  paints: Paint[];
}

interface EncodedSound {
  format: string;
  numberOfChannels: number;
  sampleRate: number;
  timestamp: number;
  samples: number[];
}

interface FileChunk {
  type: 'write';
  position: number;
  data: Uint8Array<ArrayBuffer>;
}

/** Lo que se ve en un punto de la imagen: lo último que se pintó encima. */
const seenAt = ({ paints }: EncodedImage, x: number, y: number) =>
  [...paints].reverse().find((paint) => x >= paint.x && x < paint.x + paint.width && y >= paint.y && y < paint.y + paint.height)
    ?.image ?? null;

/** Un Mediabunny que apunta lo que recibe. `system` es lo que sabe codificar el sistema. */
function createFakeLibrary(system: { h264?: boolean; aac?: boolean } = {}) {
  const { h264 = true, aac = true } = system;
  const images: EncodedImage[] = [];
  const sounds: EncodedSound[] = [];
  const outputs: FakeOutput[] = [];
  /** Con `true`, el codificador no acaba con lo que recibe hasta llamar a `finishOldest`. */
  const slow = { images: false, sounds: false };
  const waiting: (() => void)[] = [];
  /** Con un error, el codificador falla con todo lo que recibe y con lo que tenía en espera. */
  const broken: { error: Error | null } = { error: null };
  const encode = async (isSlow: boolean) => {
    if (isSlow) await new Promise<void>((resolve) => waiting.push(resolve));
    if (broken.error) throw broken.error;
  };

  class FakeSource {
    output: FakeOutput | null = null;
    frameRate: number | undefined;
    readonly codec: string;
    constructor(config: { codec: string }) {
      this.codec = config.codec;
    }
    checkOpen() {
      if (this.output?.state !== 'started') throw new Error('El archivo no está abierto');
    }
  }

  class CanvasSource extends FakeSource {
    readonly canvas: HTMLCanvasElement;
    constructor(canvas: HTMLCanvasElement, config: { codec: string }) {
      super(config);
      this.canvas = canvas;
    }
    async add(seconds: number, duration = 0) {
      this.checkOpen();
      const { width, height } = this.canvas;
      // El de verdad, si sabe cuántas van por segundo, lleva cada una a la hora que le tocaría a ese ritmo.
      const written = this.frameRate ? Math.round(seconds * this.frameRate) / this.frameRate : seconds;
      images.push({ seconds: written, duration, width, height, paints: [...(painted.get(this.canvas) ?? [])] });
      await encode(slow.images);
    }
  }

  class AudioSample {
    readonly sound: EncodedSound;
    readonly numberOfFrames: number;
    constructor(init: Omit<EncodedSound, 'samples'> & { data: ArrayBuffer | ArrayBufferView }) {
      const { data, format, numberOfChannels, sampleRate, timestamp } = init;
      const bytes = ArrayBuffer.isView(data)
        ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
        : new Uint8Array(data);
      const samples = [...new Float32Array(bytes.slice().buffer)];
      this.sound = { format, numberOfChannels, sampleRate, timestamp, samples };
      this.numberOfFrames = samples.length / numberOfChannels;
    }
    close() {}
  }

  class AudioSampleSource extends FakeSource {
    async add(sample: AudioSample) {
      this.checkOpen();
      sounds.push(sample.sound);
      await encode(slow.sounds);
    }
  }

  class Mp4OutputFormat {
    readonly options: { fastStart?: unknown };
    constructor(options: { fastStart?: unknown } = {}) {
      this.options = options;
    }
  }

  class StreamTarget {
    readonly writable: WritableStream<FileChunk>;
    readonly options: { chunked?: boolean; chunkSize?: number };
    constructor(writable: WritableStream<FileChunk>, options: { chunked?: boolean; chunkSize?: number } = {}) {
      this.writable = writable;
      this.options = options;
    }
  }

  class FakeOutput {
    state: 'pending' | 'started' | 'canceled' | 'finalizing' | 'finalized' = 'pending';
    readonly format: Mp4OutputFormat;
    readonly target: StreamTarget;
    readonly codecs: string[] = [];
    /** Lo que se escribe al cerrar el archivo. */
    closing: FileChunk[] = [];
    private writer: WritableStreamDefaultWriter<FileChunk> | null = null;
    constructor({ format, target }: { format: Mp4OutputFormat; target: StreamTarget }) {
      this.format = format;
      this.target = target;
      outputs.push(this);
    }
    addVideoTrack(source: FakeSource, metadata: { frameRate?: number } = {}) {
      source.frameRate = metadata.frameRate;
      this.addTrack(source);
    }
    addAudioTrack(source: FakeSource) {
      this.addTrack(source);
    }
    // Como el de verdad: admite imágenes y sonido desde que se le llama, sin esperar a que acabe.
    async start() {
      this.state = 'started';
      this.writer = this.target.writable.getWriter();
    }
    write(chunk: FileChunk) {
      this.writer!.write(chunk).catch(() => {});
    }
    async finalize() {
      this.state = 'finalizing';
      for (const chunk of this.closing) this.write(chunk);
      await this.writer!.close();
      this.state = 'finalized';
    }
    async cancel() {
      this.state = 'canceled';
    }
    private addTrack(source: FakeSource) {
      source.output = this;
      this.codecs.push(source.codec);
    }
  }

  const library = {
    AudioSample,
    AudioSampleSource,
    CanvasSource,
    Mp4OutputFormat,
    Output: FakeOutput,
    StreamTarget,
    canEncodeVideo: async (codec: string) => codec === 'avc' && h264,
    canEncodeAudio: async (codec: string) => codec === 'aac' && aac,
  };
  return { library, images, sounds, outputs, slow, broken, finishOldest: () => waiting.shift()?.() };
}

/** Prepara la codificación con un Mediabunny falso. */
function setUp(system?: { h264?: boolean; aac?: boolean }) {
  const fake = createFakeLibrary(system);
  const loads: string[] = [];
  const loaders = {
    mediabunny: async () => {
      loads.push('mediabunny');
      return fake.library;
    },
    aacEncoder: async () => {
      loads.push('aac-encoder');
      return { registerAacEncoder: () => void loads.push('registerAacEncoder') };
    },
  } as unknown as EncoderLoaders;
  return { ...fake, loads, prepare: () => prepare(loaders) };
}

function createHighway(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/** Empieza una grabación con la autopista a 2000 por 1000, que en el vídeo son 1920 por 960. */
async function startRecording() {
  const setup = setUp();
  const encoder = await setup.prepare();
  const highway = createHighway(2000, 1000);
  const chunks: { position: number; data: number[] }[] = [];
  const errors: unknown[] = [];
  const cancellation = new AbortController();
  const recording = encoder.start({
    highway,
    onChunk: (position, data) => void chunks.push({ position, data: [...data] }),
    onError: (error) => void errors.push(error),
    signal: cancellation.signal,
  });
  const cancel = () => cancellation.abort();
  return { ...setup, highway, chunks, errors, recording, cancel, output: setup.outputs[0]! };
}

/** Deja que acaben las promesas pendientes. No espera ningún tiempo. */
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

/** Trozos pequeños, cada uno con su número dentro. */
const fileChunks = (count: number): FileChunk[] =>
  Array.from({ length: count }, (_, index) => ({
    type: 'write',
    position: index * MEGABYTE,
    data: new Uint8Array([index, index + 100]),
  }));
const positions = (count: number) => fileChunks(count).map(({ position }) => position);

beforeEach(() => {
  const contexts = new WeakMap<HTMLCanvasElement, unknown>();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    if (!contexts.has(this)) contexts.set(this, createFakeContext(this));
    return contexts.get(this) as never;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Sistema que no puede grabar', () => {
  it('macOS antiguo: sin VideoEncoder no se puede grabar, con él sí, y saberlo no carga Mediabunny', () => {
    vi.stubGlobal('VideoEncoder', undefined);
    expect(canRecord()).toBe(false);
    vi.stubGlobal('VideoEncoder', class {});
    expect(canRecord()).toBe(true);

    expect(imported).toEqual([]);
  });

  it('sin H.264 en el sistema, preparar falla', async () => {
    await expect(setUp({ h264: false }).prepare()).rejects.toThrow(/H\.264/);
  });
});

describe('Preparar la codificación', () => {
  it('carga Mediabunny al preparar, y no el AAC propio si el sistema tiene el suyo', async () => {
    await prepare();

    expect(imported).toEqual(['mediabunny']);
  });

  it('con AAC en el sistema, usa el del sistema', async () => {
    const { loads, prepare: prepareFake } = setUp({ aac: true });
    await prepareFake();

    expect(loads).toEqual(['mediabunny']);
  });

  it('sin AAC en el sistema, carga el propio y lo activa', async () => {
    const { loads, prepare: prepareFake } = setUp({ aac: false });
    await prepareFake();

    expect(loads).toEqual(['mediabunny', 'aac-encoder', 'registerAacEncoder']);
  });
});

describe('Tamaño del vídeo', () => {
  it.each([
    ['más ancha que alta', 2000, 1000, 1920, 960],
    ['más pequeña que el vídeo', 800, 400, 1920, 960],
    ['más alta que ancha', 1000, 2000, 960, 1920],
    ['cuadrada', 700, 700, 1920, 1920],
  ])('Formato: con la autopista %s, el lado mayor mide 1920', (_, width, height, videoWidth, videoHeight) => {
    expect(videoSize(width, height)).toEqual({ width: videoWidth, height: videoHeight });
  });

  it.each([
    [1437, 811],
    [1000, 333],
    [811, 1437],
    [2559, 1301],
  ])('con %i por %i, las medidas son pares y apenas cambia la proporción', (width, height) => {
    const size = videoSize(width, height);

    expect(Math.max(size.width, size.height)).toBe(1920);
    expect([size.width % 2, size.height % 2]).toEqual([0, 0]);
    const scale = 1920 / Math.max(width, height);
    expect(Math.abs(size.width - width * scale)).toBeLessThan(2);
    expect(Math.abs(size.height - height * scale)).toBeLessThan(2);
  });
});

describe('Encajar la autopista en el vídeo', () => {
  const VIDEO = { width: 1920, height: 960 };

  it.each([
    ['con la misma proporción, lo llena', { width: 1000, height: 500 }, { x: 0, y: 0, width: 1920, height: 960 }],
    ['más alta, con bandas a los lados', { width: 1000, height: 1000 }, { x: 480, y: 0, width: 960, height: 960 }],
    ['más ancha, con bandas arriba y abajo', { width: 4000, height: 1000 }, { x: 0, y: 240, width: 1920, height: 480 }],
  ])('Cambiar el tamaño de la ventana: %s', (_, highway, expected) => {
    expect(fitInside(highway, VIDEO)).toEqual(expected);
  });
});

describe('Qué se ve en el vídeo', () => {
  it('Formato: un MP4 con H.264 y AAC, que sale en trozos de 1 MB mientras se graba', async () => {
    const { library, output } = await startRecording();

    expect(output.format).toBeInstanceOf(library.Mp4OutputFormat);
    expect([...output.codecs].sort()).toEqual(['aac', 'avc']);
    // Con otro valor, Mediabunny guarda el vídeo entero en memoria hasta el final.
    expect(output.format.options.fastStart).toBe(false);
    expect(output.target.options).toMatchObject({ chunked: true, chunkSize: MEGABYTE });
  });

  it('Formato: cada imagen lleva su hora, la autopista y la cámara encima, en su rectángulo', async () => {
    const { recording, highway, images } = await startRecording();
    const video = document.createElement('video');
    expect(recording).toMatchObject({ width: 1920, height: 960 });

    recording.addImage(0, highway, { video, rectangle: { x: 1400, y: 600, width: 460, height: 260 } });
    recording.addImage(0.021, highway, { video, rectangle: { x: 20, y: 20, width: 460, height: 260 } });

    expect(images.map(({ seconds }) => seconds)).toEqual([0, 0.021]);
    const [first, second] = images as [EncodedImage, EncodedImage];
    expect(first).toMatchObject({ width: 1920, height: 960 });
    for (const [x, y] of [[1401, 601], [1859, 859]] as const) expect(seenAt(first, x, y)).toBe(video);
    for (const [x, y] of [[0, 0], [1919, 959], [1399, 700], [1861, 700]] as const) {
      expect(seenAt(first, x, y)).toBe(highway);
    }
    // Al moverlo no queda rastro en el sitio anterior.
    expect(seenAt(second, 21, 21)).toBe(video);
    expect(seenAt(second, 1500, 700)).toBe(highway);
  });

  it('la primera imagen va en el segundo 0, aunque se pinte un poco después', async () => {
    const { recording, highway, images } = await startRecording();

    recording.addImage(0.02, highway, null);
    recording.addImage(0.04, highway, null);

    expect(images.map(({ seconds }) => seconds)).toEqual([0, 0.04]);
  });

  it('cada imagen conserva su hora, sin llevarla a un ritmo fijo, y no se graba otra con la misma', async () => {
    const { recording, highway, images } = await startRecording();

    for (const seconds of [0, 0.0245, 0.0373, 0.0373, 0.0373001]) recording.addImage(seconds, highway, null);

    expect(images.map(({ seconds }) => seconds)).toEqual([0, 0.0245, 0.0373]);
  });

  it('sin cámara, solo se ve la autopista', async () => {
    const { recording, highway, images } = await startRecording();

    recording.addImage(0, highway, null);

    for (const [x, y] of [[0, 0], [960, 480], [1919, 959]] as const) expect(seenAt(images[0]!, x, y)).toBe(highway);
  });

  it('Cambiar el tamaño de la ventana: el vídeo conserva el suyo y la autopista sale entera, con bandas', async () => {
    const { recording, highway, images } = await startRecording();
    recording.addImage(0, highway, null);

    highway.width = 1000;
    recording.addImage(1, highway, null);

    const resized = images[1]!;
    expect(resized).toMatchObject({ width: 1920, height: 960 });
    expect(resized.paints.filter(({ image }) => image === highway).at(-1)).toMatchObject({ x: 480, y: 0, width: 960, height: 960 });
    // En las bandas no queda la imagen de antes.
    for (const x of [0, 479, 1440, 1919]) expect(seenAt(resized, x, 480)).toBeNull();
  });

  it('el tamaño es el de cada grabación, aunque solo se prepare una vez', async () => {
    const { prepare: prepareFake, images, loads } = setUp();
    const encoder = await prepareFake();
    const record = (highway: HTMLCanvasElement) => {
      const recording = encoder.start({ highway, onChunk() {} });
      recording.addImage(0, highway, null);
      return recording.finish(1 / 60);
    };

    await record(createHighway(2000, 1000));
    const firstImages = images.length;
    await record(createHighway(1000, 2000));

    expect(images[0]).toMatchObject({ width: 1920, height: 960 });
    expect(images[firstImages]).toMatchObject({ width: 960, height: 1920 });
    expect(loads).toEqual(['mediabunny']);
  });
});

describe('Codificador que no da abasto', () => {
  it('con más de 4 imágenes en espera se salta la siguiente, y al bajar de ahí vuelve a grabar', async () => {
    const { recording, highway, images, slow, finishOldest } = await startRecording();
    slow.images = true;
    const seconds = () => images.map((image) => image.seconds);

    for (let index = 0; index < 7; index++) recording.addImage(index, highway, null);
    await settle();
    expect(seconds()).toEqual([0, 1, 2, 3, 4]);

    finishOldest();
    await settle();
    recording.addImage(7, highway, null);
    recording.addImage(8, highway, null);
    expect(seconds()).toEqual([0, 1, 2, 3, 4, 7]);
  });
});

describe('Sonido del vídeo', () => {
  it('Igual que la salida: cada trozo llega en estéreo, con sus muestras y su hora', async () => {
    const { recording, sounds } = await startRecording();
    // Una parte de una memoria mayor, como al recortar un solape.
    const memory = new Float32Array([9, 9, 0.5, -0.5, 0.25, -0.25, 9, 9]);

    recording.addSound(0, memory.subarray(2, 6));
    recording.addSound(1.5, new Float32Array([1, -1]));
    await settle();

    const stereo = { format: 'f32', numberOfChannels: 2, sampleRate: 48000 };
    expect(sounds).toEqual([
      { ...stereo, timestamp: 0, samples: [0.5, -0.5, 0.25, -0.25] },
      { ...stereo, timestamp: 1.5, samples: [1, -1] },
    ]);
  });
});

describe('Terminar', () => {
  it('la última imagen dura hasta el final, también si con la ventana minimizada dejó de pintarse antes', async () => {
    const { recording, highway, images, output } = await startRecording();
    recording.addImage(0, highway, null);
    recording.addImage(1, highway, null);

    await recording.finish(3);

    const last = images.at(-1)!;
    expect(Math.abs(last.seconds + last.duration - 3)).toBeLessThanOrEqual(1 / 60);
    expect(seenAt(last, 960, 480)).toBe(highway);
    // Cada una va después de la anterior.
    const times = images.map(({ seconds }) => seconds);
    expect(times).toEqual([...new Set(times)].sort((a, b) => a - b));
    expect(output.state).toBe('finalized');
  });

  it.each([0, 1e-7, 0.002, 1 / 60, 1 / 60 + 1e-7, 0.02, 1 / 30])(
    'si acaba %f segundos después de la última imagen, no quedan dos a la misma hora ni acaba lejos',
    async (rest) => {
      const { recording, highway, images } = await startRecording();
      recording.addImage(0, highway, null);
      recording.addImage(1, highway, null);

      await recording.finish(1 + rest);

      const times = images.map(({ seconds }) => seconds);
      expect(Math.min(...times.slice(1).map((time, index) => time - times[index]!))).toBeGreaterThan(0.001);
      const last = images.at(-1)!;
      expect(Math.abs(last.seconds + last.duration - 1 - rest)).toBeLessThanOrEqual(1 / 60 + 1e-6);
    },
  );

  it('no se cierra hasta que se ha codificado el sonido que ya había llegado', async () => {
    const { recording, sounds, slow, finishOldest, output } = await startRecording();
    slow.sounds = true;
    for (let index = 0; index < 3; index++) recording.addSound(index, new Float32Array([index, index]));
    const finished = recording.finish(3);

    for (let index = 0; index < 3; index++) {
      await settle();
      expect(output.state).toBe('started');
      finishOldest();
    }
    await finished;

    expect(sounds.map(({ timestamp }) => timestamp)).toEqual([0, 1, 2]);
    expect(output.state).toBe('finalized');
  });
});

describe('Trozos del archivo', () => {
  it('no hay más de 4 sin respuesta: cada `written` deja salir el siguiente, en orden y con sus datos', async () => {
    const { recording, output, chunks } = await startRecording();
    const sent = () => chunks.map(({ position }) => position);
    for (const chunk of fileChunks(7)) output.write(chunk);
    await settle();
    expect(sent()).toEqual(positions(4));

    recording.written(0);
    await settle();
    expect(sent()).toEqual(positions(5));

    recording.written(MEGABYTE);
    recording.written(2 * MEGABYTE);
    await settle();
    expect(sent()).toEqual(positions(7));
    expect(chunks.map(({ data }) => data)).toEqual(fileChunks(7).map(({ data }) => [...data]));
  });

  it('no termina hasta haber entregado el último trozo', async () => {
    const { recording, output, chunks } = await startRecording();
    output.closing = fileChunks(6);
    let finished = false;
    const finishing = recording.finish(1).then(() => {
      finished = true;
    });
    await settle();
    expect(chunks).toHaveLength(4);
    expect(finished).toBe(false);

    for (const position of positions(6)) {
      recording.written(position);
      await settle();
    }
    await finishing;

    expect(chunks.map(({ position }) => position)).toEqual(positions(6));
  });
});

describe('Fallo del codificador a mitad', () => {
  it.each(['la imagen', 'el sonido'])('si falla con %s, avisa una sola vez, deja de grabar y suelta el codificador', async (kind) => {
    const { recording, highway, images, sounds, broken, errors, output } = await startRecording();
    const add = (seconds: number) => {
      if (kind === 'la imagen') recording.addImage(seconds, highway, null);
      else recording.addSound(seconds, new Float32Array(2));
    };
    add(0);
    await settle();
    expect(errors).toEqual([]);

    broken.error = new Error('El codificador se ha cerrado');
    add(1);
    add(2);
    await settle();
    expect(errors).toEqual([broken.error]);
    expect(output.state).toBe('canceled');

    const received = images.length + sounds.length;
    recording.addImage(3, highway, null);
    recording.addSound(3, new Float32Array(2));
    await recording.finish(4);
    expect(images.length + sounds.length).toBe(received);
    expect(errors).toHaveLength(1);
  });

  it('terminar no se queda esperando si el fallo llega mientras se cierra, con trozos sin respuesta', async () => {
    const { recording, highway, slow, broken, errors, output, chunks, finishOldest } = await startRecording();
    slow.images = true;
    recording.addImage(0, highway, null);
    output.closing = fileChunks(6);
    const finishing = recording.finish(2);
    await settle();
    expect(output.state).toBe('finalizing');

    broken.error = new Error('El codificador se ha cerrado');
    finishOldest();
    await finishing;
    await settle();

    expect(errors).toEqual([broken.error]);
    expect(chunks).toHaveLength(4);
  });
});

describe('Cancelar una grabación', () => {
  it('suelta el codificador, no entrega nada más y no avisa de ningún fallo, aunque haya trozos sin respuesta', async () => {
    const { recording, highway, images, sounds, output, chunks, errors, cancel } = await startRecording();
    recording.addImage(0, highway, null);
    for (const chunk of fileChunks(6)) output.write(chunk);
    await settle();

    cancel();
    recording.addImage(1, highway, null);
    recording.addSound(1, new Float32Array(2));
    await recording.finish(2);
    await settle();

    expect(output.state).toBe('canceled');
    expect(images).toHaveLength(1);
    expect(sounds).toEqual([]);
    expect(chunks).toHaveLength(4);
    expect(errors).toEqual([]);
  });

  it('con el archivo ya cerrado no hace nada', async () => {
    const { recording, highway, output, cancel } = await startRecording();
    recording.addImage(0, highway, null);
    await recording.finish(1);

    cancel();

    expect(output.state).toBe('finalized');
  });
});

describe('Licencias', () => {
  const UI = join(import.meta.dirname, '..');
  let dist: string;
  beforeEach(() => {
    dist = mkdtempSync(join(tmpdir(), 'trastazo-dist-'));
  });
  afterEach(() => rmSync(dist, { recursive: true, force: true }));

  it('la página compilada lleva las de Mediabunny, su codificador AAC y FFmpeg', { timeout: 60_000 }, () => {
    execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', dist, '--emptyOutDir'], {
      cwd: UI,
      env: { ...process.env, NODE_ENV: 'production' },
      stdio: 'pipe',
    });
    const built = readdirSync(dist, { recursive: true, encoding: 'utf8' })
      .map((file) => join(dist, file))
      .filter((file) => statSync(file).isFile())
      .map((file) => readFileSync(file, 'utf8'));

    const missing = [
      'mediabunny/LICENSE',
      '@mediabunny/aac-encoder/LICENSE',
      '@mediabunny/aac-encoder/licenses/ffmpeg/LICENSE.md',
      '@mediabunny/aac-encoder/licenses/ffmpeg/COPYING.LGPLv2.1',
    ].filter((file) => {
      const license = readFileSync(join(UI, 'node_modules', file), 'utf8').trim();
      return !built.some((content) => content.includes(license));
    });
    expect(missing).toEqual([]);
  });
});
