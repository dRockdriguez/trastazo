import { describe, expect, it } from 'vitest';
import type { Rectangle } from '../src/camera-frame';
import { createRecorder } from '../src/recorder';
import { createFakeEncoding, createFakeVideoApp, flush, soundEvent, soundOf, type FakeRecording } from './fake-video';

/** La hora del motor al pulsar «Reproducir». Todo va en segundos. */
const FROM = 5000;
/** Pocas muestras por segundo, para poder contarlas. */
const RATE = 1000;

interface Options {
  /** Con `false`, las respuestas de la app las da el test. */
  replies?: boolean;
  finishing?: (recording: FakeRecording) => Promise<void>;
}

function setup({ replies = true, finishing }: Options = {}) {
  let now = FROM;
  let songEnd: number | null = null;
  let rectangle: Rectangle | null = { x: 1420, y: 780, width: 460, height: 260 };
  const frameCallbacks: (() => void)[] = [];
  const app = createFakeVideoApp({ replies });
  const { encoding, recordings } = createFakeEncoding(finishing);
  const highway = document.createElement('canvas');
  const video = document.createElement('video');
  const recorder = createRecorder({
    bridge: app.bridge,
    now: () => now,
    onEachFrame: (draw) => void frameCallbacks.push(draw),
    camera: { video, rectangleIn: (width, height) => (width === 1920 && height === 1080 ? rectangle : null) },
  });

  /** Un fotograma a esa hora del vídeo. Sin `painted`, la autopista no está a la vista. */
  function frame(seconds: number, painted = true): void {
    now = FROM + seconds;
    for (const draw of frameCallbacks) draw();
    if (painted) recorder.addImage(highway);
  }

  return {
    app,
    recorder,
    recordings,
    highway,
    video,
    frame,
    start: () => recorder.start({ encoding, highway, songEnd: () => songEnd }),
    /** Pasa el tiempo sin que se pinte nada, como con la ventana minimizada. */
    setTime: (seconds: number) => void (now = FROM + seconds),
    /** La orden de pausar toma efecto a esa hora del vídeo. */
    pauseAt: (seconds: number) => recorder.stop(FROM + seconds),
    endSongAt: (seconds: number) => void (songEnd = FROM + seconds),
    moveCamera: (place: Rectangle | null) => void (rectangle = place),
    /** Llega un trozo de sonido que empieza a oírse a esa hora del vídeo. */
    hear: (seconds: number, samples: number[], rate = RATE) =>
      app.emit(soundEvent(FROM + seconds, samples, rate)),
  };
}

/** Estéreo intercalado: por la izquierda, `first`, `first + 1`...; por la derecha, lo mismo en negativo. */
const numbered = (first: number, count: number) =>
  Array.from({ length: count }, (_, index) => [first + index, -first - index]).flat();
const silence = (count: number) => Array.from({ length: count * 2 }, () => 0);

