import { describe, expect, it } from 'vitest';
import { createScene, stringsInUse, handZone, type VisibleNote } from '../src/scene';

const LOW_AT_BOTTOM = false;
const LOW_ON_TOP = true;
/** Con cuánta antelación se ven las notas en estos tests. */
const VISIBLE = 3;

/** Una nota corta en la cuerda más grave, salvo lo que diga el test. Tiempos en segundos. */
const note = (changes: { start: number; duration?: number; string?: number; fret?: number; dead?: boolean }) => ({
  duration: 0.25,
  string: 1,
  fret: 5,
  dead: false,
  key: 45,
  unpicked: false,
  ...changes,
});

type NoteEvent = ReturnType<typeof note>;

const view = (events: NoteEvent[], seconds: number, { strings = 6, order = LOW_AT_BOTTOM } = {}) =>
  createScene(events, strings).at(seconds, order, VISIBLE);

/** Una nota en cada cuerda, todas a la vez. */
const onePerString = (strings: number) =>
  Array.from({ length: strings }, (_, i) => note({ start: 2, string: i + 1, fret: i + 1 }));

/** Lo que se ve de cada cuerda, de la 1 (la más grave) a la más aguda. */
const byString = (events: NoteEvent[], strings: number, order: boolean) =>
  view(events, 2, { strings, order }).sort((a, b) => a.string - b.string);

describe('Las notas se acercan a la línea', () => {
  it('nota en el segundo 2: del 1,000 al 1,500 está más cerca, sin haber llegado', () => {
    const events = [note({ start: 2 })];

    expect(view(events, 1)).toEqual([expect.objectContaining({ timeLeft: expect.closeTo(1, 6) })]);
    expect(view(events, 1.5)).toEqual([expect.objectContaining({ timeLeft: expect.closeTo(0.5, 6) })]);
  });

  it.each([
    ['corta', 0.25],
    ['larga', 1],
  ])('Nota %s: se queda en la cuerda, con su número, mientras suena', (_, duration) => {
    const events = [note({ start: 2, duration, fret: 7 })];
    const texts = (seconds: number) => view(events, seconds).map(({ text }) => text);

    expect(texts(2)).toEqual(['7']);
    expect(texts(2 + duration - 0.01)).toEqual(['7']);
    expect(texts(2 + duration + 0.01)).toEqual([]);
  });

  it('dos notas seguidas: al empezar la segunda ya no se ve la primera, tampoco con errores de redondeo', () => {
    for (const duration of [0.25, 0.1, 60 / 97 / 4, 60 / 110, 60 / 173]) {
      for (let i = 1; i < 50; i++) {
        const events = [note({ start: i * duration, duration, fret: 5 }), note({ start: (i + 1) * duration, duration, fret: 7 })];

        expect(view(events, (i + 1) * duration).map(({ text }) => text)).toEqual(['7']);
      }
    }
  });

  it('Acorde: mientras suena se ven los números de todas sus notas', () => {
    const events = [note({ start: 2, string: 1, fret: 3 }), note({ start: 2, string: 2, fret: 5 })];

    expect(view(events, 2.2).map(({ text }) => text)).toEqual(['3', '5']);
  });

  it('está en la línea en su instante', () => {
    const events = [note({ start: 2, duration: 0.25 })];

    expect(view(events, 2)).toEqual([expect.objectContaining({ timeLeft: expect.closeTo(0, 6) })]);
  });
});

describe('Estela de las notas largas', () => {
  it('Nota larga: empieza en 2,000, dura un segundo y su estela termina de pasar en 3,000', () => {
    const events = [note({ start: 2, duration: 1 })];
    const moment = (seconds: number) => view(events, seconds).map(({ timeLeft, tail }) => [timeLeft, tail]);
    const near = (value: number) => expect.closeTo(value, 6);

    expect(moment(1.5)).toEqual([[near(0.5), near(1)]]);
    expect(moment(2)).toEqual([[near(0), near(1)]]);
    expect(moment(2.25)).toEqual([[near(-0.25), near(0.75)]]);
    expect(moment(2.99)).toEqual([[near(-0.99), near(0.01)]]);
    expect(moment(3.01)).toEqual([]);
  });

  it('solo la llevan las que duran más de 0,3 segundos', () => {
    const tailOf = (duration: number) => view([note({ start: 2, duration })], 2).map(({ tail }) => tail);

    expect(tailOf(0.3)).toEqual([0]);
    // Al pasar negras a segundos, 0,3 puede salir con un error de redondeo.
    expect(tailOf(0.3 + 1e-10)).toEqual([0]);
    expect(tailOf(0.31)).toEqual([expect.closeTo(0.31, 6)]);
  });
});

