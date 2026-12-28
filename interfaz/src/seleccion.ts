import type { Partitura } from './lector';

export interface Seleccion {
  readonly activadas: readonly boolean[];
  /** Índice de la pista elegida para tocar, o null si no hay ninguna. */
  readonly pistaQueSeToca: number | null;
}

export function crearSeleccion(partitura: Partitura): Seleccion {
  return { activadas: partitura.pistas.map(() => true), pistaQueSeToca: null };
}

export function cambiarActivada(seleccion: Seleccion, indicePista: number, activada: boolean): Seleccion {
  return {
    ...seleccion,
    activadas: seleccion.activadas.map((anterior, indice) => (indice === indicePista ? activada : anterior)),
  };
}

/** Si la pista no se puede tocar, la selección no cambia. */
export function elegirPista(seleccion: Seleccion, partitura: Partitura, indicePista: number): Seleccion {
  const pista = partitura.pistas[indicePista];
  if (!pista || pista.tipo === 'otro') return seleccion;
  return { ...seleccion, pistaQueSeToca: indicePista };
}
