import { importer, Settings } from '@coderline/alphatab';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseScore, type Score, type Sound, type Track } from '../src/score-reader';
import { createTimeline } from '../src/timeline';
import { readTestScore } from './helpers';

// Con 4 decimales el error admitido es de 0,05 ms, o menor que un tick de alphaTab; la spec permite 1 ms.
const DECIMALS = 4;

const open = (file: string) => parseScore(readTestScore(file));

const trackOf = (file: string, name: string): Track => open(file).tracks.find((track) => track.name === name)!;

/** Compás, posición y duración en negras, y tono de cada sonido. Los simultáneos no tienen un orden acordado. */
const melody = ({ sounds }: Track) =>
  [...sounds]
    .sort((a, b) => a.bar - b.bar || a.position - b.position || a.key - b.key)
    .map(({ bar, position, duration, key }) => [bar, position, duration, key]);

const rows = (...values: number[][]) => values.map((row) => row.map((value) => expect.closeTo(value, DECIMALS)));

/** Segundo, duración en segundos y tono de lo que suena en una pista. */
const heard = (score: Score, track = 0) =>
  createTimeline(score)
    .soundEvents(track)
    .map(({ start, duration, key }) => [start, duration, key]);

const heardIn = (file: string, name: string) => {
  const score = open(file);
  return heard(
    score,
    score.tracks.findIndex((track) => track.name === name),
  );
};

const sound = (bar: number, position: number, duration: number, key: number, velocity = 95): Sound => ({
  bar,
  position,
  duration,
  key,
  velocity,
  program: 0,
});

const trackWith = (sounds: Sound[]): Track => ({
  name: 'Teclado',
  instrument: 'Teclado',
  kind: 'other',
  strings: [],
  notes: [],
  hits: [],
  missingSounds: [],
  program: 0,
  isPercussion: false,
  gain: 1,
  sounds,
});

/** Partitura en 4/4 a 120 con una pista por cada lista de sonidos. */
const scoreWith = (bars: number, tracks: Sound[][], changes: Partial<Score> = {}): Score => ({
  title: '',
  artist: '',
  bars,
  tracks: tracks.map(trackWith),
  tempos: [{ bar: 1, position: 0, beatsPerMinute: 120 }],
  playOrder: Array.from({ length: bars }, (_, i) => i + 1),
  durations: Array.from({ length: bars }, () => 4),
  timeSignatures: Array.from({ length: bars }, () => ({ numerator: 4, denominator: 4 })),
  ...changes,
});

describe('Oír las pistas activadas: Cinco pistas', () => {
  it('cada una lleva su instrumento, también la voz y el teclado', () => {
    const { tracks } = open('quintet.gp');

    expect(tracks.map(({ isPercussion }) => isPercussion)).toEqual([false, false, true, false, false]);
    expect(tracks.filter((track) => !track.isPercussion).map(({ program }) => program)).toEqual([29, 33, 52, 4]);
  });

  it.each([
    { name: 'Guitarra solista', key: 64 },
    { name: 'Bajo', key: 43 },
    { name: 'Batería', key: 35 },
    { name: 'Voz', key: 60 },
    { name: 'Teclado', key: 60 },
  ])('$name: suenan sus cuatro negras de cada compás', ({ name, key }) => {
    const quarters = [1, 2, 3, 4, 5, 6, 7, 8].flatMap((bar) => [0, 1, 2, 3].map((position) => [bar, position, 1, key]));

    expect(melody(trackOf('quintet.gp', name))).toEqual(rows(...quarters));
  });

  it('suenan los dos pentagramas de un teclado', () => {
    expect(melody(trackOf('sounds.gp', 'Dos pentagramas'))).toEqual(rows([1, 0, 4, 52], [1, 0, 4, 60]));
  });

  it.each([
    { volume: 0, gain: 0 },
    { volume: 8, gain: 0.5 },
    { volume: 16, gain: 1 },
  ])('el volumen $volume del archivo es una ganancia de $gain', ({ volume, gain }) => {
    expect(trackOf('sounds.gp', `Volumen ${volume}`).gain).toBeCloseTo(gain, DECIMALS);
  });
});

