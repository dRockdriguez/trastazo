import { describe, expect, it } from 'vitest';
import { parseScore, type DrumHit, type TimeSignature, type Note, type Score, type Tempo } from '../src/score-reader';
import { createTimeline } from '../src/timeline';
import { readTestScore } from './helpers';

// Con 4 decimales el error admitido es de 0,05 ms; la spec permite 1 ms.
const DECIMALS = 4;

const note = (bar: number, position: number, duration = 1): Note => ({
  bar,
  position,
  duration,
  string: 1,
  fret: bar,
  dead: false,
  key: 40 + bar,
  unpicked: false,
});

const tempo = (bar: number, position: number, beatsPerMinute: number): Tempo => ({
  bar,
  position,
  beatsPerMinute,
});

/** Una nota en cada negra de cada compás en 4/4. El traste es el número de compás. */
const quartersIn = (bars: number): Note[] =>
  Array.from({ length: bars * 4 }, (_, i) => note(Math.floor(i / 4) + 1, i % 4));

const track = (notes: Note[]) => ({
  name: 'Guitarra',
  instrument: 'Guitarra',
  kind: 'guitar' as const,
  strings: [40, 45, 50, 55, 59, 64],
  notes,
  hits: [],
  missingSounds: [],
  program: 29,
  isPercussion: false,
  gain: 1,
  sounds: [],
});

/** Partitura con una pista y compases de cuatro negras. Si no se dice otra cosa, es de 4/4, va a 120 y se toca seguida. */
function score(
  bars: number,
  options: { notes?: Note[]; tempos?: Tempo[]; playOrder?: number[]; timeSignatures?: TimeSignature[] } = {},
): Score {
  return {
    title: '',
    artist: '',
    bars,
    tracks: [track(options.notes ?? quartersIn(bars))],
    tempos: options.tempos ?? [tempo(1, 0, 120)],
    playOrder: options.playOrder ?? Array.from({ length: bars }, (_, i) => i + 1),
    durations: Array.from({ length: bars }, () => 4),
    timeSignatures: options.timeSignatures ?? Array.from({ length: bars }, () => ({ numerator: 4, denominator: 4 })),
  };
}

const FIRST_4_REPEATED = [1, 2, 3, 4, 1, 2, 3, 4, 5, 6, 7, 8];

describe('Cada nota llega en su momento', () => {
  it('Canción con tres tempos: 120, 90 desde el compás 3 y 140 desde la mitad del 5', () => {
    const line = createTimeline(
      score(5, { tempos: [tempo(1, 0, 120), tempo(3, 0, 90), tempo(5, 0.5, 140)] }),
    );
    const events = line.events(0);

    expect(events).toHaveLength(20);
    expect(events[8]!.start).toBeCloseTo(4, DECIMALS);
    expect(events[9]!.start).toBeCloseTo(4 + 60 / 90, DECIMALS); // 4,667
    expect(events[18]!.start).toBeCloseTo(4 + 10 * (60 / 90), DECIMALS); // 10,667
    expect(events[19]!.start).toBeCloseTo(4 + 10 * (60 / 90) + 60 / 140, DECIMALS); // 11,095
    expect(line.duration).toBeCloseTo(4 + 10 * (60 / 90) + 2 * (60 / 140), DECIMALS);
  });

  it('cada evento lleva la cuerda, el traste y si es muerta, y es de la pista pedida', () => {
    const twoTracks = score(1, { notes: [note(1, 0)] });
    twoTracks.tracks.push(track([{ bar: 1, position: 2, duration: 1, string: 4, fret: 12, dead: true, key: 62, unpicked: false }]));

    const events = createTimeline(twoTracks).events(1);

    expect(events).toEqual([
      { start: expect.closeTo(1, DECIMALS), duration: expect.closeTo(0.5, DECIMALS), string: 4, fret: 12, dead: true, key: 62, unpicked: false },
    ]);
  });
});

