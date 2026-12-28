import type { Partitura } from './lector';

export interface Seleccion {
  readonly activadas: readonly boolean[];
}

export function crearSeleccion(partitura: Partitura): Seleccion {
  return { activadas: partitura.pistas.map(() => true) };
}

export function cambiarActivada(seleccion: Seleccion, indicePista: number, activada: boolean): Seleccion {
  return {
    activadas: seleccion.activadas.map((anterior, indice) => (indice === indicePista ? activada : anterior)),
  };
}
