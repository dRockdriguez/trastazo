import { describe, expect, it } from 'vitest';
import { trackDetails } from '../src/track-details';
import { parseScore } from '../src/score-reader';
import { readTestScore } from './helpers';

// Orden de las pistas en quinteto.gp: guitarra, bajo, batería, voz y teclado.
const GUITAR = 0;
const BASS = 1;
const DRUMS = 2;

function open(file: string) {
  return parseScore(readTestScore(file));
}

describe('Mostrar los datos de la pista elegida', () => {
  it('Guitarra: 8 compases, tempo inicial de 120 y las seis cuerdas de grave a aguda', () => {
    expect(trackDetails(open('quintet.gp'), GUITAR)).toEqual({
      bars: 8,
      initialTempo: 120,
      tuningNames: ['Mi', 'La', 'Re', 'Sol', 'Si', 'Mi'],
    });
  });

  it('Bajo: 8 compases, tempo inicial de 120 y las cuatro cuerdas de grave a aguda', () => {
    expect(trackDetails(open('quintet.gp'), BASS)).toEqual({
      bars: 8,
      initialTempo: 120,
      tuningNames: ['Mi', 'La', 'Re', 'Sol'],
    });
  });

  it('Batería: 8 compases y tempo inicial de 120, sin afinación', () => {
    expect(trackDetails(open('quintet.gp'), DRUMS)).toEqual({
      bars: 8,
      initialTempo: 120,
      tuningNames: null,
    });
  });

  it('Partitura con repeticiones: 8 compases aunque los 4 primeros se repitan', () => {
    expect(trackDetails(open('repeats.gp'), 0).bars).toBe(8);
  });
});
