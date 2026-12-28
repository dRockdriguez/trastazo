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

/** Los segundos que faltan para cada límite de compás a la vista. */
export function limitesALaVista(limites: number[], segundo: number): number[] {
  return limites.map((limite) => limite - segundo).filter((faltan) => faltan >= 0 && faltan <= SEGUNDOS_VISIBLES);
}

/** Con cuánta antelación se enciende una cuerda antes de tocarla. */
const SEGUNDOS_DE_AVISO = 1.5;

/** Las cuerdas que suenan o que se tocan enseguida. */
export function cuerdasEnUso(notas: NotaVisible[]): Set<number> {
  return new Set(notas.filter(({ faltan }) => faltan <= SEGUNDOS_DE_AVISO).map(({ cuerda }) => cuerda));
}

/** Los trastes de una guitarra. */
export const TRASTES = 24;

/** Uno por dedo. */
const TRASTES_DE_LA_MANO = 4;

export interface ZonaDeLaMano {
  desde: number;
  hasta: number;
}

/** Los trastes que se alcanzan sin mover la mano para tocar lo más próximo, o null si no hay nada que pisar. */
export function zonaDeLaMano(notas: NotaVisible[]): ZonaDeLaMano | null {
  const proximo = notas.find(({ faltan, alAire }) => faltan > 0 && !alAire)?.faltan ?? Infinity;
  // Una nota que se mantiene mientras se tocan otras, como un bajo bajo una melodía, no dice dónde está la mano.
  const todas = notas.filter(({ alAire, faltan, estela }) => !alAire && (faltan > 0 || estela <= proximo + 1e-6));
  // La mano está en lo último que se ha tocado. Si no suena nada, en lo próximo.
  const ultimoAtaque = todas.filter(({ faltan }) => faltan <= 0).at(-1)?.faltan;
  const pisadas = ultimoAtaque === undefined ? todas : todas.filter(({ faltan }) => faltan >= ultimoAtaque);
  const primera = pisadas[0];
  if (!primera) return null;

  let desde = primera.traste;
  let hasta = primera.traste;
  for (const { traste, grupo } of pisadas) {
    const abajo = Math.min(desde, traste);
    const arriba = Math.max(hasta, traste);
    const esDelPrimerAcorde = grupo !== null && grupo === primera.grupo;
    if (arriba - abajo >= TRASTES_DE_LA_MANO && !esDelPrimerAcorde) break;
    desde = abajo;
    hasta = arriba;
  }
  hasta = Math.min(Math.max(hasta, desde + TRASTES_DE_LA_MANO - 1), Math.max(hasta, TRASTES));
  return { desde: Math.min(desde, hasta - TRASTES_DE_LA_MANO + 1), hasta };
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
