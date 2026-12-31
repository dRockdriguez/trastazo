import { describe, expect, it } from 'vitest';
import { parseScore } from '../src/score-reader';
import { createTimeline } from '../src/timeline';
import { readTestScore } from './helpers';

/** Las notas de una pista de `articulations.gp`. */
const notesOf = (name: string) =>
  parseScore(readTestScore('articulations.gp')).tracks.find((track) => track.name === name)!.notes;

const techniquesOf = (name: string) => notesOf(name).map(({ techniques }) => techniques);

describe('Ver el bending', () => {
  it('Bending de un tono y vuelta: puntos en negras y en cuartos de tono; la nota sin técnicas no tiene ninguna', () => {
    expect(techniquesOf('Bending')).toEqual([
      { bend: [{ at: 0, value: 0 }, { at: 0.5, value: 4 }, { at: 1, value: 0 }] },
      undefined,
    ]);
    expect(notesOf('Bending')[1]).not.toHaveProperty('techniques');
  });

  it('Bending previo: el primer punto ya está estirado', () => {
    expect(techniquesOf('Previo')).toEqual([{ bend: [{ at: 0, value: 4 }, { at: 1, value: 0 }] }]);
  });

  it('Bending que sigue en una nota ligada: sin puntos propios mantiene el último valor, y con ellos, los suyos', () => {
    expect(techniquesOf('Bending ligado')).toEqual([
      { bend: [{ at: 0, value: 0 }, { at: 1, value: 4 }, { at: 2, value: 4 }] },
      { bend: [{ at: 0, value: 0 }, { at: 1, value: 4 }, { at: 2, value: 0 }] },
    ]);
  });

  it('Bending solo en la nota ligada: antes, la cuerda está sin estirar', () => {
    expect(techniquesOf('Bending al final')).toEqual([
      { bend: [{ at: 1, value: 0 }, { at: 2, value: 4 }] },
    ]);
  });
});

describe('Ver el vibrato', () => {
  const [normal, wide] = [false, true];

  it('normal, amplio y el de cada parte ligada, con su tramo en negras; el de la palanca no cuenta', () => {
    expect(techniquesOf('Vibrato')).toEqual([
      { vibrato: [{ from: 0, to: 1, wide: normal }] },
      { vibrato: [{ from: 0, to: 1, wide }] },
      { vibrato: [{ from: 1, to: 2, wide: normal }] },
      { vibrato: [{ from: 0, to: 1, wide: normal }] },
      { vibrato: [{ from: 0, to: 1, wide }, { from: 1, to: 2, wide: normal }] },
      { vibrato: [{ from: 0, to: 1, wide }] },
      undefined,
    ]);
  });
});

describe('Ver el slide', () => {
  it('con destino: el traste y el instante de la nota de destino, también con el slide en la última ligada', () => {
    expect(techniquesOf('Slide')).toEqual([
      { slideTo: { fret: 8, from: 0, at: 1 } },
      undefined,
      { slideTo: { fret: 8, from: 0, at: 1 } },
      undefined,
      // El slide está en la ligada, que empieza una negra después.
      { slideTo: { fret: 9, from: 1, at: 2 } },
      undefined,
    ]);
  });

  it('sin destino: de entrada desde abajo o desde arriba, y de salida hacia arriba o hacia abajo', () => {
    expect(techniquesOf('Slide suelto')).toEqual([
      { slideIn: 'below' },
      { slideIn: 'above' },
      { slideOut: 'up' },
      { slideOut: 'down' },
      { slideOut: 'up' },
      { slideOut: 'down' },
      { slideOut: 'down' },
    ]);
  });
});

describe('Ver las notas que no se pican con la púa', () => {
  it('Hammer-on, pull-off y tapping: H, P y T; el destino de un slide ligado no lleva letra', () => {
    expect(techniquesOf('Letras')).toEqual([
      undefined,
      { touch: 'H' },
      { touch: 'P' },
      { touch: 'T' },
      { touch: 'T' },
      { slideTo: { fret: 8, from: 0, at: 1 } },
      undefined,
    ]);
  });
});

describe('Ver el palm mute y los armónicos', () => {
  it('Palm mute y armónico: cada nota lleva lo suyo', () => {
    expect(techniquesOf('Palm mute y armónicos')).toEqual([
      { palmMute: true },
      { harmonic: true },
      { harmonic: true },
      undefined,
    ]);
  });
});

describe('Combinar técnicas', () => {
  const bend = [{ at: 0, value: 0 }, { at: 1, value: 4 }];
  const vibrato = [{ from: 0, to: 1, wide: false }];

  it('varias en una nota; en un acorde, cada nota solo las suyas, y el tapping del acorde en todas', () => {
    const [single, ...chords] = notesOf('Combinadas');

    expect(single!.techniques).toEqual({ bend, vibrato, palmMute: true });
    expect(chords.map(({ string, techniques }) => [string, techniques])).toEqual([
      [2, undefined],
      [3, { vibrato }],
      [4, { bend }],
      [4, { touch: 'T' }],
      [5, { touch: 'T' }],
    ]);
  });
});

/** Los eventos de una pista de un archivo, con su segundo de inicio y sus técnicas. */
const eventsOf = (file: string, name: string) => {
  const score = parseScore(readTestScore(file));
  const events = createTimeline(score).events(score.tracks.findIndex((track) => track.name === name));
  return events.map(({ start, techniques }) => ({ start, techniques }));
};

describe('Tiempos de las técnicas en segundos', () => {
  it('a 120, desde el inicio de la nota: bending, vibrato en la parte ligada y llegada del slide', () => {
    expect(eventsOf('articulations.gp', 'Tiempos')).toEqual([
      { start: 2, techniques: { bend: [{ at: 0, value: 0 }, { at: 0.25, value: 4 }, { at: 0.5, value: 0 }] } },
      { start: 4, techniques: { vibrato: [{ from: 0.5, to: 1, wide: false }] } },
      { start: 6, techniques: { slideTo: { fret: 8, from: 0.5, at: 1 } } },
      { start: 7, techniques: undefined },
    ]);
  });

  it('con un cambio de tempo dentro de la nota y en cada repetición', () => {
    // La primera negra va a 120 y la ligada a 60. El compás dura 3,5 s y se toca dos veces.
    const bend = [{ at: 0, value: 0 }, { at: 0.5, value: 4 }, { at: 1.5, value: 4 }];

    expect(eventsOf('articulation-tempos.gp', 'Tempo')).toEqual([
      { start: 0, techniques: { bend } },
      { start: 3.5, techniques: { bend } },
    ]);
  });
});

describe('Una nota ligada: la cuerda se mantiene hasta lo que diga la siguiente', () => {
  it('estirada y mantenida, sigue arriba hasta la ligada que empieza sin estirar; y plana hasta una previa', () => {
    const [held, previous] = parseScore(readTestScore('articulation-ties.gp')).tracks[0]!.notes;

    // Sube en el primer pulso de una blanca con puntillo y la ligada es una negra que vuelve a estirar.
    expect(held!.techniques!.bend).toEqual([
      { at: 0, value: 0 },
      { at: expect.closeTo(1, 6), value: 4 },
      { at: 3, value: 4 },
      { at: 3, value: 0 },
      { at: 4, value: 4 },
    ]);
    expect(previous!.techniques!.bend).toEqual([{ at: 1, value: 0 }, { at: 1, value: 4 }, { at: 2, value: 4 }]);
  });
});