describe('Cuándo empieza y termina: órdenes a la app', () => {
  it('al empezar manda `start` con la hora a la que se pulsó «Reproducir» y cuenta el tiempo grabado', () => {
    const { app, recorder, start, setTime } = setup();
    expect(recorder.state).toBe('idle');
    expect(app.commands).toEqual([]);

    start();

    expect(app.commands).toEqual([{ type: 'start', id: expect.any(Number), from: FROM }]);
    expect(recorder.state).toBe('recording');
    setTime(65.2);
    expect(recorder.seconds).toBeCloseTo(65.2, 6);
  });

  it('cada grabación lleva un id nuevo y su propia hora', async () => {
    const { app, recorder, start, setTime, pauseAt, hear } = setup();
    start();
    pauseAt(0);
    setTime(1);
    hear(0, numbered(1, 1000));
    await flush();
    expect(recorder.state).toBe('idle');

    start();

    const [first, second] = app.sent('start');
    expect(first!.from).toBe(FROM);
    expect(second!.from).toBe(FROM + 1);
    expect(second!.id).not.toBe(first!.id);
  });

  it('Pausar: el sonido llega hasta la última imagen y `finish` se manda solo cuando todo está escrito', async () => {
    let deliverLast = () => {};
    const { app, recorder, recordings, start, frame, pauseAt, hear } = setup({
      replies: false,
      finishing: ({ options }) =>
        new Promise((resolve) => {
          deliverLast = () => {
            options.onChunk(3, new Uint8Array([4]));
            resolve();
          };
        }),
    });
    start();
    const { id } = app.sent('start')[0]!;
    hear(0, numbered(1, 500));
    frame(0.5);
    recordings[0]!.options.onChunk(0, new Uint8Array([1, 2, 3]));
    pauseAt(0.5);
    frame(0.51);
    hear(0.5, numbered(501, 200));
    frame(0.6);
    await flush();

    // 20 ms más, que es lo que tarda en apagarse el sonido.
    expect(recordings[0]!.ends).toEqual([expect.closeTo(0.52, 6)]);
    expect(soundOf(recordings[0]!)).toEqual(numbered(1, 520));
    expect(recorder.state).toBe('closing');
    app.emit({ type: 'written', id, position: 0 });
    await flush();
    expect(app.sent('finish')).toEqual([]);

    deliverLast();
    await flush();
    expect(app.sent('write').map(({ position }) => position)).toEqual([0, 3]);
    expect(app.sent('finish')).toEqual([]);

    app.emit({ type: 'written', id, position: 3 });
    await flush();
    expect(app.sent('finish')).toEqual([{ type: 'finish', id }]);
    expect(app.sent('discard')).toEqual([]);
  });

  it('hay un vídeo listo cuando lo dice la app, y solo con el id de esta grabación', async () => {
    const { app, recorder, start, frame, pauseAt, hear } = setup({ replies: false, finishing: async () => {} });
    start();
    const { id } = app.sent('start')[0]!;
    hear(0, numbered(1, 1000));
    frame(0.5);
    pauseAt(0.5);
    frame(0.6);
    await flush();
    expect(app.sent('finish')).toHaveLength(1);

    app.emit({ type: 'ready', id: id + 1, url: 'http://127.0.0.1:1/otro' });
    expect(recorder.state).toBe('closing');
    expect(recorder.video).toBeNull();

    app.emit({ type: 'ready', id, url: 'http://127.0.0.1:1/este' });
    expect(recorder.state).toBe('ready');
    expect(recorder.video).toEqual({ id, url: 'http://127.0.0.1:1/este' });
  });

  it('lo que se pinta entre pulsar «Pausar» y que la canción se pare también se graba, y lo de después no', async () => {
    const { recordings, start, frame, pauseAt, hear } = setup();
    start();
    hear(0, numbered(1, 550));
    frame(0.5);
    pauseAt(0.6);
    // El sonido llega antes de oírse.
    hear(0.55, numbered(551, 450));
    frame(0.55);
    frame(0.61);
    await flush();
    expect(recordings[0]!.ends).toEqual([]);

    frame(0.7);
    frame(0.8);
    await flush();

    const times = recordings[0]!.images.map(({ seconds }) => seconds);
    expect(times).toEqual([0.5, 0.55, 0.61].map((seconds) => expect.closeTo(seconds, 6)));
    expect(recordings[0]!.ends).toEqual([expect.closeTo(0.62, 6)]);
    expect(soundOf(recordings[0]!)).toEqual(numbered(1, 620));
  });

  it('Final de la canción, minimizada: sin pintar nada, termina en su último instante al llegar el sonido', async () => {
    const { app, recorder, recordings, start, frame, setTime, endSongAt, hear } = setup();
    endSongAt(2);
    start();
    hear(0, numbered(1, 1000));
    frame(1);
    setTime(1.9);
    hear(1, numbered(1001, 900));
    await flush();
    expect(recorder.state).toBe('recording');

    setTime(2.4);
    hear(1.9, numbered(1901, 500));
    await flush();

    expect(recordings[0]!.ends).toEqual([expect.closeTo(2, 6)]);
    expect(soundOf(recordings[0]!)).toEqual(numbered(1, 2000));
    expect(app.sent('finish')).toHaveLength(1);
    expect(recorder.state).toBe('ready');
  });

  it('si acaba antes de la primera imagen, no deja vídeo', async () => {
    const { app, recorder, start, frame, setTime, pauseAt, hear } = setup();
    start();
    const { id } = app.sent('start')[0]!;
    pauseAt(0);
    setTime(0.3);
    hear(0, numbered(1, 300));
    frame(0.4);
    frame(1);
    await flush();

    expect(app.sent('discard')).toEqual([{ type: 'discard', id }]);
    expect(app.sent('finish')).toEqual([]);
    expect(recorder.state).toBe('idle');
    expect(recorder.video).toBeNull();
  });
});

