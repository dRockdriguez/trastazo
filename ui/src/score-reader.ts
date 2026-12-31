import { importer, midi, model, Settings } from '@coderline/alphatab';
import type { DrumPiece, HiHatStroke } from './drums';
import { isGuitarPro } from './format';
import { instrumentName, instrumentKind, type InstrumentKind } from './instruments';
import { beatsOf, readDrums, readNotes, readSounds, readSwingSpans, TICKS_PER_QUARTER, type Span } from './note-reader';

export interface Track {
  name: string;
  /** Nombre del instrumento que ve el usuario. */
  instrument: string;
  kind: InstrumentKind;
  /** Notas MIDI de las cuerdas al aire, de grave a aguda. Vacía si no es guitarra ni bajo. */
  strings: number[];
  /** Ordenadas por compás, posición y cuerda. Vacía si no es guitarra ni bajo. */
  notes: Note[];
  /** Ordenados por compás y posición. Vacía si no es de batería. */
  hits: DrumHit[];
  /** Nombres, sin repetir, de los sonidos que no son de una batería normal. Vacía si no es de batería. */
  missingSounds: string[];
  /** Programa MIDI del instrumento inicial, desde 0. */
  program: number;
  isPercussion: boolean;
  /** Volumen de la pista en el archivo, de 0 a 1. */
  gain: number;
  /** Lo que se oye, también en las pistas que no se dibujan. Sin un orden acordado. */
  sounds: Sound[];
}

export interface Sound {
  /** Número de compás escrito, desde 1. */
  bar: number;
  /** Posición dentro del compás, en negras. */
  position: number;
  /** En negras. */
  duration: number;
  /** Número MIDI del tono o, en las pistas de percusión, del sonido. */
  key: number;
  /** Intensidad MIDI, de 1 a 127. */
  velocity: number;
  /** Programa MIDI con el que suena, desde 0. */
  program: number;
}

export interface Note {
  /** Número de compás escrito, desde 1. */
  bar: number;
  /** Posición dentro del compás, en negras. */
  position: number;
  /** En negras. */
  duration: number;
  /** La 1 es la más grave. */
  string: number;
  fret: number;
  /** Las que Guitar Pro escribe con una X. */
  dead: boolean;
  /** Número MIDI de lo que suena, con la afinación y la cejilla de la pista. */
  key: number;
  /** No se vuelve a picar: hammer-on, pull-off, ligado con la mano izquierda o destino de un slide ligado. */
  unpicked: boolean;
  /** Solo si la nota lleva alguna. Los tiempos van en negras desde su inicio. */
  techniques?: Techniques;
}

/** Cómo se toca una nota. Los tiempos se miden desde su inicio. */
export interface Techniques {
  /** Cuánto está estirada la cuerda, en cuartos de tono. */
  bend?: { at: number; value: number }[];
  /** Los tramos en los que ondula. `wide` es el amplio. */
  vibrato?: { from: number; to: number; wide: boolean }[];
  /**
   * El traste al que desliza, desde cuándo (el inicio de la nota o de la ligada que lleva el slide) y cuándo llega:
   * el inicio de la nota de destino.
   */
  slideTo?: { fret: number; from: number; at: number };
  /** De dónde viene un slide de entrada. */
  slideIn?: 'below' | 'above';
  /** Hacia dónde sale un slide sin nota de destino. */
  slideOut?: 'up' | 'down';
  /** La letra de hammer-on, pull-off o tapping. */
  touch?: 'H' | 'P' | 'T';
  palmMute?: true;
  harmonic?: true;
}

export interface DrumHit {
  /** Número de compás escrito, desde 1. */
  bar: number;
  /** Posición dentro del compás, en negras. */
  position: number;
  piece: DrumPiece;
  /** null si no es el charles. */
  hiHatStroke: HiHatStroke | null;
  /** Solo está si es un adorno: se dibuja, pero no se puntúa. */
  grace?: true;
}

export interface Tempo {
  /** Número de compás, desde 1. */
  bar: number;
  /** Posición dentro del compás: 0 es el principio y 1 el final. */
  position: number;
  beatsPerMinute: number;
}

/** Compás escrito: 6/8 tiene numerador 6 y denominador 8. */
export interface TimeSignature {
  numerator: number;
  denominator: number;
}

export interface Score {
  title: string;
  artist: string;
  /** Número de compases escritos, sin sumar las repeticiones. */
  bars: number;
  /** Duración en negras de cada compás escrito. */
  durations: number[];
  /** La de cada compás escrito. Una anacrusa dura menos de lo que indica. */
  timeSignatures: TimeSignature[];
  /** Números de los compases escritos, desde 1, en el orden en que se tocan. */
  playOrder: number[];
  tracks: Track[];
  /** En orden. El primero es el tempo inicial: alphaTab pone 120 si el archivo no trae ninguno. */
  tempos: Tempo[];
}

/** El canal 10 del estándar MIDI, que alphaTab numera desde 0. */
const PERCUSSION_CHANNEL = 9;

/** El volumen más alto que puede tener una pista en el archivo. */
const MAX_VOLUME = 16;

/** El archivo está dañado o no es de Guitar Pro. */
export class UnreadableFileError extends Error {
  override name = 'UnreadableFileError';
}

