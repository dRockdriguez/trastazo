import { describe, expect, it } from 'vitest';
import { parseScore } from '../src/score-reader';
import { readTestScore } from './helpers';

type Row = [bar: number, position: number, duration: number, string: number, fret: number, dead?: 'X'];

/** Compás desde 1, posición y duración en negras, cuerda (1 = la más grave) y traste. */
const notes = (...rows: Row[]) =>
  rows.map(([bar, position, duration, string, fret, dead]) => ({
    bar,
    position,
    duration,
    string,
    fret,
    dead: dead === 'X',
  }));

/** Sin la altura ni si se pica, que se comprueban en `score-reader.test.ts`. */
const notesOf = (file: string, name: string) =>
  parseScore(readTestScore(file))
    .tracks.find((track) => track.name === name)!
    .notes.map(({ key: _key, unpicked: _unpicked, ...note }) => note);

describe('Número de cuerdas: cada nota lleva la cuerda que indica la partitura', () => {
  it('bajo de 4 cuerdas, con un silencio que no cuenta como nota', () => {
    expect(notesOf('strings.gp', 'Bajo de 4')).toEqual(
      notes([1, 0, 1, 1, 3], [1, 1, 1, 2, 5], [1, 2, 1, 3, 7], [1, 3, 1, 4, 12], [2, 0, 2, 1, 1], [2, 3, 1, 4, 9]),
    );
  });

  it('bajo de 5 cuerdas', () => {
    expect(notesOf('strings.gp', 'Bajo de 5')).toEqual(
      notes([1, 0, 1, 1, 2], [1, 1, 1, 2, 4], [1, 2, 1, 3, 6], [1, 3, 1, 5, 11], [2, 0, 2, 1, 5], [2, 2, 2, 5, 10]),
    );
  });

  it('guitarra de 6 cuerdas, con un acorde, una nota muerta y una de adorno', () => {
    expect(notesOf('strings.gp', 'Guitarra de 6')).toEqual(
      notes(
        [1, 0, 1, 1, 3],
        [1, 1, 1, 6, 12],
        // Acorde de tres notas: misma posición, de grave a aguda.
        [1, 2, 1, 2, 7],
        [1, 2, 1, 3, 5],
        [1, 2, 1, 4, 4],
        [1, 3, 1, 3, 0, 'X'],
        // La de adorno le quita una fusa (0,125 negras) al final de la anterior.
        [2, 0, 0.875, 3, 5],
        [2, 0.875, 0.125, 4, 7],
        [2, 1, 1, 4, 9],
        [2, 2, 2, 1, 0],
      ),
    );
  });

  it('guitarra de 7 cuerdas', () => {
    expect(notesOf('strings.gp', 'Guitarra de 7')).toEqual(
      notes([1, 0, 1, 1, 1], [1, 1, 1, 2, 3], [1, 2, 1, 6, 8], [1, 3, 1, 7, 15], [2, 0, 2, 1, 6], [2, 2, 2, 7, 14]),
    );
  });
});

describe('Ver las notas de la pista elegida: solo las llevan guitarras y bajos', () => {
  it.each(['Batería', 'Voz', 'Teclado'])('%s no lleva notas', (name) => {
    expect(notesOf('quintet.gp', name)).toEqual([]);
  });
});

describe('Compases con el signo de repetir', () => {
  const frets = (name: string) =>
    parseScore(readTestScore('simile-bars.gp'))
      .tracks.find((track) => track.name === name)!
      .notes.map(({ bar, position, fret }) => [bar, position, fret]);

  it('el signo simple repite las notas del compás anterior, también dos veces seguidas', () => {
    const four = (bar: number) => [0, 1, 2, 3].map((position) => [bar, position, position + 1]);
    expect(frets('Uno')).toEqual([...four(1), ...four(2), ...four(3), [4, 0, 5], [5, 0, 6], [6, 0, 7]]);
  });

  it('el signo doble repite las de los dos compases anteriores', () => {
    expect(frets('Dos')).toEqual([[1, 0, 1], [2, 0, 2], [3, 0, 1], [4, 0, 2], [5, 0, 5], [6, 0, 6]]);
  });
});
