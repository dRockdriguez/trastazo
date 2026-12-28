import { importer, midi, model, Settings } from '@coderline/alphatab';
import { esGuitarPro } from './formato';
import { nombreDeInstrumento, tipoDeInstrumento, type TipoDeInstrumento } from './instrumentos';
import { beatsDe, leerNotas, leerTramosConSwing, TICKS_POR_NEGRA, type Tramo } from './lector-notas';

export interface Pista {
  nombre: string;
  /** Nombre del instrumento que ve el usuario. */
  instrumento: string;
  tipo: TipoDeInstrumento;
  /** Notas MIDI de las cuerdas al aire, de grave a aguda. Vacía si no es guitarra ni bajo. */
  cuerdas: number[];
  /** Ordenadas por compás, posición y cuerda. Vacía si no es guitarra ni bajo. */
  notas: Nota[];
}

export interface Nota {
  /** Número de compás escrito, desde 1. */
  compas: number;
  /** Posición dentro del compás, en negras. */
  posicion: number;
  /** En negras. */
  duracion: number;
  /** La 1 es la más grave. */
  cuerda: number;
  traste: number;
  /** Las que Guitar Pro escribe con una X. */
  muerta: boolean;
}

export interface Tempo {
  /** Número de compás, desde 1. */
  compas: number;
  /** Posición dentro del compás: 0 es el principio y 1 el final. */
  posicion: number;
  pulsosPorMinuto: number;
}

/** Compás escrito: 6/8 tiene numerador 6 y denominador 8. */
export interface Metrica {
  numerador: number;
  denominador: number;
}

export interface Partitura {
  titulo: string;
  artista: string;
  /** Número de compases escritos, sin sumar las repeticiones. */
  compases: number;
  /** Duración en negras de cada compás escrito. */
  duraciones: number[];
  /** La de cada compás escrito. Una anacrusa dura menos de lo que indica. */
  metricas: Metrica[];
  /** Números de los compases escritos, desde 1, en el orden en que se tocan. */
  recorrido: number[];
  pistas: Pista[];
  /** En orden. El primero es el tempo inicial: alphaTab pone 120 si el archivo no trae ninguno. */
  tempos: Tempo[];
}

/** El canal 10 del estándar MIDI, que alphaTab numera desde 0. */
const CANAL_DE_PERCUSION = 9;

/** El archivo está dañado o no es de Guitar Pro. */
export class ArchivoIlegible extends Error {
  override name = 'ArchivoIlegible';
}

export function leerPartitura(bytes: Uint8Array): Partitura {
  const carga = cargarConAlphaTab(bytes);
  const { partitura } = carga;
  const compasesTocados = leerCompasesTocados(partitura);
  const tramosConSwing = leerTramosConSwing(compasesTocados);
  return {
    titulo: partitura.title,
    artista: partitura.artist,
    compases: partitura.masterBars.length,
    duraciones: partitura.masterBars.map((compas) => compas.calculateDuration() / TICKS_POR_NEGRA),
    metricas: partitura.masterBars.map((compas) => ({
      numerador: compas.timeSignatureNumerator,
      denominador: compas.timeSignatureDenominator,
    })),
    recorrido: compasesTocados.map(({ masterBar }) => masterBar.index + 1),
    pistas: partitura.tracks.map((pista) => leerPista(pista, tramosConSwing)),
    tempos: leerTempos(carga),
  };
}

/** En el orden en que suenan: alphaTab resuelve repeticiones, casillas y saltos al generar el MIDI. */
function leerCompasesTocados(partitura: model.Score): midi.MasterBarTickLookup[] {
  const salida = new midi.AlphaSynthMidiFileHandler(new midi.MidiFile());
  const generador = new midi.MidiFileGenerator(partitura, new Settings(), salida);
  try {
    generador.generate();
  } catch (error) {
    throw new ArchivoIlegible('alphaTab no ha podido calcular el orden de los compases', { cause: error });
  }
  return generador.tickLookup.masterBars;
}

