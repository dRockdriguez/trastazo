import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Rectangle } from '../src/camera-frame';
import { createRecorder } from '../src/recorder';
import {
  createFakeEncoding,
  createFakeVideoApp,
  fakeCanvasCopies,
  flush,
  soundEvent,
  soundOf,
  type FakeRecording,
} from './fake-video';

/** La hora del motor al pulsar «Reproducir». Todo va en segundos. */
const FROM = 5000;
/** La hora de la página en ese momento, que tiene otro origen. Es la que usa la cámara. */
const PAGE_FROM = 1000;

interface Options {
  /** Con `false`, las respuestas de la app las da el test. */
  replies?: boolean;
  finishing?: (recording: FakeRecording) => Promise<void>;
  /** El elemento en el que se ve la cámara. */
  video?: HTMLVideoElement;
  /** Dónde va la cámara en una imagen de ese tamaño. */
  rectangleIn?: (width: number, height: number) => Rectangle | null;
}

function setup({ replies = true, finishing, video = document.createElement('video'), rectangleIn }: Options = {}) {
  let now = FROM;
  let songEnd: number | null = null;
  let rectangle: Rectangle | null = { x: 1420, y: 780, width: 460, height: 260 };
  const frameCallbacks: (() => void)[] = [];
  const app = createFakeVideoApp({ replies });
  const { encoding, recordings } = createFakeEncoding(finishing);
  const highway = document.createElement('canvas');
  Object.assign(highway, { width: 1600, height: 900 });
  const recorder = createRecorder({
    bridge: app.bridge,
    now: () => now,
    onEachFrame: (draw) => void frameCallbacks.push(draw),
    camera: {
      video,
      rectangleIn: rectangleIn ?? ((width, height) => (width === 1920 && height === 1080 ? rectangle : null)),
    },
  });

  /**
   * Un fotograma a esa hora del vídeo. Sin `painted`, la autopista no está a la vista.
   * El lienzo lleva en `data-paint` la hora del vídeo a la que se pintó.
   */
  function frame(seconds: number, painted = true): void {
    now = FROM + seconds;
    for (const draw of frameCallbacks) draw();
    if (!painted) return;
    highway.dataset.paint = String(seconds);
    recorder.addImage(highway);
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
    hear: (seconds: number, samples: number[], rate?: number) =>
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

  it('Cambiarlo mientras graba: la cámara sale en el primer sitio hasta entonces y después en el otro', () => {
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

  it.each([
    ['más alta, con bandas a los lados', 900, 900, { x: 420 + 540, y: 540, width: 270, height: 270 }],
    ['más ancha, con bandas arriba y abajo', 3200, 900, { x: 960, y: 270 + 270, width: 480, height: 135 }],
  ])('Cambiar el tamaño de la ventana, %s: la cámara va respecto a la autopista encajada', (_, width, height, place) => {
    // Con la esquina en el centro y un cuarto de cada lado.
    const { recordings, highway, start, frame } = setup({
      rectangleIn: (width, height) => ({ x: width / 2, y: height / 2, width: width / 4, height: height / 4 }),
    });
    start();
    frame(0.1);
    Object.assign(highway, { width, height });
    frame(0.2);

    const [before, after] = recordings[0]!.images.map(({ camera }) => camera!.rectangle);
    expect(before).toEqual({ x: 960, y: 540, width: 480, height: 270 });
    expect(after).toEqual(place);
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

  it('el vídeo se abre al empezar, y las imágenes se graban aunque no haya llegado ningún sonido', () => {
    const { recordings, start, frame } = setup();
    start();
    expect(recordings).toHaveLength(1);

    frame(0.02);
    frame(0.04);

    const times = recordings[0]!.images.map(({ seconds }) => seconds);
    expect(times).toEqual([0.02, 0.04].map((seconds) => expect.closeTo(seconds, 6)));
  });

  it('un sonido que no va a 48000 se ignora, y lo demás se graba igual', async () => {
    const { app, recorder, recordings, start, frame, pauseAt, hear } = setup();
    start();
    hear(0, numbered(501, 100), 44100);
    frame(0.1);
    hear(0, numbered(1, 100));
    hear(0.1, numbered(601, 100), 96000);
    pauseAt(0.4);
    hear(0.1, numbered(101, 400));
    frame(0.5);
    await flush();

    expect(soundOf(recordings[0]!)).toEqual(numbered(1, 420));
    expect(app.sent('discard')).toEqual([]);
    expect(recorder.state).toBe('ready');
  });

  it('Sin salida de audio: dura lo mismo, en silencio', async () => {
    const { app, recorder, recordings, start, frame, pauseAt } = setup();
    start();
    for (let index = 1; index <= 60; index++) frame(index / 30);
    pauseAt(2);
    frame(2.1);
    frame(2.6);
    await flush();

    const recording = recordings[0]!;
    expect(recording.images[0]!.seconds).toBeCloseTo(1 / 30, 6);
    expect(recording.images.at(-1)!.seconds).toBeCloseTo(2, 6);
    expect(recording.ends).toEqual([expect.closeTo(2.02, 6)]);
    const sound = soundOf(recording);
    expect(sound).toHaveLength(2020 * 2);
    expect(sound.every((sample) => sample === 0)).toBe(true);
    expect(app.sent('finish')).toHaveLength(1);
    expect(recorder.state).toBe('ready');
  });

  it.each([1, 1.9])('con el motor parado %f segundos mientras graba, no se pierde nada', async (stopped) => {
    const { recordings, start, frame, pauseAt, hear } = setup();
    start();
    hear(0, numbered(1, 1000));
    for (let index = 1; index <= (1 + stopped) * 60; index++) frame(index / 60);

    pauseAt(1 + stopped);
    hear(1, numbered(1001, stopped * 1000 + 100));
    frame(1.1 + stopped);
    await flush();

    expect(soundOf(recordings[0]!)).toEqual(numbered(1, 1020 + stopped * 1000));
  });

  it.each([1, 1.9])('con el motor parado %f segundos al terminar, no se pierde nada', async (stopped) => {
    const { recordings, start, frame, pauseAt, hear } = setup();
    start();
    for (let index = 0; index < 30; index++) {
      hear(index / 10, numbered(1 + index * 100, 100));
      frame((index + 1) / 10);
    }
    pauseAt(3.1);
    for (let index = 1; index <= stopped * 60; index++) frame(3 + index / 60);
    await flush();
    expect(recordings[0]!.ends).toEqual([]);

    hear(3, numbered(3001, stopped * 1000));
    await flush();

    expect(recordings[0]!.ends).toEqual([expect.closeTo(3.12, 6)]);
    expect(soundOf(recordings[0]!)).toEqual(numbered(1, 3120));
  });

  it('al terminar espera al sonido que falta 2,5 segundos como mucho, también sin la autopista a la vista', async () => {
    const { recordings, start, frame, setTime, pauseAt, hear } = setup();
    start();
    setTime(2.9);
    hear(0, numbered(1, 2900));
    frame(3);
    pauseAt(3);
    // Sigue llegando, pero falta el final.
    frame(4, false);
    hear(2.9, numbered(2901, 50));

    frame(5.51, false);
    await flush();
    expect(recordings[0]!.ends).toEqual([]);

    frame(5.53, false);
    await flush();
    expect(recordings[0]!.ends).toEqual([expect.closeTo(3.02, 6)]);
    expect(soundOf(recordings[0]!)).toEqual([...numbered(1, 2950), ...silence(70)]);
  });

  it('al terminar, si hacía más de 2,5 segundos que no llegaba sonido, espera solo 0,5', async () => {
    const { recordings, start, frame, pauseAt, hear } = setup();
    start();
    hear(0, numbered(1, 400));
    for (let index = 1; index <= 40; index++) frame(index / 10);
    pauseAt(4);

    frame(4.51, false);
    await flush();
    expect(recordings[0]!.ends).toEqual([]);

    frame(4.53, false);
    await flush();
    expect(recordings[0]!.ends).toEqual([expect.closeTo(4.02, 6)]);
    expect(soundOf(recordings[0]!)).toEqual([...numbered(1, 400), ...silence(3620)]);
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

describe('Si el codificador no puede ni empezar', () => {
  it('se descarta sin que falle nada más y se puede grabar otra vez', async () => {
    const { app, recorder, start, frame, hear, highway } = setup();
    const broken = {
      start: () => {
        throw new Error('El codificador no arranca');
      },
    };
    recorder.start({ encoding: broken, highway, songEnd: () => null });
    const { id } = app.sent('start')[0]!;

    frame(0.02);
    hear(0, numbered(1, 100));
    frame(0.6);
    frame(0.7);
    await flush();

    expect(app.sent('discard')).toEqual([{ type: 'discard', id }]);
    expect(app.sent('finish')).toEqual([]);
    expect(recorder.state).toBe('idle');
    start();
    expect(recorder.state).toBe('recording');
  });
});

describe('Sin salida de audio durante mucho rato', () => {
  it('el silencio se añade poco a poco mientras se graba, no entero al final', async () => {
    const { recordings, start, frame, pauseAt } = setup();
    const rate = 48000;
    const recorded = () => recordings[0]!.sounds.reduce((total, { samples }) => total + samples.length / 2, 0) / rate;
    start();

    for (let index = 1; index <= 200; index++) {
      frame(index / 10);
      if (index === 100) expect(recorded()).toBeGreaterThanOrEqual(7);
    }
    expect(recorded()).toBeGreaterThanOrEqual(17);
    pauseAt(20);
    frame(20.1);
    frame(20.6);
    await flush();

    expect(recorded()).toBeCloseTo(20.02, 4);
    const longest = Math.max(...recordings[0]!.sounds.map(({ samples }) => samples.length / 2 / rate));
    expect(longest).toBeLessThanOrEqual(3);
  });

  it('si el sonido vuelve y llega con 0,3 segundos de retraso, no se pierde nada', async () => {
    const { recordings, start, frame, pauseAt, hear } = setup();
    start();
    hear(0, numbered(1, 1000));
    for (let index = 1; index <= 100; index++) frame(index / 10);

    pauseAt(10.4);
    hear(9.7, numbered(9701, 800));
    frame(10.5);
    await flush();

    expect(soundOf(recordings[0]!)).toEqual([...numbered(1, 1000), ...silence(8700), ...numbered(9701, 720)]);
  });
});

/**
 * Una cámara de 30 imágenes por segundo que entrega cada una 100 ms después de tomarla. Con `saysWhen`, el sistema
 * dice cuándo se tomó. El vídeo lleva en `data-taken` cuándo se tomó la imagen que se ve, en la hora del vídeo.
 */
function setupLateCamera(saysWhen: boolean) {
  const video = document.createElement('video');
  let page = PAGE_FROM;
  let callbacks = new Map<number, VideoFrameRequestCallback>();
  let lastHandle = 0;
  let taken = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => page * 1000);
  video.requestVideoFrameCallback = (callback) => {
    callbacks.set(++lastHandle, callback);
    return lastHandle;
  };
  video.cancelVideoFrameCallback = (handle) => void callbacks.delete(handle);

  function deliverImage(): void {
    const seconds = 0.007 + taken++ / 30;
    video.dataset.taken = String(seconds);
    const called = callbacks;
    callbacks = new Map();
    const now = page * 1000;
    for (const callback of called.values()) {
      callback(now, {
        presentationTime: now,
        expectedDisplayTime: now,
        width: 1280,
        height: 720,
        mediaTime: seconds,
        presentedFrames: taken,
        ...(saysWhen ? { captureTime: (PAGE_FROM + seconds) * 1000 } : {}),
      });
    }
  }

  const context = setup({ video });

  let index = 1;
  /** Pinta a ese ritmo hasta esa hora del vídeo. Como en el navegador, lo de la cámara llega antes que el fotograma. */
  function paint(rate: number, seconds: number): void {
    for (; index <= rate * seconds; index++) {
      page = PAGE_FROM + index / rate;
      while (0.007 + taken / 30 + 0.1 <= index / rate) deliverImage();
      context.frame(index / rate);
    }
  }

  return { ...context, paint };
}

describe('Imagen y sonido a la vez: cámara', () => {
  afterEach(() => void vi.restoreAllMocks());

  it.each([60, 144])(
    'Cámara con retraso, a %i: cada imagen lleva la autopista y la hora de cuando se tomó, con 50 ms como mucho',
    (rate) => {
      fakeCanvasCopies();
      const { recordings, start, hear, paint } = setupLateCamera(true);
      start();
      hear(0, numbered(1, 10));

      paint(rate, 5);

      const { images } = recordings[0]!;
      // Al principio aún no ha llegado ninguna imagen de la cámara.
      const settled = images.filter(({ seconds }) => seconds > 0.2);
      expect(settled.length).toBeGreaterThanOrEqual(55 * 4.6);
      expect(Math.max(...settled.map(({ paint, taken }) => Math.abs(paint - taken)))).toBeLessThanOrEqual(0.05);
      expect(Math.max(...settled.map(({ seconds, taken }) => Math.abs(seconds - taken)))).toBeLessThanOrEqual(0.05);
      expect(Math.max(...settled.map(({ seconds, paint }) => Math.abs(seconds - paint)))).toBeLessThanOrEqual(0.001);
      const times = images.map(({ seconds }) => seconds);
      expect(times.every((time, index) => index === 0 || time > times[index - 1]!)).toBe(true);
    },
  );

  it.each([60, 144])(
    'Cámara con retraso, a %i: al terminar se graban también las últimas autopistas, cada una con su imagen',
    async (rate) => {
      fakeCanvasCopies();
      const { recordings, start, hear, paint, pauseAt } = setupLateCamera(true);
      start();
      paint(rate, 2);
      pauseAt(2);
      hear(0, numbered(1, 2100));
      paint(rate, 2.3);
      await flush();

      const { images, ends } = recordings[0]!;
      expect(ends).toEqual([expect.closeTo(2.02, 6)]);
      const last = images.filter(({ seconds }) => seconds > 1.8);
      expect(last.at(-1)!.seconds).toBeGreaterThan(1.99);
      expect(last.at(-1)!.seconds).toBeLessThanOrEqual(2.02);
      const steps = last.slice(1).map(({ seconds }, index) => seconds - last[index]!.seconds);
      expect(Math.max(...steps)).toBeLessThan(0.03);
      expect(Math.max(...last.map(({ seconds, paint }) => Math.abs(seconds - paint)))).toBeLessThanOrEqual(0.001);
      expect(Math.max(...last.map(({ seconds, taken }) => Math.abs(seconds - taken)))).toBeLessThanOrEqual(0.05);
    },
  );

  it('Cámara con retraso: si ya se ha apagado al terminar, no se graban autopistas sin ella', async () => {
    fakeCanvasCopies();
    const { recordings, start, hear, paint, pauseAt, moveCamera, frame } = setupLateCamera(true);
    start();
    paint(60, 2);
    pauseAt(2);
    // Como al volver a la preparación, que deja de verse la autopista.
    moveCamera(null);
    hear(0, numbered(1, 2100));
    for (const seconds of [2.02, 2.1, 2.2]) frame(seconds, false);
    await flush();

    expect(recordings[0]!.ends).toHaveLength(1);
    expect(recordings[0]!.images.filter(({ camera }) => camera === null)).toEqual([]);
  });

  it.each([
    ['con retraso', true],
    ['sin retraso', false],
  ])('Si la cámara se desconecta, el recuadro no desaparece en las últimas imágenes, %s', async (_, isLate) => {
    fakeCanvasCopies();
    const { recordings, start, hear, paint, pauseAt, moveCamera, frame } = setupLateCamera(isLate);
    start();
    paint(60, 2);
    pauseAt(2);
    moveCamera(null);
    hear(0, numbered(1, 2100));
    for (const seconds of [2.016, 2.03, 2.1, 2.2]) frame(seconds);
    await flush();

    expect(recordings[0]!.ends).toHaveLength(1);
    expect(recordings[0]!.images.length).toBeGreaterThan(100);
    expect(recordings[0]!.images.filter(({ camera }) => camera === null)).toEqual([]);
  });

  it.each([60, 144])('Cámara con retraso, a %i: solo hacen falta unos pocos lienzos, que se reutilizan', (rate) => {
    fakeCanvasCopies();
    const { recordings, start, hear, paint } = setupLateCamera(true);
    const createElement = vi.spyOn(document, 'createElement');
    start();
    hear(0, numbered(1, 10));

    paint(rate, 5);

    expect(recordings[0]!.images.length).toBeGreaterThan(200);
    // 150 ms a 60 por segundo son 9, y alguno más de margen.
    const canvases = createElement.mock.calls.filter(([name]) => name === 'canvas');
    expect(canvases.length).toBeGreaterThan(0);
    expect(canvases.length).toBeLessThanOrEqual(12);
  });

  it('si el sistema no dice cuándo se tomó cada imagen, se graba según llega', () => {
    fakeCanvasCopies();
    const { recordings, start, hear, paint } = setupLateCamera(false);
    start();
    hear(0, numbered(1, 10));

    paint(60, 1);

    const last = recordings[0]!.images.at(-1)!;
    expect(last).toMatchObject({ seconds: expect.closeTo(1, 6), paint: 1 });
    // La última que ha llegado: se tomó más de 100 ms antes.
    expect(last.taken).toBeCloseTo(0.007 + 26 / 30, 6);
  });

  it('sin `requestVideoFrameCallback`, se graba según llega', () => {
    const { recordings, video, start, frame, hear } = setup();
    expect(video.requestVideoFrameCallback).toBeUndefined();
    start();
    hear(0, numbered(1, 10));

    for (const seconds of [0.1, 0.2, 0.3]) frame(seconds);

    expect(recordings[0]!.images.map(({ paint }) => paint)).toEqual([0.1, 0.2, 0.3]);
    expect(recordings[0]!.images.at(-1)!.seconds).toBeCloseTo(0.3, 6);
  });
});

const REASONS = ['diskFull', 'writeFailed'] as const;

describe('Si la app no puede escribir el vídeo', () => {
  /** Graba medio segundo, con un trozo ya escrito. Las respuestas las da el test. */
  function startWithOneWritten() {
    const context = setup({ replies: false, finishing: ({ deliver }) => deliver(100) });
    const { app, recordings, start, hear, frame } = context;
    start();
    const { id } = app.sent('start')[0]!;
    hear(0, numbered(1, 1000));
    frame(0.5);
    void recordings[0]!.deliver(0);
    app.emit({ type: 'written', id, position: 0 });
    return { ...context, id, recording: recordings[0]! };
  }

  it.each(REASONS)('%s: termina en ese momento y cierra el vídeo sin esperar más `written`', async (reason) => {
    const { app, recorder, recording, id, frame } = startWithOneWritten();
    // El codificador no entrega el siguiente hasta que se contesta a alguno de estos.
    for (const position of [1, 2, 3, 4]) void recording.deliver(position);

    app.emit({ type: 'failed', id, reason });
    frame(0.6);
    frame(0.7);
    await flush();

    expect(recording.ends).toEqual([expect.closeTo(0.5, 1)]);
    expect(app.sent('write').map(({ position }) => position)).toEqual([0, 1, 2, 3, 4, 100]);
    expect(app.sent('finish')).toEqual([{ type: 'finish', id }]);
    expect(app.sent('discard')).toEqual([]);

    app.emit({ type: 'ready', id, url: 'http://127.0.0.1:1/corto' });
    expect(recorder.state).toBe('ready');
    expect(recorder.video).toEqual({ id, url: 'http://127.0.0.1:1/corto' });
  });

  it('si después llega algún `written`, `finish` se manda una sola vez y detrás de todos los trozos', async () => {
    const { app, recording, id, frame } = startWithOneWritten();
    void recording.deliver(1);
    app.emit({ type: 'failed', id, reason: 'diskFull' });
    app.emit({ type: 'written', id, position: 1 });
    frame(0.6);
    await flush();
    app.emit({ type: 'written', id, position: 100 });
    await flush();

    const sent = app.commands.map(({ type }) => type);
    expect(sent.filter((type) => type === 'finish')).toHaveLength(1);
    expect(sent.lastIndexOf('write')).toBeLessThan(sent.indexOf('finish'));
  });

  it('mientras se cierra, con un trozo sin respuesta: `finish` se manda igual', async () => {
    const { app, recorder, id, frame, pauseAt } = startWithOneWritten();
    pauseAt(0.5);
    frame(0.6);
    await flush();
    expect(recorder.state).toBe('closing');
    expect(app.sent('finish')).toEqual([]);

    app.emit({ type: 'failed', id, reason: 'writeFailed' });
    await flush();

    expect(app.sent('finish')).toEqual([{ type: 'finish', id }]);
    app.emit({ type: 'ready', id, url: 'http://127.0.0.1:1/corto' });
    expect(recorder.state).toBe('ready');
  });

  /** Pausa y deja que se cierre, con todo escrito: solo falta lo que la app conteste a `finish`. */
  async function finishAll({ app, id, frame, pauseAt }: ReturnType<typeof startWithOneWritten>): Promise<void> {
    pauseAt(0.5);
    frame(0.6);
    await flush();
    app.emit({ type: 'written', id, position: 100 });
    await flush();
    expect(app.sent('finish')).toHaveLength(1);
  }

  it('`ready` y después `failed`: el vídeo sigue por decidir', async () => {
    const context = startWithOneWritten();
    const { app, recorder, id } = context;
    await finishAll(context);

    app.emit({ type: 'ready', id, url: 'http://127.0.0.1:1/este' });
    app.emit({ type: 'failed', id, reason: 'diskFull' });
    await flush();

    expect(recorder.state).toBe('ready');
    expect(recorder.video).toEqual({ id, url: 'http://127.0.0.1:1/este' });
    expect(app.sent('finish')).toHaveLength(1);
    expect(app.sent('discard')).toEqual([]);
  });

  it.each([
    ['sin ningún fallo antes', false],
    ['tras otro fallo', true],
  ])('si la app contesta a `finish` con `failed`, %s: ya no hay vídeo y se puede grabar otra vez', async (_, hadFailed) => {
    const context = startWithOneWritten();
    const { app, recorder, id, start } = context;
    if (hadFailed) app.emit({ type: 'failed', id, reason: 'diskFull' });
    await finishAll(context);

    app.emit({ type: 'failed', id, reason: 'writeFailed' });
    await flush();

    expect(recorder.state).toBe('idle');
    expect(recorder.video).toBeNull();
    start();
    expect(recorder.state).toBe('recording');
  });

  it.each([
    ['antes de mandar ningún trozo', false],
    ['con el primer trozo sin escribir', true],
  ])('%s: no deja vídeo y se puede grabar otra vez', async (_, delivers) => {
    const { app, recorder, recordings, start, hear, frame } = setup({ replies: false });
    start();
    const { id } = app.sent('start')[0]!;
    hear(0, numbered(1, 1000));
    frame(0.1);
    if (delivers) void recordings[0]!.deliver(0);

    app.emit({ type: 'failed', id, reason: 'diskFull' });
    frame(0.2);
    frame(0.8);
    await flush();

    expect(recorder.state).toBe('idle');
    expect(recorder.video).toBeNull();
    expect(app.sent('finish')).toEqual([]);
    start();
    expect(app.sent('start')).toHaveLength(2);
    expect(recorder.state).toBe('recording');
  });

  it('el fallo de una grabación anterior no corta la de ahora', async () => {
    const { app, recorder, recordings, start, setTime, pauseAt, hear, frame } = setup();
    start();
    const old = app.sent('start')[0]!.id;
    pauseAt(0);
    setTime(1);
    hear(0, numbered(1, 1000));
    await flush();
    start();
    hear(1, numbered(1001, 1000));
    frame(1.5);

    app.emit({ type: 'failed', id: old, reason: 'diskFull' });
    frame(1.9);
    await flush();

    expect(recorder.state).toBe('recording');
    expect(recordings.at(-1)!.ends).toEqual([]);
    expect(recordings.at(-1)!.images.at(-1)!.seconds).toBeCloseTo(0.9, 6);
  });
});
