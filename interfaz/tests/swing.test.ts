import { describe, expect, it } from 'vitest';
import { leerPartitura } from '../src/lector';
import { leerPartituraDePrueba } from './ayudas';

const notasDe = (nombre: string) =>
  leerPartitura(leerPartituraDePrueba('swing.gp')).pistas.find((pista) => pista.nombre === nombre)!.notas;

/** Posición y duración en negras de las notas de un compás. */
const ritmo = (nombre: string, compas: number) =>
  notasDe(nombre)
    .filter((nota) => nota.compas === compas)
    .map(({ posicion, duracion }) => [posicion, duracion]);

// Con 4 decimales el error admitido es menor que un tick de alphaTab.
const filas = (...valores: [posicion: number, duracion: number][]) =>
  valores.map((fila) => fila.map((valor) => expect.closeTo(valor, 4)));

describe('Ritmo con swing', () => {
  it('ocho corcheas con swing: la primera de cada negra dura 2/3 y la segunda, 1/3', () => {
    expect(ritmo('Corcheas', 1)).toEqual(
      filas(
        [0, 2 / 3],
        [2 / 3, 1 / 3],
        [1, 2 / 3],
        [5 / 3, 1 / 3],
        [2, 2 / 3],
        [8 / 3, 1 / 3],
        [3, 2 / 3],
        [11 / 3, 1 / 3],
      ),
    );
  });

  it('el compás siguiente, sin swing, conserva las corcheas iguales', () => {
    expect(ritmo('Corcheas', 2)).toEqual(
      filas([0, 0.5], [0.5, 0.5], [1, 0.5], [1.5, 0.5], [2, 0.5], [2.5, 0.5], [3, 0.5], [3.5, 0.5]),
    );
  });

  it('una corchea ligada a la siguiente suma las dos duraciones con swing', () => {
    // La segunda corchea (1/3) está ligada a la tercera (2/3).
    expect(ritmo('Ligada', 1)).toEqual(filas([0, 2 / 3], [2 / 3, 1], [5 / 3, 1 / 3]));
  });
});
