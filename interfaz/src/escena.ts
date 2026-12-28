import type { Evento } from './linea-de-tiempo';

/** Con cuánta antelación aparece una nota al fondo de la autopista. */
export const SEGUNDOS_VISIBLES = 3;

/** Las notas que duran más de 0,3 segundos llevan estela. El margen absorbe los errores de redondeo. */
const DURACION_SIN_ESTELA = 0.3 + 1e-6;

export interface NotaVisible {
  /** Segundos hasta la línea: 0 es la línea, y es negativo mientras pasa la estela. */
  faltan: number;
  /** Segundos de estela que quedan por pasar, o 0 si la nota no lleva. */
  estela: number;
  /** La 1 es la más grave. */
  cuerda: number;
  /** Puesto de la cuerda contando desde abajo, desde 0. */
  altura: number;
  color: string;
  traste: number;
  /** El número del traste, o una X si es una nota muerta. */
  texto: string;
  alAire: boolean;
  /** El mismo número en todas las notas de un acorde, o null si es una nota suelta. */
  grupo: number | null;
}

export interface Escena {
  /** Notas que se ven en ese segundo de la canción. */
  en(segundo: number, graveArriba: boolean): NotaVisible[];
}

/** Los eventos van ordenados por su inicio. */
export function crearEscena(eventos: Evento[], numeroDeCuerdas: number): Escena {
  let ultimoFin = -Infinity;
  const notas = eventos.map(({ inicio, duracion, cuerda, traste, muerta }) => {
    const fin = duracion > DURACION_SIN_ESTELA ? inicio + duracion : inicio;
    ultimoFin = Math.max(ultimoFin, fin);
    return {
      inicio,
      fin,
      /** El fin más tardío hasta esta nota. Nunca baja, así que permite buscar aunque haya notas largas. */
      ultimoFin,
      cuerda,
      color: colorDeCuerda(cuerda, numeroDeCuerdas),
      traste,
      texto: muerta ? 'X' : String(traste),
      alAire: traste === 0,
      grupo: null as number | null,
    };
  });
  notas.forEach((nota, indice) => {
    const anterior = notas[indice - 1];
    if (anterior?.inicio !== nota.inicio) return;
    anterior.grupo ??= indice - 1;
    nota.grupo = anterior.grupo;
  });

  return {
    en(segundo, graveArriba) {
      const visibles: NotaVisible[] = [];
      for (let i = primeroQue(notas, (nota) => nota.ultimoFin >= segundo); i < notas.length; i++) {
        const { inicio, fin, cuerda, color, traste, texto, alAire, grupo } = notas[i]!;
        if (inicio > segundo + SEGUNDOS_VISIBLES) break;
        if (fin < segundo) continue;
        visibles.push({
          faltan: inicio - segundo,
          estela: fin - Math.max(inicio, segundo),
          cuerda,
          altura: alturaDeCuerda(cuerda, numeroDeCuerdas, graveArriba),
          color,
          traste,
          texto,
          alAire,
          grupo,
        });
      }
      return visibles;
    },
  };
}

/** De Mi grave a Mi agudo en una guitarra de 6. El último es el de la cuerda grave añadida. */
const COLORES = ['#ff4d4d', '#ffd92e', '#3d8bff', '#ff9230', '#46d957', '#b566ff', '#5cf2f2'];

/** Las cuerdas que comparten el bajo y la guitarra tienen el mismo color en los dos. */
export function colorDeCuerda(cuerda: number, numeroDeCuerdas: number): string {
  // El bajo de 5 y la guitarra de 7 añaden un Si por debajo del Mi grave.
  const conGraveAnadida = numeroDeCuerdas === 5 || numeroDeCuerdas === 7;
  const desdeMiGrave = conGraveAnadida ? cuerda - 2 : cuerda - 1;
  return COLORES[(desdeMiGrave + COLORES.length) % COLORES.length]!;
}

/** Puesto de la cuerda contando desde abajo, desde 0. */
export function alturaDeCuerda(cuerda: number, numeroDeCuerdas: number, graveArriba: boolean): number {
  return graveArriba ? numeroDeCuerdas - cuerda : cuerda - 1;
}

/** Índice del primer elemento que cumple la condición, o la longitud si no hay. Detrás de él, todos la cumplen. */
function primeroQue<T>(elementos: T[], cumple: (elemento: T) => boolean): number {
  let desde = 0;
  let hasta = elementos.length;
  while (desde < hasta) {
    const mitad = (desde + hasta) >> 1;
    if (cumple(elementos[mitad]!)) hasta = mitad;
    else desde = mitad + 1;
  }
  return desde;
}