describe('Qué se ve en el vídeo', () => {
  it('cada imagen lleva el lienzo de la autopista, la cámara y su hora desde que se pulsó «Reproducir»', () => {
    const { recordings, highway, video, start, frame, hear } = setup();
    start();
    hear(0, numbered(1, 100));

    frame(0.1);
    frame(0.2);

    expect(recordings).toHaveLength(1);
    expect(recordings[0]!.options.highway).toBe(highway);
    const rectangle = { x: 1420, y: 780, width: 460, height: 260 };
    expect(recordings[0]!.images).toEqual(
      [0.1, 0.2].map((seconds) => expect.objectContaining({ seconds: expect.closeTo(seconds, 6), camera: { video, rectangle } })),
    );
    for (const image of recordings[0]!.images) expect(image.highway).toBe(highway);
  });

  it('Cambiarlo mientras graba: la cámara sale en la primera esquina hasta entonces y después en la otra', () => {
    const { recordings, start, frame, hear, moveCamera } = setup();
    const other = { x: 40, y: 40, width: 460, height: 260 };
    start();
    hear(0, numbered(1, 100));

    frame(4.9);
    moveCamera(other);
    frame(5);
    moveCamera(null);
    frame(5.1);

    expect(recordings[0]!.images.map(({ camera }) => camera?.rectangle.x ?? null)).toEqual([1420, 40, null]);
  });

  it('Pantallas más rápidas: a 144, un segundo da 60 imágenes, con una de margen', () => {
    const { recordings, start, frame, hear } = setup();
    start();
    hear(0, numbered(1, 10));

    for (let index = 1; index <= 144; index++) frame(index / 144);

    expect(recordings[0]!.images.length).toBeGreaterThanOrEqual(58);
    expect(recordings[0]!.images.length).toBeLessThanOrEqual(61);
  });

  it('sin grabar, lo que se pinta no crea ningún vídeo', async () => {
    const { app, recordings, frame, hear } = setup();

    frame(1);
    hear(1, numbered(1, 100));
    frame(2);
    await flush();

    expect(recordings).toEqual([]);
    expect(app.commands).toEqual([]);
  });
});

describe('Trozos del archivo', () => {
  function startRecording() {
    const context = setup({ replies: false });
    context.start();
    context.hear(0, numbered(1, 100));
    context.frame(0.1);
    return { ...context, id: context.app.sent('start')[0]!.id, recording: context.recordings[0]! };
  }

  it('cada trozo sale como `write`, en base64 y con su posición, también si es de 1 MB', () => {
    const { app, id, recording } = startRecording();
    const small = new Uint8Array([0, 1, 2, 253, 254, 255, 16]);
    const large = Uint8Array.from({ length: 1 << 20 }, (_, index) => (index * 7) % 256);

    recording.options.onChunk(0, large);
    recording.options.onChunk(5_000_000_000, small);

    const [first, second] = app.sent('write');
    expect(first).toMatchObject({ id, position: 0 });
    // Sin `toEqual`, que con un texto tan largo tardaría mucho en enseñar la diferencia.
    expect(first!.data === Buffer.from(large).toString('base64')).toBe(true);
    expect(second).toEqual({ type: 'write', id, position: 5_000_000_000, data: 'AAEC/f7/EA==' });
  });

  it('`written` llega al codificador, salvo si es de otra grabación', () => {
    const { app, id, recording } = startRecording();
    recording.options.onChunk(0, new Uint8Array([1]));
    recording.options.onChunk(1, new Uint8Array([2]));

    app.emit({ type: 'written', id: id + 1, position: 0 });
    expect(recording.written).toEqual([]);

    app.emit({ type: 'written', id, position: 0 });
    app.emit({ type: 'written', id, position: 1 });
    expect(recording.written).toEqual([0, 1]);
  });
});

