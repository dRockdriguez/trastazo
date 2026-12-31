import { describe, expect, it } from 'vitest';
import type { DrumPiece, HiHatStroke } from '../src/drums';
import { parseScore, type DrumHit } from '../src/score-reader';
import { readTestScore } from './helpers';
import { createTimeline } from '../src/timeline';

type Row = [bar: number, position: number, piece: DrumPiece, hiHatStroke?: HiHatStroke];

/** Compás desde 1, posición en negras, pieza y, en el charles, cómo se toca. */
const hits = (...rows: Row[]) =>
  // Con 4 decimales el error admitido es menor que un tick de alphaTab.
  rows.map(([bar, position, piece, hiHatStroke = null]) => ({
    bar,
    position: expect.closeTo(position, 4),
    piece,
    hiHatStroke,
  }));

const trackOf = (file: string, name: string) =>
  parseScore(readTestScore(file)).tracks.find((track) => track.name === name)!;

/** Los golpes simultáneos no tienen un orden acordado: aquí se ordenan por el nombre de la pieza. */
const sorted = (list: DrumHit[]) =>
  [...list].sort((a, b) => a.bar - b.bar || a.position - b.position || a.piece.localeCompare(b.piece));

const hitsOf = (name: string) => sorted(trackOf('drums.gp', name).hits);

const missingSoundsOf = (name: string) => trackOf('drums.gp', name).missingSounds;

/** Un compás de charles en las corcheas, bombo en las negras 1 y 3 y caja en la 2 y la 4. */
const RHYTHM: Row[] = [
  [1, 0, 'hiHat', 'closed'],
  [1, 0, 'kick'],
  [1, 0.5, 'hiHat', 'closed'],
  [1, 1, 'hiHat', 'closed'],
  [1, 1, 'snare'],
  [1, 1.5, 'hiHat', 'closed'],
  [1, 2, 'hiHat', 'closed'],
  [1, 2, 'kick'],
  [1, 2.5, 'hiHat', 'closed'],
  [1, 3, 'hiHat', 'closed'],
  [1, 3, 'snare'],
  [1, 3.5, 'hiHat', 'closed'],
];

describe('Ver los golpes de la pista de batería', () => {
  it('Ritmo de charles, caja y bombo: cada golpe lleva su compás y su posición', () => {
    expect(hitsOf('Ritmo')).toEqual(hits(...RHYTHM));
  });

  it('Dos golpes a la vez: charles y caja, y caja y bombo, conservan los dos', () => {
    expect(hitsOf('A la vez')).toEqual(
      hits([1, 0, 'hiHat', 'closed'], [1, 0, 'snare'], [1, 1, 'kick'], [1, 1, 'snare']),
    );
  });

  it('dos golpes de la misma pieza en el mismo instante cuentan como uno', () => {
    expect(hitsOf('Repetidos')).toEqual(hits([1, 0, 'kick'], [1, 1, 'crash'], [1, 2, 'kick']));
  });

  it('dos formas del charles a la vez dan un golpe, sin depender del orden: manda el pie y después el abierto', () => {
    expect(hitsOf('Charles a la vez')).toEqual(
      hits([1, 0, 'hiHat', 'pedal'], [1, 1, 'hiHat', 'pedal'], [1, 2, 'hiHat', 'open'], [1, 3, 'hiHat', 'open']),
    );
  });

  it.each(['gp3', 'gp4', 'gp5'])('una ligada sin nota de origen no da un golpe ni un aviso: .%s', (extension) => {
    const { hits: drumHits, missingSounds } = trackOf(`orphan-ties.${extension}`, 'Batería');
    expect(drumHits).toEqual(hits([1, 0, 'snare'], [1, 2, 'snare']));
    expect(missingSounds).toEqual([]);
  });

  it('los compases con % repiten los golpes del anterior o de los dos anteriores', () => {
    expect(hitsOf('Con %')).toEqual(
      hits(
        [1, 0, 'kick'],
        [1, 1, 'snare'],
        [2, 0, 'kick'],
        [2, 1, 'snare'],
        [3, 0, 'ride'],
        [4, 1, 'crash'],
        [5, 0, 'ride'],
        [6, 1, 'crash'],
      ),
    );
  });

  it('con swing, la segunda corchea de cada negra se retrasa', () => {
    expect(hitsOf('Swing')).toEqual(hits([7, 0, 'snare'], [7, 2 / 3, 'snare'], [7, 1, 'snare'], [7, 5 / 3, 'snare']));
  });

  it('una nota ligada no da un golpe nuevo, ni dentro del compás ni en el siguiente', () => {
    expect(hitsOf('Ligadas')).toEqual(hits([1, 0, 'snare'], [1, 2, 'snare'], [1, 3, 'crash'], [2, 1, 'kick']));
  });

  it.each(['Guitarra solista', 'Bajo'])('%s no lleva golpes', (name) => {
    expect(trackOf('quintet.gp', name).hits).toEqual([]);
  });
});

