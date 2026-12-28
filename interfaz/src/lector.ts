import { importer } from '@coderline/alphatab';

export interface Pista {
  nombre: string;
}

export interface Partitura {
  titulo: string;
  artista: string;
  pistas: Pista[];
}

export function leerPartitura(bytes: Uint8Array): Partitura {
  const partitura = importer.ScoreLoader.loadScoreFromBytes(bytes);
  return {
    titulo: partitura.title,
    artista: partitura.artist,
    pistas: partitura.tracks.map((pista) => ({ nombre: pista.name })),
  };
}
