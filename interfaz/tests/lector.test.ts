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
