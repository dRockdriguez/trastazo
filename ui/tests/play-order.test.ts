import { describe, expect, it } from 'vitest';
import { parseScore } from '../src/score-reader';
import { readTestScore } from './helpers';

const open = (file: string) => parseScore(readTestScore(file));

describe('Las repeticiones se tocan: orden de los compases escritos', () => {
  it.each([
    { scenario: 'Trozo repetido', file: 'repeats.gp', playOrder: [1, 2, 3, 4, 1, 2, 3, 4, 5, 6, 7, 8] },
    { scenario: 'Primera y segunda casilla', file: 'endings.gp', playOrder: [1, 2, 1, 3, 4] },
    { scenario: 'Salto al principio (Da Capo al Fine)', file: 'da-capo.gp', playOrder: [1, 2, 3, 1, 2] },
    { scenario: 'Sin repeticiones y con anacrusa', file: 'pickup.gp', playOrder: [1, 2, 3, 4] },
  ])('$scenario', ({ file, playOrder }) => {
    expect(open(file).playOrder).toEqual(playOrder);
  });
});

describe('Cada nota llega en su momento: duración en negras de cada compás escrito', () => {
  it('Trozo repetido: una duración por compás escrito, no por compás tocado', () => {
    expect(open('repeats.gp').durations).toEqual([4, 4, 4, 4, 4, 4, 4, 4]);
  });

  it('Anacrusa de una negra, 4/4, 3/4 y 6/8', () => {
    expect(open('pickup.gp').durations).toEqual([1, 4, 3, 3]);
  });
});