afterEach(() => vi.restoreAllMocks());

/** Una pista de piano escrita en alphaTex, que se da ya leída, para lo que no está en los archivos de prueba. */
function pianoFromTex(content: string): Track {
  const reader = new importer.AlphaTexImporter();
  reader.initFromString(`\\track "Piano" ${content}`, new Settings());
  vi.spyOn(importer.ScoreLoader, 'loadScoreFromBytes').mockReturnValue(reader.readScore());
  return open('quintet.gp').tracks[0]!;
}

describe('Pentagramas que no suenan', () => {
  // Los archivos de Guitar Pro no guardan este dato.
  it.each(['alternate', 'cue', 'ossia', 'editorial'])('uno de tipo "%s" no añade sonidos', (role) => {
    const piano = pianoFromTex(
      `\\staff{score} \\instrument 0 :1 C4 \\staff{score} \\staffRole ${role} :1 E4`,
    );

    expect(melody(piano)).toEqual(rows([1, 0, 4, 60]));
  });
});

describe('Todas las piezas de la batería', () => {
  it('Cencerro: suenan la caja, los cencerros y la conga grave, cada uno en su instante', () => {
    expect(heardIn('drums.gp', 'Cencerro').map(([start, , key]) => [start, key])).toEqual(
      rows([0, 38], [0.5, 56], [1, 56], [1.5, 64]),
    );
  });

  it('las congas que alphaTab no marca como batería son percusión y suenan como conga grave', () => {
    const congas = trackOf('congas.gp', 'Congas');

    expect(congas.isPercussion).toBe(true);
    expect(congas.sounds).toHaveLength(32);
    expect(new Set(congas.sounds.map(({ key }) => key))).toEqual(new Set([64]));
  });

  it('una ligada sin nota de origen no suena', () => {
    expect(trackOf('orphan-ties.gp5', 'Batería').sounds.map(({ key, position }) => [key, position])).toEqual(
      rows([38, 0], [38, 2]),
    );
  });
});

describe('Las pistas sin cambios suenan igual', () => {
  // Al guardar en .gp, alphaTab pierde los cambios de instrumento de la batería.
  it('la percusión usa siempre su juego inicial, aunque la partitura marque un cambio', () => {
    const { isPercussion, sounds } = pianoFromTex(
      '\\instrument percussion \\articulation defaults :4 "Kick (hit)" "Kick (hit)"{instrument 30} "Kick (hit)" r',
    );

    expect(isPercussion).toBe(true);
    expect(sounds.map(({ program }) => program)).toEqual([0, 0, 0]);
  });
});

describe('Tono de cada nota', () => {
  it('cuenta la afinación de la pista y la cejilla', () => {
    // Un tono por debajo de la normal y con la cejilla en el 2: el Mi al aire y el Fa grave del traste 3.
    expect(melody(trackOf('sounds.gp', 'Cejilla'))).toEqual(rows([1, 0, 1, 64], [1, 1, 1, 41]));
  });

  it('cuenta los armónicos naturales y artificiales', () => {
    expect(melody(trackOf('sounds.gp', 'Armónicos'))).toEqual(rows([1, 0, 1, 76], [1, 1, 1, 57]));
  });
});

