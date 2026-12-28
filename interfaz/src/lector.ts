import { importer, type model } from '@coderline/alphatab';
import { esGuitarPro } from './formato';
import { tipoDeInstrumento, type TipoDeInstrumento } from './instrumentos';

export interface Pista {
  nombre: string;
  tipo: TipoDeInstrumento;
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

/** El archivo está dañado o no es de Guitar Pro. */
export class ArchivoIlegible extends Error {
  override name = 'ArchivoIlegible';
}

export function leerPartitura(bytes: Uint8Array): Partitura {
  const partitura = cargarConAlphaTab(bytes);
  return {
    titulo: partitura.title,
    artista: partitura.artist,
    pistas: partitura.tracks.map((pista) => ({
      nombre: pista.name,
      tipo: tipoDeInstrumento(
        pista.playbackInfo.program,
        pista.staves.some((pentagrama) => pentagrama.isPercussion),
      ),
    })),
    tempos: partitura.masterBars.flatMap((compas) =>
      compas.tempoAutomations.map((cambio) => ({
        compas: compas.index + 1,
        posicion: cambio.ratioPosition,
        pulsosPorMinuto: cambio.value,
      })),
    ),
  };
}

function cargarConAlphaTab(bytes: Uint8Array): model.Score {
  // alphaTab también lee formatos que no son de Guitar Pro y archivos cortados.
  if (!esGuitarPro(bytes)) throw new ArchivoIlegible('El archivo no es de Guitar Pro o está cortado');

  let partitura: model.Score;
  try {
    partitura = importer.ScoreLoader.loadScoreFromBytes(bytes);
  } catch (error) {
    throw new ArchivoIlegible('alphaTab no ha podido leer el archivo', { cause: error });
  }
  if (partitura.tracks.length === 0 || partitura.masterBars.length === 0) {
    throw new ArchivoIlegible('La partitura no tiene pistas o no tiene compases');
  }
  return partitura;
}
