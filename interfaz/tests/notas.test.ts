import { describe, expect, it } from 'vitest';
import { leerPartitura } from '../src/lector';
import { leerPartituraDePrueba } from './ayudas';

type Fila = [compas: number, posicion: number, duracion: number, cuerda: number, traste: number, muerta?: 'X'];

/** Compás desde 1, posición y duración en negras, cuerda (1 = la más grave) y traste. */
const notas = (...filas: Fila[]) =>
  filas.map(([compas, posicion, duracion, cuerda, traste, muerta]) => ({
    compas,
    posicion,
    duracion,
    cuerda,
    traste,
    muerta: muerta === 'X',
  }));

const notasDe = (archivo: string, nombre: string) =>
  leerPartitura(leerPartituraDePrueba(archivo)).pistas.find((pista) => pista.nombre === nombre)!.notas;

describe('Número de cuerdas: cada nota lleva la cuerda que indica la partitura', () => {
  it('bajo de 4 cuerdas, con un silencio que no cuenta como nota', () => {
    expect(notasDe('cuerdas.gp', 'Bajo de 4')).toEqual(
      notas([1, 0, 1, 1, 3], [1, 1, 1, 2, 5], [1, 2, 1, 3, 7], [1, 3, 1, 4, 12], [2, 0, 2, 1, 1], [2, 3, 1, 4, 9]),
    );
  });

  it('bajo de 5 cuerdas', () => {
    expect(notasDe('cuerdas.gp', 'Bajo de 5')).toEqual(
      notas([1, 0, 1, 1, 2], [1, 1, 1, 2, 4], [1, 2, 1, 3, 6], [1, 3, 1, 5, 11], [2, 0, 2, 1, 5], [2, 2, 2, 5, 10]),
    );
  });

  it('guitarra de 6 cuerdas, con un acorde, una nota muerta y una de adorno', () => {
    expect(notasDe('cuerdas.gp', 'Guitarra de 6')).toEqual(
      notas(
        [1, 0, 1, 1, 3],
        [1, 1, 1, 6, 12],
        // Acorde de tres notas: misma posición, de grave a aguda.
        [1, 2, 1, 2, 7],
        [1, 2, 1, 3, 5],
        [1, 2, 1, 4, 4],
        [1, 3, 1, 3, 0, 'X'],
        // La de adorno le quita una fusa (0,125 negras) al final de la anterior.
        [2, 0, 0.875, 3, 5],
        [2, 0.875, 0.125, 4, 7],
        [2, 1, 1, 4, 9],
        [2, 2, 2, 1, 0],
      ),
    );
  });

  it('guitarra de 7 cuerdas', () => {
    expect(notasDe('cuerdas.gp', 'Guitarra de 7')).toEqual(
      notas([1, 0, 1, 1, 1], [1, 1, 1, 2, 3], [1, 2, 1, 6, 8], [1, 3, 1, 7, 15], [2, 0, 2, 1, 6], [2, 2, 2, 7, 14]),
    );
  });
});

describe('Ver las notas de la pista elegida: solo las llevan guitarras y bajos', () => {
  it.each(['Batería', 'Voz', 'Teclado'])('%s no lleva notas', (nombre) => {
    expect(notasDe('quinteto.gp', nombre)).toEqual([]);
  });
});

describe('Compases con el signo de repetir', () => {
  const trastes = (nombre: string) =>
    leerPartitura(leerPartituraDePrueba('compases-repetidos.gp'))
      .pistas.find((pista) => pista.nombre === nombre)!
      .notas.map(({ compas, posicion, traste }) => [compas, posicion, traste]);

  it('el signo simple repite las notas del compás anterior, también dos veces seguidas', () => {
    const cuatro = (compas: number) => [0, 1, 2, 3].map((posicion) => [compas, posicion, posicion + 1]);
    expect(trastes('Uno')).toEqual([...cuatro(1), ...cuatro(2), ...cuatro(3), [4, 0, 5], [5, 0, 6], [6, 0, 7]]);
  });

  it('el signo doble repite las de los dos compases anteriores', () => {
    expect(trastes('Dos')).toEqual([[1, 0, 1], [2, 0, 2], [3, 0, 1], [4, 0, 2], [5, 0, 5], [6, 0, 6]]);
  });
});
