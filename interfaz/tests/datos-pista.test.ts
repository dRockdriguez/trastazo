import { describe, expect, it } from 'vitest';
import { datosDePista } from '../src/datos-pista';
import { leerPartitura } from '../src/lector';
import { leerPartituraDePrueba } from './ayudas';

// Orden de las pistas en quinteto.gp: guitarra, bajo, batería, voz y teclado.
const GUITARRA = 0;
const BAJO = 1;
const BATERIA = 2;

function abrir(archivo: string) {
  return leerPartitura(leerPartituraDePrueba(archivo));
}

describe('Mostrar los datos de la pista elegida', () => {
  it('Guitarra: 8 compases, tempo inicial de 120 y las seis cuerdas de grave a aguda', () => {
    expect(datosDePista(abrir('quinteto.gp'), GUITARRA)).toEqual({
      compases: 8,
      tempoInicial: 120,
      afinacion: ['Mi', 'La', 'Re', 'Sol', 'Si', 'Mi'],
    });
  });

  it('Bajo: 8 compases, tempo inicial de 120 y las cuatro cuerdas de grave a aguda', () => {
    expect(datosDePista(abrir('quinteto.gp'), BAJO)).toEqual({
      compases: 8,
      tempoInicial: 120,
      afinacion: ['Mi', 'La', 'Re', 'Sol'],
    });
  });

  it('Batería: 8 compases y tempo inicial de 120, sin afinación', () => {
    expect(datosDePista(abrir('quinteto.gp'), BATERIA)).toEqual({
      compases: 8,
      tempoInicial: 120,
      afinacion: null,
    });
  });

  it('Partitura con repeticiones: 8 compases aunque los 4 primeros se repitan', () => {
    expect(datosDePista(abrir('repeticiones.gp'), 0).compases).toBe(8);
  });
});