function leerPista(pista: model.Track, tramosConSwing: Map<model.Beat, Tramo>): Pista {
  const programa = pista.playbackInfo.program;
  // alphaTab solo marca como percusión las baterías; las congas, por ejemplo, se reconocen por el canal.
  const esPercusion =
    pista.playbackInfo.primaryChannel === CANAL_DE_PERCUSION ||
    pista.staves.some((pentagrama) => pentagrama.isPercussion);
  const tipo = tipoDeInstrumento(programa, esPercusion);
  // alphaTab también da cuerdas a las pistas que no las tienen, como voz o batería.
  const esGuitarraOBajo = tipo === 'guitarra' || tipo === 'bajo';
  return {
    nombre: pista.name,
    instrumento: nombreDeInstrumento(programa, esPercusion),
    tipo,
    cuerdas: esGuitarraOBajo ? leerCuerdas(pista) : [],
    notas: esGuitarraOBajo ? leerNotas(pista, tramosConSwing) : [],
  };
}

function leerCuerdas(pista: model.Track): number[] {
  // alphaTab las ordena de aguda a grave.
  return [...pista.staves[0]!.tuning].reverse();
}

function leerTempos({ partitura, temposDeNotas }: Carga): Tempo[] {
  // Compás y posición (redondeada, para que dos cálculos del mismo punto coincidan) de cada cambio.
  const cambios = new Map<string, Tempo>();
  const anotar = (tempo: Tempo) => cambios.set(`${tempo.compas}:${tempo.posicion.toFixed(6)}`, tempo);

  for (const compas of partitura.masterBars) {
    for (const cambio of compas.tempoAutomations) {
      anotar({ compas: compas.index + 1, posicion: cambio.ratioPosition, pulsosPorMinuto: cambio.value });
    }
  }
  // Los de las notas están completos, así que mandan sobre los de la lista de cada compás.
  for (const { nota, pulsosPorMinuto } of temposDeNotas) {
    const compas = nota.voice.bar.masterBar;
    anotar({ compas: compas.index + 1, posicion: nota.playbackStart / compas.calculateDuration(), pulsosPorMinuto });
  }
  return [...cambios.values()].sort((a, b) => a.compas - b.compas || a.posicion - b.posicion);
}

interface Carga {
  partitura: model.Score;
  temposDeNotas: { nota: model.Beat; pulsosPorMinuto: number }[];
}

/**
 * En .gp3, .gp4 y .gp5 el tempo cambia en una nota. Al leerlos, alphaTab 1.10 pierde los que repiten un valor
 * dentro del mismo compás y pone el de la cabecera por encima del de la primera nota. Las notas aún tienen los
 * datos completos justo antes de `Score.finish`, que los borra, así que se copian en ese momento.
 */
function cargarCopiandoTempos(bytes: Uint8Array): Carga {
  const temposDeNotas: Carga['temposDeNotas'] = [];
  const finishOriginal = model.Score.prototype.finish;
  model.Score.prototype.finish = function (...argumentos) {
    for (const nota of this.tracks.flatMap(beatsDe)) {
      for (const cambio of nota.automations) {
        if (cambio.type === model.AutomationType.Tempo) temposDeNotas.push({ nota, pulsosPorMinuto: cambio.value });
      }
    }
    return finishOriginal.apply(this, argumentos);
  };
  try {
    return { partitura: importer.ScoreLoader.loadScoreFromBytes(bytes), temposDeNotas };
  } finally {
    model.Score.prototype.finish = finishOriginal;
  }
}

function cargarConAlphaTab(bytes: Uint8Array): Carga {
  // alphaTab también lee formatos que no son de Guitar Pro y archivos cortados.
  if (!esGuitarPro(bytes)) throw new ArchivoIlegible('El archivo no es de Guitar Pro o está cortado');

  let carga: Carga;
  try {
    carga = cargarCopiandoTempos(bytes);
  } catch (error) {
    throw new ArchivoIlegible('alphaTab no ha podido leer el archivo', { cause: error });
  }
  if (carga.partitura.tracks.length === 0 || carga.partitura.masterBars.length === 0) {
    throw new ArchivoIlegible('La partitura no tiene pistas o no tiene compases');
  }
  return carga;
}
