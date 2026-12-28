import type { Nota, Partitura } from './lector';

/** Una nota cada vez que suena. En una repetición, la misma nota da varios eventos. */
export interface Evento {
  /** Segundo de la canción en el que se toca. */
  inicio: number;
  /** En segundos. */
  duracion: number;
  /** La 1 es la más grave. */
  cuerda: number;
  traste: number;
  muerta: boolean;
}

/** Compás que se cuenta antes de empezar a tocar. */
export interface Cuenta {
  pulsos: number;
  /** Con la canción al 100 % de velocidad. */
  segundosPorPulso: number;
}

/** Segundos que se perdonan por redondeo, para que justo en un cambio de tempo valga el nuevo. */
const MARGEN_DE_REDONDEO = 1e-6;

export interface LineaDeTiempo {
  /** Duración de la canción en segundos, con sus repeticiones. */
  duracion: number;
  /** Notas de una pista en el orden en que se tocan. `pista` es su índice en la partitura. */
  eventos(pista: number): Evento[];
  /** Segundos en los que empieza cada compás, en el orden en que se tocan, y al final el fin del último. */
  limitesDeCompas: number[];
  /** Número del compás escrito que suena en ese segundo. */
  compasEn(segundo: number): number;
  /** Cuenta atrás para empezar en ese segundo, con su compás escrito y su tempo. */
  cuentaEn(segundo: number): Cuenta;
}

export function crearLineaDeTiempo(partitura: Partitura): LineaDeTiempo {
  /** Negra en la que empieza cada compás en el orden escrito. */
  const negrasDeCompases: number[] = [];
  let negras = 0;
  for (const duracion of partitura.duraciones) {
    negrasDeCompases.push(negras);
    negras += duracion;
  }

  const { segundosEscritos, segundosPorNegraEn } = crearRelojEscrito(partitura, negrasDeCompases);

  /** Compases en el orden en que se tocan, con el segundo de la canción en el que empiezan. */
  const vueltas: { compas: number; inicio: number }[] = [];
  // Si la canción empieza con una nota de adorno, el primer compás espera a que suene.
  let duracion = 0 - segundosEscritos(Math.min(0, ...adornosIniciales(partitura)));
  for (const compas of partitura.recorrido) {
    vueltas.push({ compas, inicio: duracion });
    const principio = negrasDeCompases[compas - 1]!;
    duracion += segundosEscritos(principio + partitura.duraciones[compas - 1]!) - segundosEscritos(principio);
  }

  const vueltaEn = (segundo: number) => ultimoHasta(vueltas, segundo, ({ inicio }) => inicio);

  return {
    duracion,
    limitesDeCompas: [...vueltas.map(({ inicio }) => inicio), duracion],
    eventos(pista) {
      const notasPorCompas = partitura.duraciones.map((): Nota[] => []);
      for (const nota of partitura.pistas[pista]!.notas) notasPorCompas[nota.compas - 1]!.push(nota);

      const eventos = vueltas.flatMap(({ compas, inicio }, indice) => {
        const principio = negrasDeCompases[compas - 1]!;
        const anterior = vueltas[indice - 1]?.compas;
        const finDelAnterior = anterior ? negrasDeCompases[anterior - 1]! + partitura.duraciones[anterior - 1]! : 0;
        /** Segundos desde el principio del compás. Antes de él, al tempo del compás que acaba de sonar. */
        const desdeElPrincipio = (posicion: number) => {
          const referencia = posicion < 0 ? finDelAnterior : principio;
          return segundosEscritos(referencia + posicion) - segundosEscritos(referencia);
        };
        return notasPorCompas[compas - 1]!.map((nota) => {
          const ataque = desdeElPrincipio(nota.posicion);
          return {
            inicio: inicio + ataque,
            duracion: desdeElPrincipio(nota.posicion + nota.duracion) - ataque,
            cuerda: nota.cuerda,
            traste: nota.traste,
            muerta: nota.muerta,
          };
        });
      });
      // Los adornos y los compases con más notas de las que caben invaden el compás de al lado.
      return eventos.sort((a, b) => a.inicio - b.inicio);
    },
    compasEn: (segundo) => vueltaEn(segundo).compas,
    cuentaEn(segundo) {
      const segundoConMargen = segundo + MARGEN_DE_REDONDEO;
      const { compas, inicio } = vueltaEn(segundoConMargen);
      const segundoEscrito = segundosEscritos(negrasDeCompases[compas - 1]!) + segundoConMargen - inicio;
      const { numerador, denominador } = partitura.metricas[compas - 1]!;
      return { pulsos: numerador, segundosPorPulso: (4 / denominador) * segundosPorNegraEn(segundoEscrito) };
    },
  };
}

/** Posiciones negativas del primer compás que suena, en todas las pistas para que sigan a la vez. */
function adornosIniciales({ pistas, recorrido }: Partitura): number[] {
  return pistas
    .flatMap(({ notas }) => notas)
    .filter(({ compas, posicion }) => compas === recorrido[0] && posicion < 0)
    .map(({ posicion }) => posicion);
}

/** Relaciona negras y segundos como si la partitura se tocara en el orden escrito, sin repeticiones ni saltos. */
function crearRelojEscrito(
  { tempos, duraciones }: Partitura,
  negrasDeCompases: number[],
): {
  segundosEscritos: (negra: number) => number;
  /** Lo que dura una negra al tempo de ese segundo escrito. */
  segundosPorNegraEn: (segundoEscrito: number) => number;
} {
  /** Trozos con el mismo tempo: dónde empiezan, en negras y en segundos. */
  const tramos: { negra: number; segundo: number; segundosPorNegra: number }[] = [];
  for (const { compas, posicion, pulsosPorMinuto } of tempos) {
    const negra = negrasDeCompases[compas - 1]! + posicion * duraciones[compas - 1]!;
    const anterior = tramos.at(-1);
    const segundo = anterior ? anterior.segundo + (negra - anterior.negra) * anterior.segundosPorNegra : 0;
    tramos.push({ negra, segundo, segundosPorNegra: 60 / pulsosPorMinuto });
  }

  return {
    segundosEscritos(negra) {
      const tramo = ultimoHasta(tramos, negra, ({ negra }) => negra);
      return tramo.segundo + (negra - tramo.negra) * tramo.segundosPorNegra;
    },
    segundosPorNegraEn: (segundoEscrito) =>
      ultimoHasta(tramos, segundoEscrito, ({ segundo }) => segundo).segundosPorNegra,
  };
}

/** Último elemento cuyo valor no pasa del límite, o el primero si todos pasan. Van ordenados por ese valor. */
function ultimoHasta<T>(elementos: T[], limite: number, valor: (elemento: T) => number): T {
  let desde = 0;
  let hasta = elementos.length;
  while (hasta - desde > 1) {
    const mitad = (desde + hasta) >> 1;
    if (valor(elementos[mitad]!) <= limite) desde = mitad;
    else hasta = mitad;
  }
  return elementos[desde]!;
}