describe('Intensidad de cada nota', () => {
  const velocities = (bar: number) =>
    trackOf('sounds.gp', 'Intensidad')
      .sounds.filter((item) => item.bar === bar)
      .map(({ velocity }) => velocity);

  it('va de 15 en ppp a 127 en fff', () => {
    expect(velocities(1)).toEqual([15, 31, 47, 63, 79, 95, 111, 127]);
  });

  it('sube un paso en las acentuadas, sin pasar de 127, y baja uno en las fantasma', () => {
    // mf acentuada, mf fantasma, mf y fff acentuada.
    expect(velocities(2)).toEqual([95, 63, 79, 127]);
  });

  it('una nota fuera de lo que admite MIDI suena en la octava más cercana, para no perder la canción', () => {
    const { sounds } = pianoFromTex('\\staff{score} \\instrument 0 :4 C9 G9 A9 B9');

    const keys = sounds.map(({ key }) => key);
    expect(Math.max(...keys)).toBeLessThanOrEqual(127);
    expect(keys.map((key) => key % 12)).toEqual([0, 7, 9, 11]);
  });

  it('sube dos pasos en las de acento fuerte', () => {
    const { sounds } = pianoFromTex('\\staff{score} \\instrument 0 :4 C4{dy mf} C4{dy mf hac} r r');

    expect(sounds.map(({ velocity }) => velocity)).toEqual([79, 111]);
  });

  it('la intensidad que trae el archivo manda tal cual sobre la dinámica y el acento', () => {
    const { sounds } = pianoFromTex(
      '\\staff{score} \\instrument 0 :4 C4{dy ppp playbackvelocity 100} C4{dy fff hac playbackvelocity 7} r r',
    );

    expect(sounds.map(({ velocity }) => velocity)).toEqual([100, 7]);
  });

  it('una nota con intensidad 0 no suena', () => {
    expect(melody(trackOf('sounds.gp', 'Sin intensidad'))).toEqual(rows([1, 0, 1, 60], [1, 2, 1, 64]));
  });

  it('llega a lo que suena en la canción', () => {
    const score = scoreWith(1, [[sound(1, 0, 1, 60, 31), sound(1, 1, 1, 60, 111)]]);

    expect(createTimeline(score).soundEvents(0).map(({ velocity }) => velocity)).toEqual([31, 111]);
  });
});

describe('Notas ligadas, muertas y repeticiones', () => {
  it('la ligada suena una sola vez, hasta el final de la última', () => {
    expect(melody(trackOf('ties.gp', 'Tres seguidas'))).toEqual(
      rows([1, 1, 1, 43], [1, 2, 1, 50], [1, 3, 3, 57], [2, 2, 1, 59]),
    );
  });

  it('la muerta dura 0,050 s como mucho, a cualquier tempo, y la normal no se acorta', () => {
    // Negra muerta y negra normal a 120; semifusa muerta a 120, que ya dura menos; y negra muerta a 60.
    expect(heardIn('sounds.gp', 'Muertas')).toEqual(
      rows([0, 0.05, 50], [1, 0.5, 55], [2, 0.03125, 50], [4, 0.05, 50]),
    );
  });

  it('las notas de un compás con el signo de repetir (%) vuelven a sonar', () => {
    const keys = trackOf('simile-bars.gp', 'Uno').sounds.map(({ bar, key }) => [bar, key]);

    expect(keys.filter(([bar]) => bar! <= 3)).toEqual(
      [1, 2, 3].flatMap((bar) => [65, 66, 67, 68].map((key) => [bar, key])),
    );
  });

  it('Repetición con cambio de tempo: la segunda vuelta suena a los 9,333, 11,333, 13,333 y 16,000 s', () => {
    const score = scoreWith(4, [[1, 2, 3, 4].map((bar) => sound(bar, 0, 1, 60 + bar))], {
      playOrder: [1, 2, 3, 4, 1, 2, 3, 4],
      tempos: [
        { bar: 1, position: 0, beatsPerMinute: 120 },
        { bar: 3, position: 0, beatsPerMinute: 90 },
      ],
    });

    expect(heard(score)).toEqual(
      rows(
        [0, 0.5, 61],
        [2, 0.5, 62],
        [4, 2 / 3, 63],
        [6 + 2 / 3, 2 / 3, 64],
        [9 + 1 / 3, 0.5, 61],
        [11 + 1 / 3, 0.5, 62],
        [13 + 1 / 3, 2 / 3, 63],
        [16, 2 / 3, 64],
      ),
    );
  });
});