describe.each([4, 5, 6, 7])('Número de cuerdas: instrumento de %i cuerdas', (strings) => {
  const numbers = Array.from({ length: strings }, (_, i) => i + 1);

  it('Orden inicial: cada nota está en su cuerda, con la más grave abajo y la más aguda arriba', () => {
    const views = byString(onePerString(strings), strings, LOW_AT_BOTTOM);

    expect(views.map(({ string, fret, level }) => ({ string, fret, level }))).toEqual(
      numbers.map((n) => ({ string: n, fret: n, level: n - 1 })),
    );
  });

  it('cada cuerda tiene un color distinto', () => {
    const colors = byString(onePerString(strings), strings, LOW_AT_BOTTOM).map(({ color }) => color);

    expect(colors).toHaveLength(strings);
    expect(colors.every((color) => typeof color === 'string' && color !== '')).toBe(true);
    expect(new Set(colors).size).toBe(strings);
  });

  it('Cambiar el orden: la más grave pasa arriba y cada cuerda conserva su color', () => {
    const before = byString(onePerString(strings), strings, LOW_AT_BOTTOM);
    const after = byString(onePerString(strings), strings, LOW_ON_TOP);

    expect(after.map(({ string, level }) => ({ string, level }))).toEqual(
      numbers.map((n) => ({ string: n, level: strings - n })),
    );
    expect(after.map(({ color }) => color)).toEqual(before.map(({ color }) => color));
  });
});

describe('Cuerda y traste de cada nota', () => {
  it('Notas en dos cuerdas: muestran 3 y 12, cada una con el color de su cuerda', () => {
    const events = [
      note({ start: 2, string: 1, fret: 3 }),
      note({ start: 2.25, string: 6, fret: 12 }),
      note({ start: 2.5, string: 1, fret: 7 }),
    ];
    const views = view(events, 2).sort((a, b) => a.timeLeft - b.timeLeft);

    expect(views.map(({ text, fret, open }) => ({ text, fret, open }))).toEqual([
      { text: '3', fret: 3, open: false },
      { text: '12', fret: 12, open: false },
      { text: '7', fret: 7, open: false },
    ]);
    const [lowest, highest, otherLowest] = views.map(({ color }) => color);
    expect(highest).not.toBe(lowest);
    expect(otherLowest).toBe(lowest);
  });

  it('Cuerda al aire: muestra un 0 y se marca para ocupar todo el ancho', () => {
    expect(view([note({ start: 2, fret: 0 })], 2)).toEqual([expect.objectContaining({ text: '0', open: true })]);
  });

  it('Nota muerta: muestra una X en lugar del traste', () => {
    expect(view([note({ start: 2, fret: 5, dead: true })], 2)).toEqual([expect.objectContaining({ text: 'X' })]);
  });
});

describe('Acordes', () => {
  const chord = (start: number) => [
    note({ start, string: 2, fret: 7 }),
    note({ start, string: 3, fret: 5 }),
    note({ start, string: 4, fret: 4 }),
  ];

  it('Acorde de tres notas: llegan a la vez, en un solo grupo, cada una con su cuerda y su traste', () => {
    const views = view(chord(2), 1.5).sort((a, b) => a.string - b.string);

    expect(views.map(({ string, text }) => [string, text])).toEqual([
      [2, '7'],
      [3, '5'],
      [4, '4'],
    ]);
    expect(new Set(views.map(({ timeLeft }) => timeLeft)).size).toBe(1);
    expect(views[0]!.group).toEqual(expect.any(Number));
    expect(new Set(views.map(({ group }) => group)).size).toBe(1);
  });

  it('dos acordes seguidos son dos grupos distintos', () => {
    const views = view([...chord(2), ...chord(2.5)], 2);
    const groupsOf = (timeLeft: number) => new Set(views.filter((n) => n.timeLeft === timeLeft).map(({ group }) => group));

    expect(groupsOf(0).size).toBe(1);
    expect(groupsOf(0.5).size).toBe(1);
    expect(new Set(views.map(({ group }) => group)).size).toBe(2);
  });

  it.each([
    { testCase: 'separadas medio segundo', second: 2.5 },
    { testCase: 'muy próximas, a 0,05 segundos', second: 2.05 },
  ])('Notas sueltas: $testCase, no forman grupo', ({ second }) => {
    const events = [note({ start: 2, string: 2 }), note({ start: second, string: 3 })];

    expect(view(events, 1.5).map(({ group }) => group)).toEqual([null, null]);
  });
});

