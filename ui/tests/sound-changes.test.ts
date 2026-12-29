import { describe, expect, it } from 'vitest';
import { parseScore, type Track } from '../src/score-reader';
import { createTimeline } from '../src/timeline';
import { readTestScore } from './helpers';

// Los programas MIDI van desde 0: 27 es la guitarra limpia; 30, la distorsión, y 33, el bajo.
const CLEAN = 27;
const DISTORTION = 30;

const DECIMALS = 4;

const open = (file = 'sound-changes.gp') => parseScore(readTestScore(file));

const trackOf = (name: string): Track => open().tracks.find((track) => track.name === name)!;

/** Compás, posición en negras y programa de cada sonido, en orden. En los simultáneos, primero el más grave. */
const programsOf = ({ sounds }: Track) =>
  [...sounds]
    .sort((a, b) => a.bar - b.bar || a.position - b.position || a.key - b.key)
    .map(({ bar, position, program }) => [bar, position, program]);

const near = (value: number) => expect.closeTo(value, DECIMALS);

/** Lo que se espera de un compás con una negra en cada pulso. */
const quarters = (bar: number, ...programs: number[]) =>
  programs.map((program, position) => [bar, near(position), program]);

describe('Cambiar de sonido donde lo marca la partitura', () => {
  it('De limpia a distorsión: la nota del segundo 3,500 suena limpia, y la del 4,000 y las siguientes, con distorsión', () => {
    const score = open();
    const guitar = score.tracks.findIndex(({ name }) => name === 'Limpia y distorsión');
    const heard = createTimeline(score).soundEvents(guitar);

    expect(heard.map(({ start, program }) => [start, program])).toEqual(
      Array.from({ length: 16 }, (_, beat) => [near(beat / 2), beat < 8 ? CLEAN : DISTORTION]),
    );
  });

  it('Cambio a mitad de compás, y después varios seguidos: cada nota usa el último hasta su posición', () => {
    expect(programsOf(trackOf('Varios seguidos'))).toEqual([
      ...quarters(1, CLEAN, CLEAN, DISTORTION, DISTORTION),
      ...quarters(2, 29, 25, 25, CLEAN),
    ]);
  });

  it.each([
    { name: 'Dos voces', before: CLEAN, after: DISTORTION },
    { name: 'Dos pentagramas', before: 0, after: 48 },
  ])('Varias voces y pentagramas: $name, con el cambio escrito en el segundo', ({ name, before, after }) => {
    expect(programsOf(trackOf(name))).toEqual([
      [1, near(0), before],
      [1, near(0), before],
      [1, near(2), after],
      [1, near(3), after],
    ]);
  });

  it('un adorno que se toca sobre el pulso del cambio ya suena con el sonido nuevo', () => {
    // El adorno ocupa el principio del pulso, y la nota del cambio empieza después.
    expect(programsOf(trackOf('Con adorno'))).toEqual([
      ...quarters(1, CLEAN, CLEAN, CLEAN, CLEAN),
      [2, near(0), DISTORTION],
      [2, near(0.125), DISTORTION],
      [2, near(1), DISTORTION],
    ]);
  });

  it('en un compás con el signo de repetir (%), cuenta la posición en ese compás y no en el que copia', () => {
    expect(programsOf(trackOf('Con %'))).toEqual([
      ...quarters(1, CLEAN, CLEAN, CLEAN, CLEAN),
      ...quarters(2, CLEAN, CLEAN, DISTORTION, DISTORTION),
      ...quarters(3, DISTORTION, DISTORTION, DISTORTION, DISTORTION),
    ]);
  });

  it('con swing, una nota escrita antes del cambio conserva el sonido anterior aunque suene después', () => {
    // La segunda corchea está escrita en 0,5, suena en 0,667 y el cambio está escrito en 0,625.
    expect(programsOf(trackOf('Swing'))).toEqual([
      [5, near(0), CLEAN],
      [5, near(2 / 3), CLEAN],
      [5, near(1), DISTORTION],
      [5, near(5 / 3), DISTORTION],
    ]);
  });

  it('un cambio con un programa fuera de 0 a 127 se descarta y sigue el sonido anterior', () => {
    expect(programsOf(trackOf('Fuera de MIDI'))).toEqual(quarters(1, CLEAN, DISTORTION, DISTORTION, DISTORTION));
  });

  it.each(['sound-changes.gp3', 'sound-changes.gp4', 'sound-changes.gp5'])(
    '%s: lee los cambios de la tabla de mezcla',
    (file) => {
      expect(programsOf(open(file).tracks[0]!)).toEqual([
        ...quarters(1, CLEAN, CLEAN, DISTORTION, DISTORTION),
        ...quarters(2, CLEAN, CLEAN, CLEAN, CLEAN),
        ...quarters(3, DISTORTION, DISTORTION, DISTORTION, DISTORTION),
        ...quarters(4, DISTORTION, DISTORTION, DISTORTION, DISTORTION),
      ]);
    },
  );
});

describe('Las notas que sonaban terminan con su sonido', () => {
  it('Nota ligada sobre el cambio: suena una sola vez, limpia hasta el final de la ligada', () => {
    const sounds = trackOf('Ligada').sounds.map(({ bar, position, duration, program }) => [bar, position, duration, program]);

    expect(sounds).toEqual([
      [1, near(0), near(2), CLEAN],
      [1, near(2), near(3), CLEAN],
      [2, near(1), near(1), DISTORTION],
    ]);
  });
});

describe('Las pistas sin cambios suenan igual', () => {
  it('Pista sin cambios junto a otra que cambia: el bajo suena entero con el 33, con sus instantes, tonos e intensidades', () => {
    const score = open();
    const bass = score.tracks.findIndex(({ name }) => name === 'Bajo');

    expect(createTimeline(score).soundEvents(bass)).toEqual(
      Array.from({ length: 16 }, (_, beat) => ({
        start: near(beat / 2),
        duration: near(0.5),
        key: 43,
        velocity: 95,
        program: 33,
      })),
    );
  });

  it('Nombre en la lista de pistas: el del instrumento inicial', () => {
    // Empieza con el piano (0) y cambia a cuerdas (48).
    expect(trackOf('Dos pentagramas').instrument).toBe('Teclado');
  });
});
