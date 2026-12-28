import { describe, expect, it } from 'vitest';
import { parseScore, type Score } from '../src/score-reader';
import { createTimeline } from '../src/timeline';
import { readTestScore } from './helpers';

// Con 4 decimales el error admitido es de 0,05 ms; la spec permite 1 ms.
const DECIMALS = 4;

const clicksOf = (score: Score) => createTimeline(score).clicks();
const clicksIn = (file: string) => clicksOf(parseScore(readTestScore(file)));

const strong = (second: number) => [expect.closeTo(second, DECIMALS), true];
const weak = (second: number) => [expect.closeTo(second, DECIMALS), false];

/** Partitura sin pistas en 4/4 a 120. */
const scoreWith = (bars: number, changes: Partial<Score> = {}): Score => ({
  title: '',
  artist: '',
  bars,
  tracks: [],
  tempos: [{ bar: 1, position: 0, beatsPerMinute: 120 }],
  playOrder: Array.from({ length: bars }, (_, i) => i + 1),
  durations: Array.from({ length: bars }, () => 4),
  timeSignatures: Array.from({ length: bars }, () => ({ numerator: 4, denominator: 4 })),
  ...changes,
});

describe('Marcar los pulsos', () => {
  it('Cambio de tempo: cada 0,500 s hasta el 3,500 y a 90 desde el 4,000, con el primero de cada compás fuerte', () => {
    expect(clicksIn('quintet.gp').slice(0, 13)).toEqual([
      strong(0), weak(0.5), weak(1), weak(1.5),
      strong(2), weak(2.5), weak(3), weak(3.5),
      strong(4), weak(4 + 2 / 3), weak(5 + 1 / 3), weak(6),
      strong(6 + 2 / 3),
    ]);
  });

  it('Cambio de tempo a mitad de un compás: los pulsos siguientes van al tempo nuevo', () => {
    const tempos = [
      { bar: 1, position: 0, beatsPerMinute: 120 },
      { bar: 1, position: 0.5, beatsPerMinute: 60 },
    ];

    expect(clicksOf(scoreWith(1, { tempos }))).toEqual([strong(0), weak(0.5), weak(1), weak(2)]);
  });

  it('3/4 y 6/8: 3 pulsos cada 0,500 s y 6 cada 0,250, y solo es fuerte el primero de cada compás', () => {
    // En pickup.gp, el compás de 3/4 empieza en el segundo 2,500 y el de 6/8, el último, en el 4,000.
    expect(clicksIn('pickup.gp').slice(5)).toEqual([
      strong(2.5), weak(3), weak(3.5),
      strong(4), weak(4.25), weak(4.5), weak(4.75), weak(5), weak(5.25),
    ]);
  });

  it('Anacrusa: de una negra, un clic flojo en el 0,000 y uno fuerte en el 0,500', () => {
    expect(clicksIn('pickup.gp').slice(0, 5)).toEqual([weak(0), strong(0.5), weak(1), weak(1.5), weak(2)]);
  });

  it('Anacrusa que no empieza en un pulso: se cuentan desde el final del compás', () => {
    const score = scoreWith(2, { durations: [1.5, 4] });

    expect(clicksOf(score)).toEqual([weak(0.25), strong(0.75), weak(1.25), weak(1.75), weak(2.25)]);
  });

  it('Compases que se repiten: cada vuelta tiene sus clics', () => {
    const bars = clicksOf(scoreWith(2, { playOrder: [1, 1, 2] }));

    expect(bars).toEqual([0, 2, 4].flatMap((start) => [strong(start), weak(start + 0.5), weak(start + 1), weak(start + 1.5)]));
  });
});
