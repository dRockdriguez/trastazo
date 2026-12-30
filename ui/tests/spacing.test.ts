import { describe, expect, it } from 'vitest';
import { createDrumScene, lanesInUse } from '../src/drum-scene';
import { createScene, handZone, stringsInUse, visibleBoundaries } from '../src/scene';
import { distanceTo, HAND_SECONDS, ROAD_LENGTH, visibleSeconds } from '../src/spacing';

const SEPARATIONS = [
  { percentage: 100, separation: 1, appearsAt: 6 },
  { percentage: 150, separation: 1.5, appearsAt: 7.333 },
  { percentage: 200, separation: 2, appearsAt: 8 },
];

/** Una nota de guitarra en la cuerda más grave, en el traste 5. Tiempos en segundos. */
const note = (start: number, duration = 0.25) => ({ start, duration, string: 1, fret: 5, dead: false, key: 45, unpicked: false });
const snare = (start: number) => ({ start, piece: 'snare' as const, hiHatStroke: null });

const notesAt = (starts: number[], seconds: number, separation: number) =>
  createScene(starts.map((start) => note(start)), 6).at(seconds, false, visibleSeconds(separation));
const hitsAt = (starts: number[], seconds: number, separation: number) =>
  createDrumScene(starts.map(snare)).at(seconds, visibleSeconds(separation));

/** Los segundos que faltan para cada cosa a la vista, en guitarra, en batería y en las rayas de compás. */
const KINDS = [
  {
    kind: 'notas',
    timesAt: (starts: number[], seconds: number, separation: number) =>
      notesAt(starts, seconds, separation).map(({ timeLeft }) => timeLeft),
  },
  {
    kind: 'golpes',
    timesAt: (starts: number[], seconds: number, separation: number) =>
      hitsAt(starts, seconds, separation).map(({ timeLeft }) => timeLeft),
  },
  {
    kind: 'rayas de compás',
    timesAt: (starts: number[], seconds: number, separation: number) =>
      visibleBoundaries(starts, seconds, visibleSeconds(separation)),
  },
];

describe('Separación entre las notas', () => {
  it.each(KINDS)('Al 100 %, como antes, y al 200 %, el doble de separación: $kind', ({ timesAt }) => {
    const gap = (seconds: number, separation: number) => {
      const [first, second] = timesAt([1, 1 + seconds], 0, separation).map((timeLeft) => distanceTo(timeLeft, separation));
      return second! - first!;
    };

    expect(gap(1, 1)).toBeCloseTo(15, 6);
    expect(gap(0.25, 1)).toBeCloseTo(3.75, 6);
    expect(gap(0.25, 2)).toBeCloseTo(7.5, 6);
  });

  it('El doble de separación: la estela de una nota de 1 segundo mide el doble', () => {
    const tailLength = (separation: number) => {
      const [long] = createScene([note(1, 1)], 6).at(0, false, visibleSeconds(separation));
      return distanceTo(long!.tail, separation);
    };

    expect(tailLength(1)).toBeCloseTo(15, 6);
    expect(tailLength(2)).toBeCloseTo(30, 6);
  });

  describe.each(SEPARATIONS)('al $percentage %', ({ separation, appearsAt }) => {
    it.each(KINDS)('Cada nota llega en su instante: $kind', ({ timesAt }) => {
      const distanceAt = (seconds: number) => distanceTo(timesAt([2], seconds, separation)[0]!, separation);

      expect(distanceAt(1.999)).toBeGreaterThan(0);
      expect(distanceAt(2)).toBeCloseTo(0, 6);
    });

    it.each(KINDS)('Antelación con cada separación: $kind', ({ timesAt }) => {
      expect(timesAt([10], appearsAt - 0.001, separation)).toEqual([]);
      const [timeLeft] = timesAt([10], appearsAt + 0.001, separation);
      // Aparecen al fondo de la carretera.
      expect(Math.abs(distanceTo(timeLeft!, separation) - ROAD_LENGTH)).toBeLessThan(0.1);
    });

    it('Cuerdas y carriles: se encienden 1,5 segundos antes', () => {
      expect(stringsInUse(notesAt([10], 8.4, separation))).toEqual(new Set());
      expect(stringsInUse(notesAt([10], 8.6, separation))).toEqual(new Set([1]));
      expect(lanesInUse(hitsAt([10], 8.4, separation))).toEqual(new Set());
      expect(lanesInUse(hitsAt([10], 8.6, separation))).toEqual(new Set([2]));
    });
  });

  it('la carretera mide 60 unidades', () => {
    expect(ROAD_LENGTH).toBe(60);
  });

  // Que la vista lleve siempre las notas de esos 3 segundos se comprueba en screen-playback.test.ts.
  it('Trastes de la mano: se iluminan con las notas de los próximos 3 segundos', () => {
    const zoneAt = (seconds: number) => handZone(createScene([note(10)], 6).at(seconds, false, HAND_SECONDS));

    expect(zoneAt(6.9)).toBeNull();
    expect(zoneAt(7.1)).toEqual({ from: 5, to: 8 });
  });
});

describe('Límites de los compases', () => {
  it('Compases en una repetición: en el segundo 7, al 100 %, se ven a 1 y a 3 segundos', () => {
    expect(visibleBoundaries([0, 2, 4, 6, 8, 10, 12], 7, visibleSeconds(1))).toEqual([1, 3]);
  });
});
