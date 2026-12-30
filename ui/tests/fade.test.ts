import { describe, expect, it } from 'vitest';
import { createDrumScene } from '../src/drum-scene';
import { glowAt, opacityAt } from '../src/fade';
import { createScene } from '../src/scene';
import { visibleSeconds } from '../src/spacing';

/** Lo que dura una semicorchea a 160 pulsos por minuto, en segundos. */
const SIXTEENTH = 60 / 160 / 4;
const starts = Array.from({ length: 100 }, (_, index) => index * SIXTEENTH);

const guitar = createScene(
  starts.map((start) => ({ start, duration: SIXTEENTH, string: 1, fret: 5, dead: false, key: 45, unpicked: false })),
  6,
);
const drums = createDrumScene(starts.map((start) => ({ start, piece: 'snare' as const, hiHatStroke: null })));

const KINDS = [
  { kind: 'guitarra', at: (seconds: number, visible: number) => guitar.at(seconds, false, visible) },
  { kind: 'batería', at: (seconds: number, visible: number) => drums.at(seconds, visible) },
];

describe.each([
  { percentage: 100, visible: visibleSeconds(1) },
  { percentage: 150, visible: visibleSeconds(1.5) },
  { percentage: 200, visible: visibleSeconds(2) },
])('Intensidad según la distancia, al $percentage %', ({ visible }) => {
  it.each(KINDS)('Semicorcheas a 160: la resaltada, entera, y detrás, menos y sin subir nunca: $kind', ({ at }) => {
    // Justo sobre una nota, recién pasada y a punto de llegar la siguiente.
    for (const seconds of [10 * SIXTEENTH, 10.1 * SIXTEENTH, 10.9 * SIXTEENTH]) {
      const upcoming = at(seconds, visible).filter(({ timeLeft }) => timeLeft > -1e-6);
      expect(upcoming.length).toBeGreaterThan(15);
      expect(upcoming.map(({ next }) => next)).toEqual(upcoming.map((_, index) => index === 0));

      const opacities = upcoming.map((item) => opacityAt(item, visible));
      const glows = upcoming.map((item) => glowAt(item, visible));
      expect(opacities[0]).toBe(1);
      expect(glows[0]).toBe(1);
      expect(opacities[1]).toBeLessThanOrEqual(0.95);
      expect(glows[1]).toBeLessThan(1);
      for (const levels of [opacities, glows]) {
        expect(levels).toEqual([...levels].sort((a, b) => b - a));
        expect(Math.min(...levels)).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('las que ya suenan se ven enteras y con todo su halo', () => {
    const sounding = { timeLeft: -0.05, next: false };

    expect(opacityAt(sounding, visible)).toBe(1);
    expect(glowAt(sounding, visible)).toBe(1);
  });

  it('Al fondo: alrededor del 12 %, salvo si es la próxima', () => {
    const opacity = opacityAt({ timeLeft: visible, next: false }, visible);

    // La intensidad va en pasos del 5 %.
    expect(Math.abs(opacity - 0.12)).toBeLessThan(0.05);
    expect(opacityAt({ timeLeft: visible, next: true }, visible)).toBe(1);
  });
});