export function parseScore(bytes: Uint8Array): Score {
  const load = loadWithAlphaTab(bytes);
  const { score } = load;
  const playedBars = readPlayedBars(score);
  const swingSpans = readSwingSpans(playedBars);
  const tempos = readTempos(load);
  return {
    title: score.title,
    artist: score.artist,
    bars: score.masterBars.length,
    durations: score.masterBars.map((bar) => bar.calculateDuration() / TICKS_PER_QUARTER),
    timeSignatures: score.masterBars.map((bar) => ({
      numerator: bar.timeSignatureNumerator,
      denominator: bar.timeSignatureDenominator,
    })),
    playOrder: playedBars.map(({ masterBar }) => masterBar.index + 1),
    tracks: score.tracks.map((track) => readTrack(track, swingSpans, tempos)),
    tempos,
  };
}

/** En el orden en que suenan: alphaTab resuelve repeticiones, casillas y saltos al generar el MIDI. */
function readPlayedBars(score: model.Score): midi.MasterBarTickLookup[] {
  const output = new midi.AlphaSynthMidiFileHandler(new midi.MidiFile());
  const generator = new midi.MidiFileGenerator(score, new Settings(), output);
  try {
    generator.generate();
  } catch (error) {
    throw new UnreadableFileError('alphaTab no ha podido calcular el orden de los compases', { cause: error });
  }
  return generator.tickLookup.masterBars;
}

function readTrack(track: model.Track, swingSpans: Map<model.Beat, Span>, tempos: Tempo[]): Track {
  const program = track.playbackInfo.program;
  // alphaTab solo marca como percusión las baterías; las congas, por ejemplo, se reconocen por el canal.
  const isPercussion =
    track.playbackInfo.primaryChannel === PERCUSSION_CHANNEL ||
    track.staves.some((staff) => staff.isPercussion);
  const kind = instrumentKind(program, isPercussion);
  // alphaTab también da cuerdas a las pistas que no las tienen, como voz o batería.
  const isGuitarOrBass = kind === 'guitar' || kind === 'bass';
  return {
    name: track.name,
    instrument: instrumentName(program, isPercussion),
    kind,
    strings: isGuitarOrBass ? readStrings(track) : [],
    notes: isGuitarOrBass ? readNotes(track, swingSpans) : [],
    ...(kind === 'drums' ? readDrums(track, swingSpans) : { hits: [], missingSounds: [] }),
    program,
    isPercussion,
    gain: track.playbackInfo.volume / MAX_VOLUME,
    sounds: readSounds(track, isPercussion, swingSpans, tempos),
  };
}

function readStrings(track: model.Track): number[] {
  // alphaTab las ordena de aguda a grave.
  return [...track.staves[0]!.tuning].reverse();
}

function readTempos({ score, noteTempos }: Load): Tempo[] {
  // Compás y posición (redondeada, para que dos cálculos del mismo punto coincidan) de cada cambio.
  const changes = new Map<string, Tempo>();
  const record = (tempo: Tempo) => changes.set(`${tempo.bar}:${tempo.position.toFixed(6)}`, tempo);

  for (const bar of score.masterBars) {
    for (const change of bar.tempoAutomations) {
      record({ bar: bar.index + 1, position: change.ratioPosition, beatsPerMinute: change.value });
    }
  }
  // Los de las notas están completos, así que mandan sobre los de la lista de cada compás.
  for (const { note, beatsPerMinute } of noteTempos) {
    const bar = note.voice.bar.masterBar;
    record({ bar: bar.index + 1, position: note.playbackStart / bar.calculateDuration(), beatsPerMinute });
  }
  return [...changes.values()].sort((a, b) => a.bar - b.bar || a.position - b.position);
}

interface Load {
  score: model.Score;
  noteTempos: { note: model.Beat; beatsPerMinute: number }[];
}

/**
 * En .gp3, .gp4 y .gp5 el tempo cambia en una nota. Al leerlos, alphaTab 1.10 pierde los que repiten un valor
 * dentro del mismo compás y pone el de la cabecera por encima del de la primera nota. Las notas aún tienen los
 * datos completos justo antes de `Score.finish`, que los borra, así que se copian en ese momento.
 */
function loadCopyingTempos(bytes: Uint8Array): Load {
  const noteTempos: Load['noteTempos'] = [];
  const finishOriginal = model.Score.prototype.finish;
  model.Score.prototype.finish = function (...args) {
    for (const note of this.tracks.flatMap(beatsOf)) {
      for (const change of note.automations) {
        if (change.type === model.AutomationType.Tempo) noteTempos.push({ note, beatsPerMinute: change.value });
      }
    }
    return finishOriginal.apply(this, args);
  };
  try {
    return { score: importer.ScoreLoader.loadScoreFromBytes(bytes), noteTempos };
  } finally {
    model.Score.prototype.finish = finishOriginal;
  }
}

function loadWithAlphaTab(bytes: Uint8Array): Load {
  // alphaTab también lee formatos que no son de Guitar Pro y archivos cortados.
  if (!isGuitarPro(bytes)) throw new UnreadableFileError('El archivo no es de Guitar Pro o está cortado');

  let load: Load;
  try {
    load = loadCopyingTempos(bytes);
  } catch (error) {
    throw new UnreadableFileError('alphaTab no ha podido leer el archivo', { cause: error });
  }
  if (load.score.tracks.length === 0 || load.score.masterBars.length === 0) {
    throw new UnreadableFileError('La partitura no tiene pistas o no tiene compases');
  }
  return load;
}