describe('El mismo sonido que se oye', () => {
  it('coloca cada trozo a su hora: silencio en los huecos, y sin lo repetido ni lo de antes de empezar', async () => {
    const { recordings, start, frame, pauseAt, hear } = setup();
    start();
    hear(-0.05, numbered(1, 150));
    frame(0.1);
    // Falta de 0,1 a 0,2.
    hear(0.2, numbered(201, 100));
    // Se repite de 0,25 a 0,3.
    pauseAt(0.33);
    hear(0.25, numbered(251, 150));
    frame(0.45);
    await flush();

    expect(soundOf(recordings[0]!)).toEqual([...numbered(51, 100), ...silence(100), ...numbered(201, 150)]);
  });

  it('al vídeo se le dice la frecuencia del sonido, aunque se pinte alguna imagen antes de que llegue', () => {
    const { recordings, start, frame, hear } = setup();
    start();
    frame(0.02);
    frame(0.04);
    hear(0, numbered(1, 2646), 44100);
    frame(0.08);
    frame(0.1);

    expect(recordings).toHaveLength(1);
    expect(recordings[0]!.options.sampleRate).toBe(44100);
    expect(recordings[0]!.images.at(-1)!.seconds).toBeCloseTo(0.1, 6);
  });

  it('Sin salida de audio: dura lo mismo, en silencio y a 48000', async () => {
    const { app, recorder, recordings, start, frame, pauseAt } = setup();
    start();
    for (let index = 1; index <= 60; index++) frame(index / 30);
    pauseAt(2);
    frame(2.1);
    frame(2.6);
    await flush();

    const recording = recordings[0]!;
    expect(recording.options.sampleRate).toBe(48000);
    expect(recording.images[0]!.seconds).toBeLessThanOrEqual(0.55);
    expect(recording.images.at(-1)!.seconds).toBeCloseTo(2, 6);
    expect(recording.ends).toEqual([expect.closeTo(2.02, 6)]);
    const sound = soundOf(recording);
    expect(sound.length / 2).toBe(Math.round(2.02 * 48000));
    expect(sound.every((sample) => sample === 0)).toBe(true);
    expect(app.sent('finish')).toHaveLength(1);
    expect(recorder.state).toBe('ready');
  });

  it('al terminar espera al sonido que falta 0,5 segundos como mucho, también sin la autopista a la vista', async () => {
    const { recordings, start, frame, pauseAt, hear } = setup();
    start();
    hear(0, numbered(1, 400));
    frame(0.5);
    pauseAt(0.5);

    frame(1, false);
    await flush();
    expect(recordings[0]!.ends).toEqual([]);

    frame(1.03, false);
    await flush();
    expect(recordings[0]!.ends).toEqual([expect.closeTo(0.52, 6)]);
    expect(soundOf(recordings[0]!)).toEqual([...numbered(1, 400), ...silence(120)]);
  });
});

describe('Si falla el codificador', () => {
  it('a mitad: se descarta y no hay vídeo, aunque cerrarlo acabe bien', async () => {
    const { app, recorder, recordings, start, frame, pauseAt, hear } = setup();
    start();
    const { id } = app.sent('start')[0]!;
    hear(0, numbered(1, 1000));
    frame(0.1);
    recordings[0]!.options.onChunk(0, new Uint8Array([1]));
    recordings[0]!.options.onError!(new Error('El codificador ha fallado'));
    frame(0.2);
    pauseAt(0.3);
    frame(0.4);
    await flush();

    expect(app.sent('discard')).toEqual([{ type: 'discard', id }]);
    expect(app.sent('finish')).toEqual([]);
    expect(recorder.state).toBe('idle');
    expect(recorder.video).toBeNull();
  });

  it('al cerrar el archivo: se descarta y se puede grabar otra vez', async () => {
    const { app, recorder, start, frame, pauseAt, hear } = setup({
      finishing: async ({ options }) => options.onError!(new Error('El codificador ha fallado')),
    });
    start();
    const { id } = app.sent('start')[0]!;
    hear(0, numbered(1, 1000));
    frame(0.1);
    pauseAt(0.3);
    frame(0.4);
    await flush();

    expect(app.sent('discard')).toEqual([{ type: 'discard', id }]);
    expect(app.sent('finish')).toEqual([]);
    expect(recorder.state).toBe('idle');

    start();
    expect(app.sent('start')).toHaveLength(2);
    expect(recorder.state).toBe('recording');
  });
});