describe('Las repeticiones se tocan', () => {
  it('Trozo repetido: el compás 1 suena en 0 y en 8, y el 5 en 16', () => {
    const line = createTimeline(
      score(8, { playOrder: FIRST_4_REPEATED, notes: [note(1, 0), note(5, 0)] }),
    );
    const events = line.events(0);

    expect(events.map((event) => event.fret)).toEqual([1, 1, 5]);
    expect(events[0]!.start).toBeCloseTo(0, DECIMALS);
    expect(events[1]!.start).toBeCloseTo(8, DECIMALS);
    expect(events[2]!.start).toBeCloseTo(16, DECIMALS);
    expect(line.duration).toBeCloseTo(24, DECIMALS);
  });

  it.each([
    { scenario: 'Primera y segunda casilla', bars: 4, playOrder: [1, 2, 1, 3, 4] },
    { scenario: 'Salto al principio (Da Capo al Fine)', bars: 3, playOrder: [1, 2, 3, 1, 2] },
  ])('$scenario: las notas pasan en el orden en que se toca', ({ bars, playOrder }) => {
    const notes = Array.from({ length: bars }, (_, i) => note(i + 1, 0));
    const line = createTimeline(score(bars, { playOrder, notes }));
    const events = line.events(0);

    expect(events.map((event) => event.fret)).toEqual(playOrder);
    events.forEach((event, i) => expect(event.start).toBeCloseTo(i * 2, DECIMALS));
    expect(line.duration).toBeCloseTo(10, DECIMALS);
  });

  it('Cambio de tempo dentro de una repetición: la segunda vuelta empieza en 9,333 y su compás 2, en 11,333', () => {
    const line = createTimeline(
      score(4, {
        playOrder: [1, 2, 3, 4, 1, 2, 3, 4],
        tempos: [tempo(1, 0, 120), tempo(3, 0, 90)],
        notes: [note(1, 0), note(2, 0), note(3, 0), note(4, 0)],
      }),
    );
    const events = line.events(0);

    expect(events.map((event) => event.fret)).toEqual([1, 2, 3, 4, 1, 2, 3, 4]);
    expect(events[4]!.start).toBeCloseTo(4 + 8 * (60 / 90), DECIMALS); // 9,333
    expect(events[5]!.start).toBeCloseTo(6 + 8 * (60 / 90), DECIMALS); // 11,333
    expect(line.duration).toBeCloseTo(8 + 16 * (60 / 90), DECIMALS);
  });
});

describe('En cada punto, el sonido que le toca', () => {
  it('Repetición escrita: en cada vuelta, los compases 1 y 2 suenan limpios y el 3 y el 4, con distorsión', () => {
    const song = score(4, { playOrder: [1, 2, 3, 4, 1, 2, 3, 4] });
    song.tracks[0]!.sounds = [27, 27, 30, 30].map((program, index) => ({
      bar: index + 1,
      position: 0,
      duration: 1,
      key: 55,
      velocity: 95,
      program,
    }));

    expect(createTimeline(song).soundEvents(0)).toEqual(
      [27, 27, 30, 30, 27, 27, 30, 30].map((program, index) => ({
        start: expect.closeTo(index * 2, DECIMALS),
        duration: expect.closeTo(0.5, DECIMALS),
        key: 55,
        velocity: 95,
        program,
      })),
    );
  });
});

describe('Estela de las notas largas', () => {
  const onlyEvent = (bars: number, notes: Note[], tempos?: Tempo[]) => {
    const events = createTimeline(score(bars, { notes, tempos })).events(0);
    expect(events).toHaveLength(1);
    return events[0]!;
  };

  it('Nota larga: dos negras desde el segundo 2 terminan en el 3', () => {
    const event = onlyEvent(2, [note(2, 0, 2)]);

    expect(event.start).toBeCloseTo(2, DECIMALS);
    expect(event.start + event.duration).toBeCloseTo(3, DECIMALS);
  });

  it('Nota larga que cruza un cambio de tempo: cada parte dura según su tempo', () => {
    // Redonda: dos negras a 120 (1 s) y dos a 90 (1,333 s).
    const event = onlyEvent(1, [note(1, 0, 4)], [tempo(1, 0, 120), tempo(1, 0.5, 90)]);

    expect(event.start).toBeCloseTo(0, DECIMALS);
    expect(event.duration).toBeCloseTo(1 + 2 * (60 / 90), DECIMALS);
  });

  it('Nota ligada al compás siguiente, que va a otro tempo', () => {
    // Una negra a 120 al final del compás 2, ligada a otra a 90 al principio del 3.
    const event = onlyEvent(3, [note(2, 3, 2)], [tempo(1, 0, 120), tempo(3, 0, 90)]);

    expect(event.start).toBeCloseTo(3.5, DECIMALS);
    expect(event.duration).toBeCloseTo(0.5 + 60 / 90, DECIMALS);
  });
});

