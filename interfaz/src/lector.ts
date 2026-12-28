import { importer, type model } from '@coderline/alphatab';
import { esGuitarPro } from './formato';
import { nombreDeInstrumento, tipoDeInstrumento, type TipoDeInstrumento } from './instrumentos';

export interface Pista {
  nombre: string;
  /** Nombre del instrumento que ve el usuario. */
  instrumento: string;
  tipo: TipoDeInstrumento;
  /** Notas MIDI de las cuerdas al aire, de grave a aguda. Vacía si no es guitarra ni bajo. */
  cuerdas: number[];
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
  /** Número de compases escritos, sin sumar las repeticiones. */
  compases: number;
  pistas: Pista[];
  /** Nunca está vacía: el primero es el tempo inicial, en el compás 1. */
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
    compases: partitura.masterBars.length,
    pistas: partitura.tracks.map(leerPista),
    tempos: leerTempos(partitura),
  };
}

function leerPista(pista: model.Track): Pista {
  const programa = pista.playbackInfo.program;
  const esPercusion = pista.staves.some((pentagrama) => pentagrama.isPercussion);
  const tipo = tipoDeInstrumento(programa, esPercusion);
  return {
    nombre: pista.name,
    instrumento: nombreDeInstrumento(programa, esPercusion),
    tipo,
    cuerdas: leerCuerdas(pista, tipo),
  };
}

function leerCuerdas(pista: model.Track, tipo: TipoDeInstrumento): number[] {
  // alphaTab también da cuerdas a las pistas que no las tienen, como voz o batería.
  if (tipo !== 'guitarra' && tipo !== 'bajo') return [];
  // alphaTab las ordena de aguda a grave.
  return [...pista.staves[0]!.tuning].reverse();
}

function leerTempos(partitura: model.Score): Tempo[] {
  const tempos = partitura.masterBars.flatMap((compas) =>
    compas.tempoAutomations
      // Si hay varios en la misma posición, vale el último.
      .filter((cambio, i, todos) => !todos.slice(i + 1).some((otro) => otro.ratioPosition === cambio.ratioPosition))
      .map((cambio) => ({
        compas: compas.index + 1,
        posicion: cambio.ratioPosition,
        pulsosPorMinuto: cambio.value,
      })),
  );
  // Si el compás 1 no trae tempo, `score.tempo` da el que usa alphaTab por defecto: 120.
  if (tempos[0]?.compas !== 1) tempos.unshift({ compas: 1, posicion: 0, pulsosPorMinuto: partitura.tempo });
  return tempos;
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
