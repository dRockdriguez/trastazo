import { describe, expect, it } from 'vitest';
import { createScene } from '../src/scene';
import { visibleSeconds } from '../src/spacing';
import { headShape, slideStrokes, tailLabels, tailPoints } from '../src/technique-shapes';
import type { NoteEvent } from '../src/timeline';

type Techniques = NonNullable<NoteEvent['techniques']>;

/** Una nota de medio segundo en el segundo 2, en la 3.ª cuerda y el traste 7, salvo lo que diga el test. */
const note = (techniques?: Techniques, changes: Partial<NoteEvent> = {}): NoteEvent => ({
  start: 2,
  duration: 0.5,
  string: 3,
  fret: 7,
  dead: false,
  key: 57,
  unpicked: false,
  ...(techniques && { techniques }),
  ...changes,
});

/** Lo que se ve de una nota en ese segundo de la canción. */
const shown = (event: NoteEvent, seconds = 1, lowOnTop = false) => createScene([event], 6).at(seconds, lowOnTop, 4)[0]!;

/** Dónde queda una cuerda al aire: el centro de la zona visible. */
const CENTER = 6;

const near = (value: number) => expect.closeTo(value, 3);

/** El punto de la estela que pasa por la línea dentro de `time` segundos. */
const pointAt = (points: ReturnType<typeof tailPoints>, time: number) => {
  const found = points.find((point) => Math.abs(point.time - time) <= 0.001);
  if (!found) throw new Error(`No hay ningún punto en ${time}`);
  return found;
};

describe('Ver el bending: la estela', () => {
  /** Sube un tono en la primera mitad y vuelve en la segunda. */
  const bend = { bend: [{ at: 0, value: 0 }, { at: 0.25, value: 4 }, { at: 0.5, value: 0 }] };

  it('Bending de un tono y vuelta: alcanza cada punto en su instante, con media unidad por tono', () => {
    const points = tailPoints(shown(note(bend)), CENTER);

    expect(pointAt(points, 1)).toEqual({ time: near(1), x: 6.5, rise: near(0) });
    expect(pointAt(points, 1.25)).toEqual({ time: near(1.25), x: 6.5, rise: near(0.5) });
    expect(pointAt(points, 1.5)).toEqual({ time: near(1.5), x: 6.5, rise: near(0) });
    const rises = points.map(({ rise }) => rise);
    expect(Math.min(...rises)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...rises)).toBeCloseTo(0.5, 6);
    // Suave: entre dos puntos de la partitura hay más.
    expect(points.length).toBeGreaterThan(8);
  });

  it('sube hacia arriba con los dos órdenes de cuerdas, cada uno en su cuerda', () => {
    const [bottom, top] = [false, true].map((lowOnTop) => shown(note(bend), 1, lowOnTop));

    expect([bottom!.level, top!.level]).toEqual([2, 3]);
    expect(tailPoints(top!, CENTER)).toEqual(tailPoints(bottom!, CENTER));
  });

  it('ya sonando, empieza en la línea por donde va; y no pasa de 3 tonos de altura', () => {
    const playing = tailPoints(shown(note(bend), 2.25), CENTER);
    const huge = tailPoints(shown(note({ bend: [{ at: 0, value: 0 }, { at: 0.5, value: 16 }] })), CENTER);

    expect(playing[0]).toEqual({ time: 0, x: 6.5, rise: near(0.5) });
    expect(playing.at(-1)!.time).toBeCloseTo(0.25, 6);
    expect(Math.max(...huge.map(({ rise }) => rise))).toBeCloseTo(1.5, 6);
  });
});

describe('Ver el bending: cuánto se estira', () => {
  const labels = (bend: NonNullable<Techniques['bend']>, seconds = 1) =>
    tailLabels(shown(note({ bend }), seconds), CENTER);
  const upTo = (value: number) => [{ at: 0, value: 0 }, { at: 0.5, value }];

  it.each([
    [1, '¼'],
    [2, '½'],
    [3, '¾'],
    [4, '1'],
    [5, '1¼'],
    [6, '1½'],
    [8, '2'],
    [12, '3'],
  ])('%i cuartos de tono se leen «%s», junto a lo más alto', (value, text) => {
    expect(labels(upTo(value))).toEqual([{ text, time: near(1.5), x: 6.5, rise: near(value / 8) }]);
  });

  it('una cifra en cada máximo, en su primer instante', () => {
    const twice = [
      { at: 0, value: 0 },
      { at: 0.1, value: 4 },
      { at: 0.2, value: 4 },
      { at: 0.3, value: 0 },
      { at: 0.4, value: 2 },
      { at: 0.5, value: 0 },
    ];
    // Sube en dos tramos: solo cuenta lo más alto.
    const steps = [{ at: 0, value: 0 }, { at: 0.2, value: 2 }, { at: 0.3, value: 2 }, { at: 0.5, value: 4 }];

    expect(labels(twice).map(({ text, time }) => [text, time])).toEqual([['1', near(1.1)], ['½', near(1.4)]]);
    expect(labels(steps).map(({ text, time }) => [text, time])).toEqual([['1', near(1.5)]]);
  });

  it('con la nota sonando, la cifra que ya pasó se queda en la línea; al acabar la nota, se va', () => {
    const bend = [{ at: 0, value: 0 }, { at: 0.25, value: 4 }];

    expect(labels(bend, 2.4)).toEqual([{ text: '1', time: 0, x: 6.5, rise: near(0.5) }]);
    expect(createScene([note({ bend })], 6).at(2.6, false, 4)).toEqual([]);
  });
});