describe('Ver el compás actual', () => {
  const line = () => createTimeline(score(8, { playOrder: FIRST_4_REPEATED }));

  it.each([
    { seconds: 7, bar: 4 },
    { seconds: 9, bar: 1 },
    { seconds: 17, bar: 5 },
  ])('Compás en una repetición: en el segundo $seconds, el $bar', ({ seconds, bar }) => {
    expect(line().barAt(seconds)).toBe(bar);
  });

  it.each([
    { seconds: 0, bar: 1 },
    { seconds: 2, bar: 2 },
    { seconds: 8, bar: 1 },
    { seconds: 16, bar: 5 },
  ])('en el límite exacto, segundo $seconds, da el compás que empieza: $bar', ({ seconds, bar }) => {
    expect(line().barAt(seconds)).toBe(bar);
  });

  it('al final de la canción da el último compás', () => {
    expect(line().barAt(24)).toBe(8);
  });
});

describe('Con una partitura leída de un archivo', () => {
  it('Trozo repetido y compás en una repetición: repeats.gp', () => {
    const line = createTimeline(parseScore(readTestScore('repeats.gp')));
    const starts = line.events(0).map((event) => event.start);

    expect(line.duration).toBeCloseTo(24, DECIMALS);
    for (const seconds of [0, 8, 16]) expect(starts).toContainEqual(expect.closeTo(seconds, DECIMALS));
    expect([7, 9, 17].map((seconds) => line.barAt(seconds))).toEqual([4, 1, 5]);
  });
});

describe('Compases que no duran cuatro negras', () => {
  it('cada compás empieza donde acaba el anterior, dure lo que dure', () => {
    const song = score(3, { notes: [note(1, 0), note(2, 0), note(3, 0)] });
    const line = createTimeline({ ...song, durations: [1, 3, 4] });

    expect(line.events(0).map(({ start }) => start)).toEqual(
      [0, 0.5, 2].map((seconds) => expect.closeTo(seconds, DECIMALS)),
    );
    expect(line.duration).toBeCloseTo(4, DECIMALS);
    expect([0.4, 0.6, 1.9, 2.1].map((seconds) => line.barAt(seconds))).toEqual([1, 2, 2, 3]);
  });
});

describe('Swing leído de un archivo', () => {
  it('las corcheas a 120 llegan a los 0, 0,333 y 0,5 segundos', () => {
    const song = parseScore(readTestScore('swing.gp'));
    const eighths = song.tracks.findIndex(({ name }) => name === 'Corcheas');
    const starts = createTimeline(song)
      .events(eighths)
      .slice(0, 3)
      .map(({ start }) => start);

    expect(starts).toEqual([0, 1 / 3, 0.5].map((seconds) => expect.closeTo(seconds, 3)));
  });
});

describe('Notas de adorno al principio de un compás', () => {
  it('la canción empieza con el adorno, y todas las pistas se retrasan lo mismo', () => {
    const song = score(1, { notes: [note(1, -0.125, 0.125), note(1, 0)] });
    song.tracks.push(track([note(1, 0)]));
    const line = createTimeline(song);

    expect(line.events(0).map(({ start }) => start)).toEqual([0, 0.0625].map((s) => expect.closeTo(s, DECIMALS)));
    expect(line.events(1)[0]!.start).toBeCloseTo(0.0625, DECIMALS);
    expect(line.duration).toBeCloseTo(2.0625, DECIMALS);
    expect(line.barAt(0)).toBe(1);
  });

  it('tras un salto, va al tempo del compás que acaba de sonar', () => {
    const line = createTimeline(
      score(3, {
        playOrder: [1, 2, 3, 2],
        tempos: [tempo(1, 0, 120), tempo(3, 0, 60)],
        notes: [note(2, -0.125, 0.125)],
      }),
    );
    const events = line.events(0);

    // El compás 2 empieza en 2 a 120 y, en la segunda vuelta, en 8 a 60.
    expect(events.map(({ start }) => start)).toEqual([1.9375, 7.875].map((s) => expect.closeTo(s, DECIMALS)));
    expect(events.map(({ duration }) => duration)).toEqual([0.0625, 0.125].map((s) => expect.closeTo(s, DECIMALS)));
  });
});

