import { describe, expect, it } from 'vitest';
import { cameraDelay, createFrameTimes, createSoundTimes, highwayFor } from '../src/recording-times';

// La hora del motor tiene otro origen que la de la página. Todo va en segundos.
const PAGE_START = 1000;
const ENGINE_START = 5000;
/** Lo que se va la hora de cada imagen de su sitio, en segundos. Se repite en este orden. */
const JITTER = [0.0004, -0.0011, 0.0015, -0.0003, 0.0009, -0.0015, 0];
const STEADY = [0];

/** Horas a las que pinta una pantalla durante esos segundos. */
const paints = (rate: number, seconds: number, start = ENGINE_START, jitter = STEADY) =>
  Array.from({ length: Math.round(rate * seconds) }, (_, index) => start + index / rate + jitter[index % jitter.length]!);

/** Horas dentro del vídeo de las imágenes que se graban. */
function recordFrames(times: number[], from = ENGINE_START) {
  const frames = createFrameTimes(from);
  return times.map((now) => frames.next(now)).filter((time) => time !== null);
}

describe('Vídeo fluido', () => {
  it.each([
    { rate: 60, pace: 'exactas', jitter: STEADY },
    { rate: 120, pace: 'exactas', jitter: STEADY },
    { rate: 144, pace: 'exactas', jitter: STEADY },
    { rate: 60, pace: 'con 1,5 ms de variación', jitter: JITTER },
    { rate: 120, pace: 'con 1,5 ms de variación', jitter: JITTER },
    { rate: 144, pace: 'con 1,5 ms de variación', jitter: JITTER },
  ])('Pantallas más rápidas: a $rate, $pace, 10 segundos dan entre 550 y 601 imágenes', ({ rate, jitter }) => {
    const { length } = recordFrames(paints(rate, 10, ENGINE_START, jitter));

    expect(length).toBeGreaterThanOrEqual(550);
    expect(length).toBeLessThanOrEqual(601);
  });

  it('60 por segundo como mucho: tras 5 segundos sin pintar no se graban de más para recuperarlos', () => {
    const times = [...paints(144, 1), ...paints(144, 1, ENGINE_START + 6)];

    const after = recordFrames(times).filter((time) => time >= 6);

    expect(after.length).toBeGreaterThanOrEqual(55);
    expect(after.length).toBeLessThanOrEqual(61);
  });
});

describe('Imagen y sonido a la vez: hora de cada imagen', () => {
  it('Cada imagen lleva su hora desde que se pulsó «Reproducir»', () => {
    const times = recordFrames([ENGINE_START, ENGINE_START + 0.021, ENGINE_START + 0.05]);

    expect(times).toEqual([0, 0.021, 0.05].map((time) => expect.closeTo(time, 6)));
  });

  it('Una imagen cuya hora no avanza o retrocede no se graba', () => {
    const times = recordFrames([5000, 5001, 5001, 5001, 5000.9, 5001, 5001.1]);

    expect(times).toEqual([0, 1, 1.1].map((time) => expect.closeTo(time, 6)));
  });

  it('Una imagen de antes de pulsar «Reproducir» no se graba', () => {
    expect(recordFrames([4999.9, 4999.95, 5000.01])).toEqual([expect.closeTo(0.01, 6)]);
  });
});

interface Chunk {
  seconds: number;
  samples: number[];
}

/** El sonido del vídeo, muestra a muestra, tal como lo escribiría quien usa las horas. */
function recordSound(chunks: Chunk[], { end, sampleRate = 1000 }: { end: number; sampleRate?: number }) {
  const sound = createSoundTimes(ENGINE_START, sampleRate);
  const silence = (count: number) => Array.from({ length: count }, () => 0);
  const written: number[] = [];
  for (const { seconds, samples } of chunks) {
    const piece = sound.place(seconds, samples.length, end);
    written.push(...silence(piece.silence), ...samples.slice(piece.skip, piece.skip + piece.take));
  }
  written.push(...silence(sound.silenceUntil(end)));
  return written;
}

/** Muestras numeradas, para saber cuál es cada una. */
const numbered = (first: number, count: number) => Array.from({ length: count }, (_, index) => first + index);
const zeros = (count: number) => Array.from({ length: count }, () => 0);

describe('Imagen y sonido a la vez: huecos y solapes del sonido', () => {
  it('Trozos seguidos: no se pierde ni se añade ninguna muestra', () => {
    const sampleRate = 44100;
    const size = 441;
    const chunks = Array.from({ length: 200 }, (_, index) => ({
      seconds: ENGINE_START + (index * size) / sampleRate,
      samples: numbered(1 + index * size, size),
    }));

    expect(recordSound(chunks, { end: ENGINE_START + 2, sampleRate })).toEqual(numbered(1, 200 * size));
  });

  it('Un hueco se rellena con silencio', () => {
    const chunks = [
      { seconds: 5000, samples: numbered(1, 10) },
      { seconds: 5000.015, samples: numbered(16, 5) },
    ];

    expect(recordSound(chunks, { end: 5000.02 })).toEqual([...numbered(1, 10), ...zeros(5), ...numbered(16, 5)]);
  });

  it('Lo que se solapa se recorta, también si el trozo entero ya estaba', () => {
    const chunks = [
      { seconds: 5000, samples: numbered(1, 10) },
      { seconds: 5000.006, samples: numbered(101, 10) },
      { seconds: 5000.002, samples: numbered(201, 5) },
      { seconds: 5000.016, samples: numbered(301, 4) },
    ];

    expect(recordSound(chunks, { end: 5000.02 })).toEqual([
      ...numbered(1, 10),
      ...numbered(105, 6),
      ...numbered(301, 4),
    ]);
  });

  it('El sonido de antes de pulsar «Reproducir» se recorta', () => {
    const chunks = [
      { seconds: 4999.98, samples: numbered(1, 10) },
      { seconds: 4999.99, samples: numbered(11, 20) },
    ];

    expect(recordSound(chunks, { end: 5000.01 })).toEqual(numbered(21, 10));
  });

  it('El sonido de después del final se recorta', () => {
    const chunks = [
      { seconds: 5000, samples: numbered(1, 10) },
      { seconds: 5000.01, samples: numbered(11, 10) },
      { seconds: 5000.02, samples: numbered(21, 10) },
    ];

    expect(recordSound(chunks, { end: 5000.015 })).toEqual(numbered(1, 15));
  });
});