describe('Ritmo con swing', () => {
  it('la primera corchea de cada negra dura 2/3 y la segunda, 1/3', () => {
    const firstBar = melody(trackOf('swing.gp', 'Corcheas')).filter(([bar]) => bar === 1);

    expect(firstBar).toEqual(
      rows(...[0, 1, 2, 3].flatMap((beat) => [[1, beat, 2 / 3, 55], [1, beat + 2 / 3, 1 / 3, 55]])),
    );
  });
});

describe('Dos notas del mismo tono que coinciden en una pista', () => {
  it('la primera termina donde empieza la segunda, y si empiezan a la vez queda una, la más larga y fuerte', () => {
    // Compás 1: redonda y, en otra voz, una negra en el segundo pulso. Compás 2: blanca en p y negra en ff.
    const score = open('sounds.gp');
    const index = score.tracks.findIndex(({ name }) => name === 'Dos voces');

    expect(heard(score, index)).toEqual(rows([0, 0.5, 60], [0.5, 0.5, 60], [2, 1, 60]));
    expect(createTimeline(score).soundEvents(index)[2]!.velocity).toBe(111);
  });

  it('también si la primera viene del compás anterior de una repetición', () => {
    const score = scoreWith(2, [[sound(1, 0, 6, 60)]], { playOrder: [1, 1, 2] });

    expect(heard(score)).toEqual(rows([0, 2, 60], [2, 3, 60]));
  });

  it('las de otro tono y las de otra pista no se acortan', () => {
    const score = scoreWith(1, [[sound(1, 0, 4, 60), sound(1, 1, 1, 61)], [sound(1, 1, 1, 60)]]);

    expect(heard(score)).toEqual(rows([0, 2, 60], [0.5, 0.5, 61]));
    expect(heard(score, 1)).toEqual(rows([0.5, 0.5, 60]));
  });
});

describe('Cada nota suena al llegar a la línea', () => {
  it('lo que suena sale en orden aunque la partitura no lo esté', () => {
    const score = scoreWith(2, [[sound(2, 0, 1, 62), sound(1, 2, 1, 61), sound(1, 0, 1, 60)]]);

    expect(heard(score).map(([, , key]) => key)).toEqual([60, 61, 62]);
  });

  it('un adorno de una pista que no se dibuja, antes del primer compás, retrasa todas a la vez', () => {
    const score = scoreWith(1, [[sound(1, -0.125, 0.125, 60), sound(1, 0, 1, 62)], [sound(1, 0, 1, 64)]]);
    score.tracks[1]!.notes = [{ bar: 1, position: 0, duration: 1, string: 1, fret: 0, dead: false, key: 28, unpicked: false }];
    const line = createTimeline(score);

    expect(heard(score)).toEqual(rows([0, 0.0625, 60], [0.0625, 0.5, 62]));
    expect(heard(score, 1)).toEqual(rows([0.0625, 0.5, 64]));
    expect(line.events(1)[0]!.start).toBeCloseTo(0.0625, DECIMALS);
    expect(line.duration).toBeCloseTo(2.0625, DECIMALS);
  });

  it.each(['demo.gp', 'drum-kit.gp'])('%s: todo lo que se dibuja suena en ese mismo instante', (file) => {
    const score = open(file);
    const line = createTimeline(score);

    score.tracks.forEach((_, index) => {
      const drawn = [...line.events(index), ...line.drumEvents(index)].map(({ start }) => start);
      const sounding = line.soundEvents(index).map(({ start }) => start);

      expect(drawn.length).toBeGreaterThan(0);
      expect(drawn.filter((start) => !sounding.some((other) => Math.abs(other - start) < 0.00005))).toEqual([]);
    });
  });
});
