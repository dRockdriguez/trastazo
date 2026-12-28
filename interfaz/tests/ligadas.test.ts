import { describe, expect, it } from 'vitest';
import { leerPartitura } from '../src/lector';
import { leerPartituraDePrueba } from './ayudas';

type Fila = [compas: number, posicion: number, duracion: number, cuerda: number, traste: number];

/** Compás desde 1, posición y duración en negras, cuerda (1 = la más grave) y traste. */
const notas = (...filas: Fila[]) =>
  filas.map(([compas, posicion, duracion, cuerda, traste]) => ({
    compas,
    posicion,
    duracion,
    cuerda,
    traste,
    muerta: false,
  }));

const notasDe = (nombre: string) =>
  leerPartitura(leerPartituraDePrueba('ligadas.gp')).pistas.find((pista) => pista.nombre === nombre)!.notas;

describe('Nota ligada: alarga la anterior y no aparece como nota nueva', () => {
  it('dentro del compás; la siguiente en el mismo traste, sin ligar, sí es nueva', () => {
    expect(notasDe('Mismo compás')).toEqual(notas([1, 0, 2, 3, 5], [1, 2, 1, 3, 5], [1, 3, 1, 3, 7]));
  });

  it('de un compás al siguiente: la duración pasa del final del compás', () => {
    expect(notasDe('Compás siguiente')).toEqual(notas([1, 0, 2, 1, 3], [1, 2, 3, 2, 5], [2, 1, 1, 2, 7]));
  });

  it('tres seguidas: la primera suma las dos ligadas', () => {
    expect(notasDe('Tres seguidas')).toEqual(
      notas([1, 1, 1, 1, 3], [1, 2, 1, 2, 5], [1, 3, 3, 3, 7], [2, 2, 1, 3, 9]),
    );
  });

  it('en un acorde: solo se alarga la nota ligada y las demás son nuevas', () => {
    expect(notasDe('Acorde')).toEqual(
      notas([1, 0, 2, 2, 7], [1, 0, 4, 3, 5], [1, 0, 2, 4, 4], [1, 2, 2, 2, 9], [1, 2, 2, 4, 6]),
    );
  });
});
