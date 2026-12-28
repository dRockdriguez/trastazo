import type { Partitura } from './lector';

export interface DatosDePista {
  /** Compases escritos, sin sumar las repeticiones. */
  compases: number;
  tempoInicial: number;
  /** Nombres de las cuerdas de grave a aguda, o null si la pista no es de guitarra ni de bajo. */
  afinacion: string[] | null;
}

const NOTAS = ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'];

export function datosDePista(partitura: Partitura, indicePista: number): DatosDePista {
  const { cuerdas } = partitura.pistas[indicePista]!;
  return {
    compases: partitura.compases,
    tempoInicial: partitura.tempos[0]!.pulsosPorMinuto,
    afinacion: cuerdas.length > 0 ? cuerdas.map((nota) => NOTAS[nota % 12]!) : null,
  };
}