describe('Siguiente nota resaltada', () => {
  /** Las notas resaltadas en ese segundo, por su traste. */
  const highlighted = (events: NoteEvent[], seconds: number) =>
    view(events, seconds).filter(({ next }) => next).map(({ fret }) => fret);

  it('Pasa a la siguiente al llegar a la línea, aunque la anterior siga sonando, y tras la última no hay ninguna', () => {
    const events = [note({ start: 2, duration: 1, fret: 5 }), note({ start: 2.5, fret: 7 }), note({ start: 3, fret: 8 })];

    expect(highlighted(events, 1.9)).toEqual([5]);
    expect(highlighted(events, 2.01)).toEqual([7]);
    expect(view(events, 2.01).map(({ fret }) => fret)).toEqual([5, 7, 8]);
    expect(highlighted(events, 3.01)).toEqual([]);
  });

  it('Acorde: se resaltan sus tres notas, también la cuerda al aire, y la suelta de detrás no', () => {
    const events = [
      note({ start: 2, string: 1, fret: 0 }),
      note({ start: 2, string: 2, fret: 7 }),
      note({ start: 2, string: 3, fret: 9 }),
      note({ start: 2.25, string: 4, fret: 5 }),
    ];

    expect(highlighted(events, 1.5)).toEqual([0, 7, 9]);
  });

  it('Parado sobre una nota: esa es la resaltada, aunque el redondeo la deje un pelo por detrás', () => {
    expect(highlighted([note({ start: 2, fret: 5 }), note({ start: 2.5, fret: 7 })], 2)).toEqual([5]);
    // 0,1 + 0,2 da 0,30000000000000004.
    expect(highlighted([note({ start: 0.3, fret: 5 }), note({ start: 0.8, fret: 7 })], 0.1 + 0.2)).toEqual([5]);
  });
});

describe('Qué se ilumina', () => {
  type NoteData = { timeLeft: number; string?: number; fret?: number; group?: number };
  const visibleNotes = (...notes: NoteData[]): VisibleNote[] =>
    notes.map(({ timeLeft, string = 1, fret = 5, group = null }) => ({
      timeLeft,
      string,
      fret,
      group,
      // Las que ya se han tocado se mantienen.
      tail: timeLeft < 0 ? 1 : 0,
      long: timeLeft < 0,
      elapsed: -timeLeft,
      level: string - 1,
      color: '#ffffff',
      text: String(fret),
      open: fret === 0,
      next: false,
    }));

  it('las cuerdas en uso son las que suenan o se tocan en el próximo segundo y medio', () => {
    const notes = visibleNotes(
      { timeLeft: -0.5, string: 1 },
      { timeLeft: 0, string: 2 },
      { timeLeft: 1.5, string: 5 },
      { timeLeft: 1.6, string: 6 },
    );
    expect(stringsInUse(notes)).toEqual(new Set([1, 2, 5]));
    expect(stringsInUse([])).toEqual(new Set());
  });

  it.each([
    { testCase: 'una nota suelta abre cuatro trastes', notes: visibleNotes({ timeLeft: 1, fret: 5 }), zone: [5, 8] },
    {
      testCase: 'reúne las notas seguidas que caben en cuatro trastes',
      notes: visibleNotes({ timeLeft: 0, fret: 7 }, { timeLeft: 1, fret: 5 }, { timeLeft: 2, fret: 8 }),
      zone: [5, 8],
    },
    {
      testCase: 'no cuenta con las que aún obligan a mover la mano',
      notes: visibleNotes({ timeLeft: 0, fret: 3 }, { timeLeft: 1, fret: 12 }, { timeLeft: 2, fret: 1 }),
      zone: [3, 6],
    },
    {
      testCase: 'un acorde más ancho cabe entero',
      notes: visibleNotes({ timeLeft: 0, fret: 2, group: 0 }, { timeLeft: 0, fret: 7, group: 0 }),
      zone: [2, 7],
    },
    { testCase: 'las cuerdas al aire no cuentan', notes: visibleNotes({ timeLeft: 0, fret: 0 }, { timeLeft: 1, fret: 9 }), zone: [9, 12] },
    {
      testCase: 'una nota que se mantiene no retiene la mano si ya se ha tocado otra',
      notes: visibleNotes({ timeLeft: -2, fret: 3 }, { timeLeft: -0.5, fret: 12 }, { timeLeft: 1, fret: 14 }),
      zone: [12, 15],
    },
    {
      testCase: 'mientras se mantiene la última nota tocada, la mano sigue ahí',
      notes: visibleNotes({ timeLeft: -1, fret: 3 }, { timeLeft: 2, fret: 12 }),
      zone: [3, 6],
    },
    { testCase: 'no se sale del mástil', notes: visibleNotes({ timeLeft: 0, fret: 24 }), zone: [21, 24] },
  ])('zona de la mano: $testCase', ({ notes, zone }) => {
    expect(handZone(notes)).toEqual({ from: zone[0], to: zone[1] });
  });

  it('sin notas pisadas no hay zona de la mano', () => {
    expect(handZone(visibleNotes({ timeLeft: 0, fret: 0 }))).toBeNull();
  });

  it('la mano sigue a una melodía de notas cortas aunque se mantenga un bajo', () => {
    const event = (start: number, duration: number, string: number, fret: number) => ({
      start,
      duration,
      string,
      fret,
      dead: false,
      key: 45,
      unpicked: false,
    });
    const scene = createScene([event(0, 4, 1, 3), event(1, 0.2, 6, 12), event(1.5, 0.2, 6, 12), event(2, 0.2, 6, 13)], 6);

    for (const seconds of [0.9, 1, 1.02, 1.4, 1.5]) {
      expect(handZone(scene.at(seconds, false, VISIBLE)), `segundo ${seconds}`).toMatchObject({ from: 12 });
    }
    // Pasada la última nota del 12, lo próximo es el 13.
    expect(handZone(scene.at(1.52, false, VISIBLE))).toMatchObject({ from: 13 });
    expect(handZone(scene.at(3, false, VISIBLE))).toMatchObject({ from: 3 });
  });
});

