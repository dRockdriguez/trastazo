import { describe, expect, it } from 'vitest';
import { parseScore } from '../src/score-reader';
import { readTestScore } from './helpers';

type Row = [bar: number, position: number, duration: number, string: number, fret: number];

/** Compás desde 1, posición y duración en negras, cuerda (1 = la más grave) y traste. */
const notes = (...rows: Row[]) =>
  rows.map(([bar, position, duration, string, fret]) => ({
    bar,
    position,
    duration,
    string,
    fret,
    dead: false,
  }));

/** Sin la altura ni si se pica, que se comprueban en `score-reader.test.ts`. */
const notesOf = (name: string) =>
  parseScore(readTestScore('ties.gp'))
    .tracks.find((track) => track.name === name)!
    .notes.map(({ key: _key, unpicked: _unpicked, ...note }) => note);

describe('Nota ligada: alarga la anterior y no aparece como nota nueva', () => {
  it('dentro del compás; la siguiente en el mismo traste, sin ligar, sí es nueva', () => {
    expect(notesOf('Mismo compás')).toEqual(notes([1, 0, 2, 3, 5], [1, 2, 1, 3, 5], [1, 3, 1, 3, 7]));
  });

  it('de un compás al siguiente: la duración pasa del final del compás', () => {
    expect(notesOf('Compás siguiente')).toEqual(notes([1, 0, 2, 1, 3], [1, 2, 3, 2, 5], [2, 1, 1, 2, 7]));
  });

  it('tres seguidas: la primera suma las dos ligadas', () => {
    expect(notesOf('Tres seguidas')).toEqual(
      notes([1, 1, 1, 1, 3], [1, 2, 1, 2, 5], [1, 3, 3, 3, 7], [2, 2, 1, 3, 9]),
    );
  });

  it('en un acorde: solo se alarga la nota ligada y las demás son nuevas', () => {
    expect(notesOf('Acorde')).toEqual(
      notes([1, 0, 2, 2, 7], [1, 0, 4, 3, 5], [1, 0, 2, 4, 4], [1, 2, 2, 2, 9], [1, 2, 2, 4, 6]),
    );
  });
});
