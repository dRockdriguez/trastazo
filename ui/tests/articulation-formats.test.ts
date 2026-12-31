import { describe, expect, it } from 'vitest';
import { parseScore, type Note, type Techniques } from '../src/score-reader';
import { readTestScore } from './helpers';

/** Las notas de cada pista con lo que se dibuja de ellas. */
const read = (extension: string) =>
  parseScore(readTestScore(`articulations.${extension}`)).tracks.map(({ name, notes }) => ({
    name,
    notes: notes.map(({ bar, position, duration, string, fret, techniques }) => ({
      bar,
      position,
      duration,
      string,
      fret,
      techniques,
    })),
  }));

type Drawn = Pick<Note, 'bar' | 'position' | 'string' | 'techniques'>;
/** Cambia las técnicas de una nota del `.gp` por las que se esperan en otro formato. */
type Limit = (track: string, note: Drawn) => Techniques;

/** Ninguno de los antiguos guarda el vibrato amplio, los slides de púa ni el ligado con la mano izquierda. */
const oldFormat: Limit = (track, { bar, position, techniques = {} }) => {
  const kept = { ...techniques };
  if (kept.vibrato) kept.vibrato = kept.vibrato.map((span) => ({ ...span, wide: false }));
  if (track === 'Slide suelto' && bar === 2) delete kept.slideOut;
  if (track === 'Letras' && bar === 2 && position === 1) delete kept.touch;
  return kept;
};

/**
 * `.gp3` tampoco guarda el palm mute ni las entradas y salidas de slide, y el vibrato es de todo el beat. Sí guarda
 * el slide que no tiene nota a la que ir, el del compás 3 de «Slide suelto».
 */
const gp3: Limit = (track, note) => {
  const { slideIn: _in, slideOut, palmMute: _muted, ...kept } = oldFormat(track, note);
  if (track === 'Slide suelto' && note.bar === 3 && slideOut) Object.assign(kept, { slideOut });
  const inVibratoChord = track === 'Combinadas' && note.position === 1;
  return inVibratoChord ? { ...kept, vibrato: [{ from: 0, to: 1, wide: false }] } : kept;
};

const limited = (limit: Limit) =>
  read('gp').map(({ name, notes }) => ({
    name,
    notes: notes.map((note) => {
      const techniques = limit(name, note);
      return { ...note, techniques: Object.keys(techniques).length > 0 ? techniques : undefined };
    }),
  }));

describe('Técnicas en cualquier formato y vista: cinco formatos', () => {
  it('.gpx: las mismas que el .gp', () => {
    expect(read('gpx')).toEqual(read('gp'));
  });

  it.each(['gp5', 'gp4'])('.%s: las que guarda, en la misma nota y en el mismo instante', (extension) => {
    expect(read(extension)).toEqual(limited(oldFormat));
  });

  it('.gp3: las que guarda, en la misma nota y en el mismo instante', () => {
    expect(read('gp3')).toEqual(limited(gp3));
  });
});