describe('Distinguir el bending previo', () => {
  const previous = note({ bend: [{ at: 0, value: 4 }] });
  const normal = note({ bend: [{ at: 0, value: 0 }, { at: 0.25, value: 4 }] });
  // El estirado está en una nota ligada: se ataca sin estirar.
  const late = note({ bend: [{ at: 0.25, value: 0 }, { at: 0.5, value: 4 }] });

  it('Previo y normal: a 2 segundos, solo la previa lleva flecha y su estela empieza arriba', () => {
    const [first, second, third] = [previous, normal, late].map((event) => shown(event, 0));

    expect([first, second, third].map((found) => headShape(found!).marks)).toEqual([['↑'], [], []]);
    expect(tailPoints(first!, CENTER)[0]).toEqual({ time: near(2), x: 6.5, rise: near(0.5) });
    expect(tailPoints(second!, CENTER)[0]!.rise).toBe(0);
  });
});

describe('Ver el vibrato', () => {
  const vibrato = (wide: boolean, from = 0, to = 1) => ({ vibrato: [{ from, to, wide }] });
  const long = (techniques: Techniques) => note(techniques, { duration: 1 });
  const points = (techniques: Techniques, seconds = 1) => tailPoints(shown(long(techniques), seconds), CENTER);
  const heights = (rises: number[]) => [Math.min(...rises), Math.max(...rises)];
  /** Cuántas veces pasa por la altura de la cuerda. */
  const crossings = (rises: number[]) => {
    const signs = rises.map(Math.sign).filter((sign) => sign !== 0);
    return signs.filter((sign, index) => index > 0 && sign !== signs[index - 1]).length;
  };

  it('Vibrato: sube y baja varias veces; el amplio, el doble', () => {
    const [normal, wide] = [false, true].map((isWide) => points(vibrato(isWide)).map(({ rise }) => rise));

    expect(crossings(normal!)).toBeGreaterThan(8);
    expect(heights(normal!)).toEqual([expect.closeTo(-0.08, 2), expect.closeTo(0.08, 2)]);
    expect(heights(wide!)).toEqual([expect.closeTo(-0.16, 2), expect.closeTo(0.16, 2)]);
  });

  it('Vibrato en la parte ligada: recta los primeros 0,5 s y ondulando los siguientes', () => {
    const found = points(vibrato(false, 0.5, 1));
    // La nota llega a la línea dentro de 1 segundo.
    const straight = found.filter(({ time }) => time <= 1.5 + 1e-6);
    const waving = found.filter(({ time }) => time > 1.5 + 1e-6);

    expect(straight.map(({ rise }) => rise)).toEqual(straight.map(() => 0));
    expect(straight.length).toBeGreaterThanOrEqual(2);
    expect(crossings(waving.map(({ rise }) => rise))).toBeGreaterThan(4);
  });

  it('la onda se mide desde el inicio de la nota: no resbala mientras suena', () => {
    const before = points(vibrato(false), 1);
    const playing = points(vibrato(false), 2.3);
    // El mismo instante de la nota: a 0,6 s de su inicio.
    const atSameInstant = [pointAt(before, 1.6).rise, pointAt(playing, 0.3).rise];

    expect(atSameInstant[1]).toBeCloseTo(atSameInstant[0]!, 6);
  });

  it('Bending y vibrato: sube, ondula encima y muestra la cifra', () => {
    const both = { ...vibrato(false), bend: [{ at: 0, value: 0 }, { at: 0.2, value: 4 }] };
    const raised = points(both).filter(({ time }) => time > 1.2).map(({ rise }) => rise - 0.5);

    expect(heights(raised)).toEqual([expect.closeTo(-0.08, 2), expect.closeTo(0.08, 2)]);
    expect(tailLabels(shown(long(both)), CENTER).map(({ text }) => text)).toEqual(['1']);
  });
});

describe('Ver el slide', () => {
  const slide = (fret: number, target: number) =>
    tailPoints(shown(note({ slideTo: { fret: target, at: 0.5 } }, { fret })), CENTER);

  it('Slide del traste 5 al 8: empieza en el 5 y llega al 8 a los 0,5 s', () => {
    const points = slide(5, 8);

    expect(points[0]).toEqual({ time: near(1), x: 4.5, rise: 0 });
    expect(points.at(-1)).toEqual({ time: near(1.5), x: 7.5, rise: 0 });
  });

  it('hacia abajo, y desde o hasta la cuerda al aire, que está en el centro', () => {
    expect(slide(8, 5).map(({ x }) => x)).toEqual([7.5, 4.5]);
    expect(slide(0, 3).map(({ x }) => x)).toEqual([CENTER, 2.5]);
    expect(slide(3, 0).map(({ x }) => x)).toEqual([2.5, CENTER]);
  });

  it('ya sonando, sale de la línea en el punto que toca en ese instante', () => {
    const playing = tailPoints(shown(note({ slideTo: { fret: 8, at: 0.5 } }, { fret: 5 }), 2.25), CENTER);

    expect(playing[0]).toEqual({ time: 0, x: near(6), rise: 0 });
    expect(playing.at(-1)).toEqual({ time: near(0.25), x: 7.5, rise: 0 });
  });
});

