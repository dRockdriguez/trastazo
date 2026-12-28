import { importer } from '@coderline/alphatab';

export interface Pista {
  nombre: string;
}

export interface Tempo {
  /** Número de compás, desde 1. */
  compas: number;
  /** Posición dentro del compás: 0 es el principio y 1 el final. */
  posicion: number;
  pulsosPorMinuto: number;
}

export interface Partitura {
  titulo: string;
  artista: string;
  pistas: Pista[];
  tempos: Tempo[];
}

export function leerPartitura(bytes: Uint8Array): Partitura {
  const partitura = importer.ScoreLoader.loadScoreFromBytes(bytes);
  return {
    titulo: partitura.title,
    artista: partitura.artist,
    pistas: partitura.tracks.map((pista) => ({ nombre: pista.name })),
    tempos: partitura.masterBars.flatMap((compas) =>
      compas.tempoAutomations.map((cambio) => ({
        compas: compas.index + 1,
        posicion: cambio.ratioPosition,
        pulsosPorMinuto: cambio.value,
      })),
    ),
  };
}
