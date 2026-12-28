import { describe, expect, it } from 'vitest';
import { parseScore, type TimeSignature } from '../src/score-reader';
import { readTestScore } from './helpers';

const open = (file: string) => parseScore(readTestScore(file));

const timeSignature = (numerator: number, denominator: number): TimeSignature => ({ numerator, denominator });

describe('Compás de la cuenta atrás: compás escrito de cada compás', () => {
  it('Anacrusa y compás de 6/8: la anacrusa es de 4/4 aunque dure una negra', () => {
    expect(open('pickup.gp').timeSignatures).toEqual([timeSignature(4, 4), timeSignature(4, 4), timeSignature(3, 4), timeSignature(6, 8)]);
  });

  it.each(['quintet.gp3', 'quintet.gp4', 'quintet.gp5', 'quintet.gpx', 'quintet.gp'])(
    'Cada formato admitido: los 8 compases de %s son de 4/4',
    (file) => {
      expect(open(file).timeSignatures).toEqual(Array.from({ length: 8 }, () => timeSignature(4, 4)));
    },
  );
});