it('los eventos van en orden aunque un compás tenga más notas de las que caben', () => {
  const notes = [...Array.from({ length: 8 }, (_, i) => note(1, i)), note(2, 0), note(2, 1)];
  const starts = createTimeline(score(2, { notes }))
    .events(0)
    .map(({ start }) => start);

  expect(starts).toEqual([...starts].sort((a, b) => a - b));
});

describe('Límites de los compases', () => {
  it('da el inicio de cada compás en el orden en que se toca y el final del último', () => {
    const line = createTimeline(
      score(3, { playOrder: [1, 2, 1, 3], tempos: [tempo(1, 0, 120), tempo(3, 0, 60)] }),
    );

    expect(line.barBoundaries).toEqual([0, 2, 4, 6, 10].map((seconds) => expect.closeTo(seconds, DECIMALS)));
  });
});

describe('Compás de la cuenta atrás', () => {
  const countIn = (beats: number, secondsPerBeat: number) => ({
    beats,
    secondsPerBeat: expect.closeTo(secondsPerBeat, DECIMALS),
  });

  it('Empezar un 4/4: a 120, 4 pulsos de medio segundo', () => {
    expect(createTimeline(score(2)).countInAt(0)).toEqual(countIn(4, 0.5));
  });

  it('Compás de 6/8: a 120 negras por minuto, 6 pulsos de 0,25 segundos', () => {
    const timeSignatures = [
      { numerator: 4, denominator: 4 },
      { numerator: 6, denominator: 8 },
    ];
    const line = createTimeline({ ...score(2, { timeSignatures }), durations: [4, 3] });

    expect(line.countInAt(2)).toEqual(countIn(6, 0.25));
  });

  it('Anacrusa: aunque dure una negra, se cuenta el 4/4 completo', () => {
    const line = createTimeline({ ...score(2, { notes: [] }), durations: [1, 4] });

    expect(line.countInAt(0)).toEqual(countIn(4, 0.5));
  });

  // De 120 a 90 en el compás 3, que empieza en el segundo 4.
  it.each([
    { testCase: 'justo donde cambia, al nuevo', seconds: 4, beatsPerMinute: 90 },
    { testCase: 'donde cambia, con un error de redondeo, también al nuevo', seconds: 4 - 1e-9, beatsPerMinute: 90 },
    { testCase: 'un poco antes, al anterior', seconds: 3.9, beatsPerMinute: 120 },
  ])('Tempo y velocidad: $testCase', ({ seconds, beatsPerMinute }) => {
    const line = createTimeline(score(4, { tempos: [tempo(1, 0, 120), tempo(3, 0, 90)] }));

    expect(line.countInAt(seconds)).toEqual(countIn(4, 60 / beatsPerMinute));
  });

  it('Tempo y velocidad: el tempo que cambia a mitad de un compás vale desde ese punto', () => {
    const line = createTimeline(score(2, { tempos: [tempo(1, 0, 120), tempo(2, 0.5, 90)] }));

    expect([2, 3].map((seconds) => line.countInAt(seconds))).toEqual([countIn(4, 0.5), countIn(4, 60 / 90)]);
  });

  it('Tempo y velocidad: en la segunda vuelta de una repetición, al tempo del compás que toca', () => {
    const line = createTimeline(
      score(4, { playOrder: [1, 2, 3, 4, 1, 2, 3, 4], tempos: [tempo(1, 0, 120), tempo(3, 0, 90)] }),
    );
    const secondPass = 4 + 8 * (60 / 90); // 9,333

    expect(line.countInAt(secondPass)).toEqual(countIn(4, 0.5));
    expect(line.countInAt(secondPass + 4)).toEqual(countIn(4, 60 / 90));
  });
});