describe('Destello al acertar: las notas con bending no destellan', () => {
  const bend = { bend: [{ at: 0, value: 0 }, { at: 0.25, value: 4 }] };

  it('en un acorde brillan solo las demás, también la muerta y la de otra técnica', () => {
    const events = [
      { ...note({ start: 2, string: 1, fret: 3 }), techniques: bend },
      note({ start: 2, string: 2, fret: 5, dead: true }),
      { ...note({ start: 2, string: 3, fret: 7 }), techniques: { palmMute: true as const } },
      { ...note({ start: 3, string: 1 }), techniques: bend },
    ];
    const scene = createScene(events, 6);

    expect(scene.squaresAt(2, LOW_AT_BOTTOM).map(({ fret }) => fret)).toEqual([5, 7]);
    expect(scene.squaresAt(3, LOW_AT_BOTTOM)).toEqual([]);
  });
});

describe('Estela de las notas cortas con técnica', () => {
  const short = (start: number, techniques?: NonNullable<import('../src/timeline').NoteEvent['techniques']>) => ({
    ...note({ start, duration: 0.1 }),
    ...(techniques && { techniques }),
  });
  const bend = { bend: [{ at: 0, value: 0 }, { at: 0.1, value: 4 }] };

  it('Nota corta con técnica: las de bending, vibrato y slide llevan estela; las demás, no', () => {
    const events = [
      short(2, bend),
      short(2.2, { vibrato: [{ from: 0, to: 0.1, wide: false }] }),
      short(2.4, { slideTo: { fret: 8, from: 0, at: 0.1 } }),
      short(2.6, { slideIn: 'below' }),
      short(2.8, { slideOut: 'up' }),
      short(3, { palmMute: true, harmonic: true, touch: 'H' }),
      short(3.2),
    ];
    const tenth = expect.closeTo(0.1, 6);
    const shown = createScene(events, 6).at(2, LOW_AT_BOTTOM, VISIBLE);

    expect(shown.map(({ tail }) => tail)).toEqual([tenth, tenth, tenth, tenth, tenth, 0, 0]);
  });

  it('la zona de la mano no cambia: una corta ya tocada no la sujeta aunque lleve estela', () => {
    const events = [{ ...short(2, bend), fret: 3, duration: 0.3 }, note({ start: 2.5, fret: 12 })];

    expect(handZone(createScene(events, 6).at(2.1, LOW_AT_BOTTOM, VISIBLE))).toEqual({ from: 12, to: 15 });
  });
});