describe('Ver el slide: sin destino', () => {
  const strokes = (techniques: Techniques, seconds = 1, changes: Partial<NoteEvent> = {}) =>
    slideStrokes(shown(note(techniques, changes), seconds), CENTER);
  /** Hacia dónde va el trazo, de principio a fin: a lo ancho y a lo alto. */
  const direction = ({ from, to }: ReturnType<typeof slideStrokes>[number]) => [
    Math.sign(to.x - from.x),
    Math.sign(to.y - from.y),
  ];

  it('entrada: un trazo en diagonal que acaba en la nota, desde abajo o desde arriba', () => {
    const [below] = strokes({ slideIn: 'below' });
    const [above] = strokes({ slideIn: 'above' });

    expect(direction(below!)).toEqual([1, 1]);
    expect(direction(above!)).toEqual([-1, -1]);
    for (const stroke of [below!, above!]) {
      expect(stroke.time).toBeCloseTo(1, 6);
      expect(Math.abs(stroke.to.x - 6.5)).toBeLessThan(0.6);
      expect(stroke.to.y).toBe(0);
    }
  });

  it('salida: un trazo en diagonal al acabar la nota, hacia arriba o hacia abajo', () => {
    const [up] = strokes({ slideOut: 'up' });
    const [down] = strokes({ slideOut: 'down' });

    expect(direction(up!)).toEqual([1, 1]);
    expect(direction(down!)).toEqual([-1, -1]);
    expect(up!.time).toBeCloseTo(1.5, 6);
  });

  it('las dos a la vez, también al aire y ya sonando; sin slides sueltos no hay trazos', () => {
    const both = strokes({ slideIn: 'below', slideOut: 'down' }, 2.25, { fret: 0 });

    expect(both.map(({ time }) => time)).toEqual([0, near(0.25)]);
    expect(Math.abs(both[0]!.to.x - CENTER)).toBeLessThan(0.6);
    expect(strokes({ slideTo: { fret: 8, at: 0.5 } })).toEqual([]);
  });
});

describe('Cómo se ve la nota: no picadas, palm mute y armónicos', () => {
  const head = (techniques?: Techniques) => headShape(shown(note(techniques)));
  const plain = { shape: 'square', scale: 1, marks: [], tailOpacity: 1 };

  it('sin técnicas, como siempre', () => {
    expect(head()).toEqual(plain);
    expect(head({ slideOut: 'up' })).toEqual(plain);
  });

  it.each(['H', 'P', 'T'] as const)('%s: más pequeña y con su letra', (touch) => {
    expect(head({ touch })).toEqual({ ...plain, scale: 0.7, marks: [touch] });
  });

  it('Palm mute: marca PM y estela apagada', () => {
    expect(head({ palmMute: true })).toEqual({ ...plain, marks: ['PM'], tailOpacity: 0.35 });
  });

  it('Armónico: rombo', () => {
    expect(head({ harmonic: true })).toEqual({ ...plain, shape: 'diamond' });
  });

  it('combinadas: todas a la vez', () => {
    const all = { touch: 'T' as const, palmMute: true as const, harmonic: true as const, bend: [{ at: 0, value: 4 }] };

    expect(head(all)).toEqual({ shape: 'diamond', scale: 0.7, marks: ['↑', 'T', 'PM'], tailOpacity: 0.35 });
  });
});

describe('Orden y separación', () => {
  it('con la separación al 100, al 150 y al 200 %, cada punto de la partitura llega en el mismo instante', () => {
    const event = note({ bend: [{ at: 0, value: 0 }, { at: 0.25, value: 4 }, { at: 0.5, value: 0 }] });
    const [at100, at150, at200] = [1, 1.5, 2].map((separation) => {
      const found = createScene([event], 6).at(1, false, visibleSeconds(separation))[0]!;
      return tailPoints(found, CENTER);
    });

    expect(at150).toEqual(at100);
    expect(at200).toEqual(at100);
    expect([1, 1.25, 1.5].map((time) => pointAt(at200!, time).rise)).toEqual([near(0), near(0.5), near(0)]);
  });
});

describe('La estela con forma acaba donde acaba la carretera', () => {
  it('de una nota muy larga solo salen los puntos a la vista, con el último justo en el fondo', () => {
    const event = note({ bend: [{ at: 0, value: 0 }, { at: 0.25, value: 4 }] }, { duration: 10 });

    const points = tailPoints(shown(event), CENTER, 4);

    expect(points.at(-1)).toEqual({ time: near(4), x: 6.5, rise: near(0.5) });
    expect(points.every(({ time }) => time <= 4 + 1e-6)).toBe(true);
  });
});
