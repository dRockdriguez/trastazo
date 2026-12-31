import type { Track } from './score-reader';
import { noteName } from './track-details';

export type Instrument = 'guitar' | 'bass';

/** Notas MIDI de las cuerdas al aire, de grave a aguda. */
const STANDARD: Record<Instrument, number[]> = {
  guitar: [40, 45, 50, 55, 59, 64],
  bass: [28, 33, 38, 43],
};

/** La afinación de la pista, o null si no es de guitarra ni de bajo y hay que dejar elegir. */
export function trackTuning(track: Track | null): number[] | null {
  return track && track.strings.length > 0 ? track.strings : null;
}

/** Las cuerdas que pide el afinador: las de la pista o, sin ellas, las estándar de `instrument`. */
export function stringsFor(track: Track | null, instrument: Instrument): number[] {
  return trackTuning(track) ?? STANDARD[instrument];
}

export interface TunerString {
  /** Posición en la afinación, de grave a aguda, desde 0. */
  index: number;
  /** El número de cuerda: la 1 es la más aguda. */
  number: number;
  name: string;
}

/** En el orden en que se muestran: de la 1.ª, la más aguda, a la más grave. */
export function tunerStrings(strings: number[]): TunerString[] {
  return strings
    .map((key, index) => ({ index, number: strings.length - index, name: noteName(key) }))
    .reverse();
}

/** La = 440 Hz. */
export const frequencyOf = (key: number) => 440 * 2 ** ((key - 69) / 12);

export interface Reading {
  /** La cuerda con la que se compara, en `strings`. */
  index: number;
  /** Lo que se separa de su nota, en centésimas de semitono enteras: con menos de 0, está baja. */
  cents: number;
}

/** Compara con la cuerda fijada o, sin ninguna, con la más cercana. */
export function readPitch(hz: number, strings: number[], pinned: number | null): Reading {
  const centsFrom = (index: number) => 1200 * Math.log2(hz / frequencyOf(strings[index]!));
  const index =
    pinned ?? strings.reduce((best, _key, each) => (Math.abs(centsFrom(each)) < Math.abs(centsFrom(best)) ? each : best), 0);
  return { index, cents: Math.round(centsFrom(index)) };
}

export type Verdict = 'Afinada' | 'Tensa' | 'Afloja';

const TUNED_CENTS = 3;

export function verdictOf(cents: number): Verdict {
  if (Math.abs(cents) <= TUNED_CENTS) return 'Afinada';
  return cents < 0 ? 'Tensa' : 'Afloja';
}

const SMOOTHED = 3;

/** La mediana de las últimas medidas, para que la aguja no baile. Con `null` empieza de nuevo. */
export function createSmoothing(): (hz: number | null) => number | null {
  let last: number[] = [];
  return (hz) => {
    if (hz === null) {
      last = [];
      return null;
    }
    last = [...last.slice(1 - SMOOTHED), hz];
    const sorted = [...last].sort((a, b) => a - b);
    // Con dos, el punto medio.
    return (sorted[(sorted.length - 1) >> 1]! + sorted[sorted.length >> 1]!) / 2;
  };
}