describe('Ver los golpes de la pista de batería', () => {
  const hit = (bar: number, position: number, piece: DrumHit['piece'] = 'snare'): DrumHit => ({
    bar,
    position,
    piece,
    hiHatStroke: piece === 'hiHat' ? 'closed' : null,
  });

  const drumTrack = (hits: DrumHit[]) => ({
    name: 'Batería',
    instrument: 'Batería',
    kind: 'drums' as const,
    strings: [],
    notes: [],
    hits,
    missingSounds: [],
    program: 0,
    isPercussion: true,
    gain: 1,
    sounds: [],
  });

  /** La batería es la pista 1; la 0 es una guitarra. */
  const withDrums = (song: Score, hits: DrumHit[]): Score => ({ ...song, tracks: [...song.tracks, drumTrack(hits)] });

  const seconds = (...values: number[]) => values.map((value) => expect.closeTo(value, DECIMALS));

  it('Ritmo de charles, caja y bombo: a 120, el charles llega cada 0,250 s; el bombo, a los 0 y 1, y la caja, a los 0,5 y 1,5', () => {
    const hits = [
      ...Array.from({ length: 8 }, (_, i) => hit(1, i / 2, 'hiHat')),
      hit(1, 0, 'kick'),
      hit(1, 1, 'snare'),
      hit(1, 2, 'kick'),
      hit(1, 3, 'snare'),
    ];
    const events = createTimeline(withDrums(score(1), hits)).drumEvents(1);
    const eventsOf = (piece: DrumHit['piece']) => events.filter((event) => event.piece === piece);
    const expected = (piece: DrumHit['piece'], hiHatStroke: DrumHit['hiHatStroke'], ...starts: number[]) =>
      seconds(...starts).map((start) => ({ start, piece, hiHatStroke }));

    expect(events).toHaveLength(12);
    expect(eventsOf('hiHat')).toEqual(expected('hiHat', 'closed', 0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75));
    expect(eventsOf('kick')).toEqual(expected('kick', null, 0, 1));
    expect(eventsOf('snare')).toEqual(expected('snare', null, 0.5, 1.5));
  });

  it('Repetición con cambio de tempo: la segunda vuelta llega a los 9,333, 11,333, 13,333 y 16,000 s', () => {
    const song = score(4, { playOrder: [1, 2, 3, 4, 1, 2, 3, 4], tempos: [tempo(1, 0, 120), tempo(3, 0, 90)] });
    const events = createTimeline(withDrums(song, [1, 2, 3, 4].map((bar) => hit(bar, 0)))).drumEvents(1);

    expect(events).toHaveLength(8);
    expect(events.slice(4).map(({ start }) => start)).toEqual(seconds(9 + 1 / 3, 11 + 1 / 3, 13 + 1 / 3, 16));
  });

  it('un golpe de adorno al principio retrasa el primer compás en todas las pistas', () => {
    const song = score(1, { notes: [note(1, 0)] });
    const line = createTimeline(withDrums(song, [hit(1, -0.125), hit(1, 0)]));

    expect(line.drumEvents(1).map(({ start }) => start)).toEqual(seconds(0, 0.0625));
    expect(line.events(0).map(({ start }) => start)).toEqual(seconds(0.0625));
    expect(line.duration).toBeCloseTo(2.0625, DECIMALS);
  });
});

describe('Qué se comprueba de cada nota en cada pasada', () => {
  it('cada vez que suena lleva su altura y si se pica', () => {
    const slurred = { ...note(1, 1), key: 52, unpicked: true };
    const events = createTimeline(score(1, { notes: [note(1, 0), slurred], playOrder: [1, 1] })).events(0);

    expect(events.map(({ key, unpicked }) => [key, unpicked])).toEqual([
      [41, false],
      [52, true],
      [41, false],
      [52, true],
    ]);
  });
});
