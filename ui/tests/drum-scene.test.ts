import { describe, expect, it } from 'vitest';
import { createDrumScene, KICK_COLOR, LANES, lanesInUse, type VisibleHit } from '../src/drum-scene';
import type { DrumPiece, HiHatStroke } from '../src/drums';
import type { DrumEvent } from '../src/timeline';

/** Un golpe; el charles va cerrado, salvo lo que diga el test. Tiempos en segundos. */
const hit = (start: number, piece: DrumPiece, hiHatStroke: HiHatStroke = 'closed'): DrumEvent => ({
  start,
  piece,
  hiHatStroke: piece === 'hiHat' ? hiHatStroke : null,
});

/** Los golpes que se ven, con 3 segundos de antelación. */
const view = (events: DrumEvent[], seconds: number) => createDrumScene(events).at(seconds, 3);

/** Cómo se ve un golpe suelto al llegar a la línea. */
const onLine = (piece: DrumPiece, hiHatStroke?: HiHatStroke): VisibleHit => {
  const hits = view([hit(2, piece, hiHatStroke)], 2);
  expect(hits).toHaveLength(1);
  return hits[0]!;
};

const near = (value: number) => expect.closeTo(value, 6);

describe('Carriles de la batería', () => {
  it('Carriles fijos: son siete, en orden de izquierda a derecha y con su nombre', () => {
    expect(LANES.map(({ piece, name }) => [piece, name])).toEqual([
      ['hiHat', 'Charles'],
      ['crash', 'Crash'],
      ['snare', 'Caja'],
      ['highTom', 'Tom agudo'],
      ['midTom', 'Tom medio'],
      ['floorTom', 'Tom de suelo'],
      ['ride', 'Ride'],
    ]);
  });

  it('los siete carriles y el bombo tienen colores distintos', () => {
    const colors = [...LANES.map(({ color }) => color), KICK_COLOR];

    expect(colors.every((color) => typeof color === 'string' && color !== '')).toBe(true);
    expect(new Set(colors).size).toBe(8);
  });

  it.each([
    { piece: 'hiHat', lane: 0 },
    { piece: 'crash', lane: 1 },
    { piece: 'snare', lane: 2 },
    { piece: 'highTom', lane: 3 },
    { piece: 'midTom', lane: 4 },
    { piece: 'floorTom', lane: 5 },
    { piece: 'ride', lane: 6 },
  ] as const)('$piece va a su carril y lleva su color', ({ piece, lane }) => {
    expect(onLine(piece)).toMatchObject({ piece, lane, color: LANES[lane]!.color });
  });

  it('Bombo: es una barra con su color, sin carril', () => {
    expect(onLine('kick')).toMatchObject({ piece: 'kick', lane: null, color: KICK_COLOR, shape: 'bar' });
  });
});

describe('Forma de los golpes de batería', () => {
  it.each([
    { piece: 'crash', shape: 'cymbal' },
    { piece: 'ride', shape: 'cymbal' },
    { piece: 'snare', shape: 'drum' },
    { piece: 'highTom', shape: 'drum' },
    { piece: 'midTom', shape: 'drum' },
    { piece: 'floorTom', shape: 'drum' },
  ] as const)('Platos y tambores: $piece tiene la forma $shape', ({ piece, shape }) => {
    expect(onLine(piece).shape).toBe(shape);
  });

  it.each([
    { stroke: 'open', shape: 'openCymbal' },
    { stroke: 'closed', shape: 'cymbal' },
    { stroke: 'pedal', shape: 'pedal' },
  ] as const)('Tres formas de tocar el charles: $stroke tiene la forma $shape, en el mismo carril', ({ stroke, shape }) => {
    expect(onLine('hiHat', stroke)).toMatchObject({ lane: 0, shape });
  });
});

describe('Los golpes se acercan a la línea', () => {
  it('golpe en el segundo 2: del 1,000 al 1,500 está más cerca, sin haber llegado', () => {
    const events = [hit(2, 'snare')];

    expect(view(events, 1).map(({ timeLeft }) => timeLeft)).toEqual([near(1)]);
    expect(view(events, 1.5).map(({ timeLeft }) => timeLeft)).toEqual([near(0.5)]);
  });

  it('está en la línea en su instante y desaparece al pasarla, sin tapar los siguientes', () => {
    const events = [hit(2, 'snare'), hit(2.5, 'ride')];
    const moment = (seconds: number) => view(events, seconds).map(({ piece, timeLeft }) => [piece, timeLeft]);

    expect(moment(2)).toEqual([['snare', near(0)], ['ride', near(0.5)]]);
    expect(moment(2.01)).toEqual([['ride', near(0.49)]]);
  });

  it('sigue en la línea en su instante aunque el redondeo lo deje un pelo por detrás', () => {
    // 0,1 + 0,2 da 0,30000000000000004.
    expect(view([hit(0.3, 'snare')], 0.1 + 0.2).map(({ timeLeft }) => timeLeft)).toEqual([near(0)]);
  });

  it.each([
    { testCase: 'charles y caja', pieces: ['hiHat', 'snare'] },
    { testCase: 'caja y bombo', pieces: ['snare', 'kick'] },
  ] as const)('Dos golpes a la vez: $testCase se ven los dos, con el mismo tiempo', ({ pieces }) => {
    const hits = view(pieces.map((piece) => hit(2, piece)), 1.5);

    expect(hits.map(({ piece }) => piece).sort()).toEqual([...pieces].sort());
    expect(hits[0]!.timeLeft).toBeCloseTo(0.5, 6);
    expect(hits[1]!.timeLeft).toBe(hits[0]!.timeLeft);
  });
});

describe('Siguiente golpe resaltado', () => {
  const events = [hit(2, 'kick'), hit(2, 'hiHat'), hit(2, 'snare'), hit(2.25, 'hiHat')];
  const highlighted = (seconds: number) =>
    view(events, seconds).filter(({ next }) => next).map(({ piece, timeLeft }) => [piece, timeLeft]);

  it('Golpes a la vez: se resaltan los tres, con el bombo, y el segundo charles no', () => {
    expect(highlighted(1.5)).toEqual([['kick', near(0.5)], ['hiHat', near(0.5)], ['snare', near(0.5)]]);
  });

  it('Parado sobre unos golpes, son esos; al cruzar la línea, el siguiente, y tras el último, ninguno', () => {
    expect(highlighted(2)).toEqual([['kick', near(0)], ['hiHat', near(0)], ['snare', near(0)]]);
    expect(highlighted(2.01)).toEqual([['hiHat', near(0.24)]]);
    expect(highlighted(2.26)).toEqual([]);
  });
});

describe('Carriles en uso', () => {
  it('Carril que se toca enseguida: con la caja a 1 segundo y el ride a 2, solo se enciende la caja', () => {
    expect(lanesInUse(view([hit(1, 'snare'), hit(2, 'ride')], 0))).toEqual(new Set([2]));
  });

  it('se encienden desde 1,5 segundos antes hasta que el golpe llega a la línea', () => {
    const events = [hit(0, 'hiHat'), hit(1.5, 'crash'), hit(1.6, 'ride')];

    expect(lanesInUse(view(events, 0))).toEqual(new Set([0, 1]));
  });

  it('el bombo no enciende ningún carril', () => {
    expect(lanesInUse(view([hit(1, 'kick')], 0))).toEqual(new Set());
  });
});