describe('Sin salida de audio', () => {
  it('Ninguna salida en uso: el sonido dura lo mismo que el vídeo, en silencio', () => {
    expect(recordSound([], { end: 5003 })).toEqual(zeros(3000));
  });

  it('Se desenchufa y vuelve mientras se graba: silencio solo donde la app no sonaba', () => {
    const chunks = [
      { seconds: 5000, samples: numbered(1, 1000) },
      { seconds: 5002, samples: numbered(2001, 500) },
    ];

    expect(recordSound(chunks, { end: 5003 })).toEqual([
      ...numbered(1, 1000),
      ...zeros(1000),
      ...numbered(2001, 500),
      ...zeros(500),
    ]);
  });
});

describe('Imagen y sonido a la vez: destello y clic', () => {
  it.each([60, 144])('Cinco minutos: a %i, se separan 25 ms como mucho, en el primero y en el último', (rate) => {
    const sampleRate = 48000;
    const size = 2880;
    // En 300 segundos de la página, la hora del audio avanza 300,030.
    const heardAt = (page: number) => ENGINE_START + (page - PAGE_START) * (1 + 0.03 / 300);
    const marks = Array.from({ length: 30 }, (_, index) => ENGINE_START + index * 10);

    const frames = createFrameTimes(ENGINE_START);
    /** Hora en el vídeo de la primera imagen que muestra cada destello. */
    const flashes: number[] = [];
    for (const page of paints(rate, 300, PAGE_START)) {
      const now = heardAt(page);
      const time = frames.next(now);
      if (time !== null && flashes.length < marks.length && now >= marks[flashes.length]!) flashes.push(time);
    }

    const sound = createSoundTimes(ENGINE_START, sampleRate);
    /** Hora en el vídeo de la muestra de cada clic. */
    const clicks: number[] = [];
    let written = 0;
    // Llega también el último medio segundo antes de pulsar «Reproducir».
    const soundStart = ENGINE_START - 0.5;
    for (let index = 0; (index * size) / sampleRate < 300.5; index++) {
      const seconds = soundStart + (index * size) / sampleRate;
      const { silence, skip, take } = sound.place(seconds, size);
      const mark = marks[clicks.length];
      const sample = mark === undefined ? -1 : Math.round((mark - seconds) * sampleRate);
      if (sample >= skip && sample < skip + take) clicks.push((written + silence + sample - skip) / sampleRate);
      written += silence + take;
    }

    expect(flashes).toHaveLength(30);
    expect(clicks).toHaveLength(30);
    const gaps = flashes.map((flash, index) => Math.abs(flash - clicks[index]!));
    expect(Math.max(...gaps)).toBeLessThanOrEqual(0.025);
  });
});

/**
 * Graba 10 segundos con una cámara de 30 imágenes por segundo que las entrega 100 ms tarde y una
 * palmada en cada hora de `claps`. Devuelve la hora en el vídeo de la primera imagen que la muestra.
 */
function recordClaps(claps: number[]) {
  const pageToEngine = ENGINE_START - PAGE_START;
  const taken = Array.from({ length: 300 }, (_, index) => PAGE_START + 0.007 + index / 30);
  const frames = createFrameTimes(ENGINE_START);
  const kept: number[] = [];
  const seen: number[] = [];
  let next = 0;
  let delay = 0;
  for (const page of paints(60, 10, PAGE_START)) {
    while (next < taken.length && taken[next]! + 0.1 <= page) {
      delay = cameraDelay(taken[next], page);
      next++;
    }
    const now = page + pageToEngine;
    kept.push(now);
    const time = frames.next(kept[highwayFor(kept, now, delay)]!);
    const shown = next > 0 ? taken[next - 1]! + pageToEngine : -Infinity;
    if (time !== null && seen.length < claps.length && shown >= claps[seen.length]!) seen.push(time);
  }
  return seen;
}

describe('Imagen y sonido a la vez: cámara', () => {
  it('Cámara con retraso: la palmada y su sonido se separan 50 ms como mucho', () => {
    // Cada palmada cae en otro momento entre dos imágenes de la cámara.
    const claps = Array.from({ length: 16 }, (_, index) => ENGINE_START + 1 + index * 0.503);

    const seen = recordClaps(claps);

    expect(seen).toHaveLength(claps.length);
    const gaps = seen.map((time, index) => Math.abs(time - (claps[index]! - ENGINE_START)));
    expect(Math.max(...gaps)).toBeLessThanOrEqual(0.05);
  });

  it('Con más de 150 ms de retraso, la autopista se guarda 150 ms', () => {
    expect(cameraDelay(PAGE_START, PAGE_START + 0.4)).toBeCloseTo(0.15, 6);
  });

  it('Si el sistema no dice cuándo se tomó cada imagen, se graba la autopista recién pintada', () => {
    const kept = [5000, 5000.017, 5000.033, 5000.05];

    const delay = cameraDelay(undefined, PAGE_START);

    expect(delay).toBe(0);
    expect(highwayFor(kept, 5000.05, delay)).toBe(3);
  });
});
