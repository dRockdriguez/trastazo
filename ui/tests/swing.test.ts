import { describe, expect, it } from 'vitest';
import { parseScore } from '../src/score-reader';
import { readTestScore } from './helpers';

const notesOf = (name: string) =>
  parseScore(readTestScore('swing.gp')).tracks.find((track) => track.name === name)!.notes;

/** Posición y duración en negras de las notas de un compás. */
const rhythm = (name: string, bar: number) =>
  notesOf(name)
    .filter((note) => note.bar === bar)
    .map(({ position, duration }) => [position, duration]);

// Con 4 decimales el error admitido es menor que un tick de alphaTab.
const rows = (...values: [position: number, duration: number][]) =>
  values.map((row) => row.map((value) => expect.closeTo(value, 4)));

describe('Ritmo con swing', () => {
  it('ocho corcheas con swing: la primera de cada negra dura 2/3 y la segunda, 1/3', () => {
    expect(rhythm('Corcheas', 1)).toEqual(
      rows(
        [0, 2 / 3],
        [2 / 3, 1 / 3],
        [1, 2 / 3],
        [5 / 3, 1 / 3],
        [2, 2 / 3],
        [8 / 3, 1 / 3],
        [3, 2 / 3],
        [11 / 3, 1 / 3],
      ),
    );
  });

  it('el compás siguiente, sin swing, conserva las corcheas iguales', () => {
    expect(rhythm('Corcheas', 2)).toEqual(
      rows([0, 0.5], [0.5, 0.5], [1, 0.5], [1.5, 0.5], [2, 0.5], [2.5, 0.5], [3, 0.5], [3.5, 0.5]),
    );
  });

  it('una corchea ligada a la siguiente suma las dos duraciones con swing', () => {
    // La segunda corchea (1/3) está ligada a la tercera (2/3).
    expect(rhythm('Ligada', 1)).toEqual(rows([0, 2 / 3], [2 / 3, 1], [5 / 3, 1 / 3]));
  });
});
