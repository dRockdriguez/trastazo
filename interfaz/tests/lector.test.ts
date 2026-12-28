import { describe, expect, it } from 'vitest';
import { leerPartitura } from '../src/lector';
import { leerPartituraDePrueba } from './ayudas';

describe('Mostrar los datos de la partitura', () => {
  it('Partitura con cinco pistas: lee el título, el artista y los nombres de las pistas en orden', () => {
    const partitura = leerPartitura(leerPartituraDePrueba('quinteto.gp'));

    expect(partitura.titulo).toBe('Ejercicio de prueba');
    expect(partitura.artista).toBe('Trastazo');
    expect(partitura.pistas.map((pista) => pista.nombre)).toEqual([
      'Guitarra solista',
      'Bajo',
      'Batería',
      'Voz',
      'Teclado',
    ]);
  });
});

describe('Conservar los cambios de tempo', () => {
  it('Canción con tres tempos: conserva 120, 90 y 140, cada uno en su posición original', () => {
    const partitura = leerPartitura(leerPartituraDePrueba('quinteto.gp'));

    expect(partitura.tempos).toEqual([
      { compas: 1, posicion: 0, pulsosPorMinuto: 120 },
      { compas: 3, posicion: 0, pulsosPorMinuto: 90 },
      { compas: 5, posicion: 0.5, pulsosPorMinuto: 140 },
    ]);
  });
});