describe('Carriles de la batería: pieza de cada sonido', () => {
  const piecesIn = (bar: number) =>
    hitsOf('Piezas')
      .filter((hit) => hit.bar === bar)
      .map(({ piece }) => piece);

  it.each<{ scenario: string; bar: number; pieces: DrumPiece[] }>([
    { scenario: 'los dos bombos', bar: 1, pieces: ['kick', 'kick'] },
    { scenario: 'las cinco formas de tocar la caja', bar: 2, pieces: ['snare', 'snare', 'snare', 'snare', 'snare'] },
    {
      scenario: 'Más de tres toms: del más agudo al más grave, dos en cada tom',
      bar: 3,
      pieces: ['highTom', 'highTom', 'midTom', 'midTom', 'floorTom', 'floorTom'],
    },
    {
      scenario: 'Otros platos: segundo crash, splash, china, crash apagado y plato invertido van al crash',
      bar: 4,
      pieces: ['crash', 'crash', 'crash', 'crash', 'crash', 'crash'],
    },
    { scenario: 'las cuatro formas de tocar el ride', bar: 5, pieces: ['ride', 'ride', 'ride', 'ride'] },
  ])('$scenario', ({ bar, pieces }) => {
    expect(piecesIn(bar)).toEqual(pieces);
  });
});

describe('Forma de los golpes de batería', () => {
  it('Tres formas de tocar el charles: abierto, entreabierto (que cuenta como abierto), cerrado y pisado', () => {
    expect(hitsOf('Piezas').filter((hit) => hit.bar === 6)).toEqual(
      hits([6, 0, 'hiHat', 'open'], [6, 1, 'hiHat', 'open'], [6, 2, 'hiHat', 'closed'], [6, 3, 'hiHat', 'pedal']),
    );
  });
});

describe('Aviso de los sonidos que faltan', () => {
  it('Cencerro y congas: solo la caja da golpes, y cada sonido que falta se nombra una vez', () => {
    expect(hitsOf('Cencerro')).toEqual(hits([1, 0, 'snare']));
    expect(missingSoundsOf('Cencerro')).toEqual(['cencerro', 'conga grave']);
  });

  it('los nombres van en el orden en que aparecen en la partitura', () => {
    expect(missingSoundsOf('Desordenados')).toEqual(['conga grave', 'cencerro', 'conga aguda']);
  });

  it('los sonidos que usan un número MIDI de la batería sin ser de ella faltan, cada uno con su nombre', () => {
    expect(hitsOf('De otros instrumentos')).toEqual([]);

    // Gran casa, platos de orquesta, árbol de campanas, cascabel, campanilla y metrónomo (dos sonidos).
    const names = missingSoundsOf('De otros instrumentos');
    expect(names).toHaveLength(6);
    expect(new Set(names).size).toBe(6);
    expect(names.filter((name) => name.includes('MIDI'))).toEqual([]);
  });

  it('dos sonidos distintos con el mismo número MIDI, el golpe y la conga, llevan nombres distintos', () => {
    const names = missingSoundsOf('Golpe y conga');

    expect(names).toHaveLength(2);
    expect(names[0]).not.toBe(names[1]);
  });

  it('un sonido sin nombre se muestra con su número MIDI', () => {
    expect(hitsOf('Sin nombre')).toEqual([]);
    expect(missingSoundsOf('Sin nombre')).toEqual(['sonido MIDI 27']);
  });

  it.each(['similar-instruments.gp', 'congas.gp'])('Pista solo de congas: %s no da golpes y nombra la conga', (file) => {
    const { hits: found, missingSounds } = trackOf(file, 'Congas');

    expect(found).toEqual([]);
    expect(missingSounds).toEqual(['conga grave']);
  });

  it.each(['Ritmo', 'Piezas'])('Pista sin sonidos que falten: %s', (name) => {
    expect(missingSoundsOf(name)).toEqual([]);
  });
});

describe('Los cinco formatos', () => {
  it.each(['drum-kit.gp3', 'drum-kit.gp4', 'drum-kit.gp5', 'drum-kit.gpx', 'drum-kit.gp'])(
    '%s da los mismos golpes, con todas las piezas',
    (file) => {
      const { hits: found, missingSounds } = trackOf(file, 'Batería');

      expect(sorted(found)).toEqual(
        hits(
          ...RHYTHM,
          [2, 0, 'kick'],
          [2, 0.5, 'kick'],
          [2, 1, 'snare'],
          [2, 1.5, 'snare'],
          [2, 2, 'snare'],
          [2, 2.5, 'hiHat', 'closed'],
          [2, 3, 'hiHat', 'pedal'],
          [2, 3.5, 'hiHat', 'open'],
          [3, 0, 'highTom'],
          [3, 0.5, 'highTom'],
          [3, 1, 'midTom'],
          [3, 1.5, 'midTom'],
          [3, 2, 'floorTom'],
          [3, 2.5, 'floorTom'],
          [3, 3, 'crash'],
          [3, 3.5, 'crash'],
          [4, 0, 'crash'],
          [4, 0.5, 'crash'],
          [4, 1, 'ride'],
          [4, 1.5, 'ride'],
          [4, 2, 'ride'],
        ),
      );
      expect(missingSounds).toEqual([]);
    },
  );
});

describe('Golpes de adorno', () => {
  it('Flam: el golpe de adorno queda marcado y se sigue dibujando', () => {
    const { hits: drumHits, missingSounds } = trackOf('flam.gp', 'Flam');

    expect(drumHits.map(({ piece, grace }) => [piece, grace === true])).toEqual([
      ['snare', true],
      ['snare', false],
    ]);
    expect(drumHits[0]!.position).toBeLessThan(drumHits[1]!.position);
    expect(missingSounds).toEqual(['cencerro']);
  });

  it('el adorno llega marcado a la canción', () => {
    const score = parseScore(readTestScore('flam.gp'));

    expect(createTimeline(score).drumEvents(0).map(({ grace }) => grace === true)).toEqual([true, false]);
  });
});
