import type { Score } from './score-reader';

export interface TrackDetails {
  /** Compases escritos, sin sumar las repeticiones. */
  bars: number;
  initialTempo: number;
  /** Nombres de las cuerdas de grave a aguda, o null si la pista no es de guitarra ni de bajo. */
  tuningNames: string[] | null;
}

const NOTES = ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'];

/** El nombre en español de una nota MIDI, sin la octava. */
export const noteName = (key: number) => NOTES[key % 12]!;

export function trackDetails(score: Score, trackIndex: number): TrackDetails {
  const { strings } = score.tracks[trackIndex]!;
  return {
    bars: score.bars,
    initialTempo: score.tempos[0]!.beatsPerMinute,
    tuningNames: strings.length > 0 ? strings.map(noteName) : null,
  };
}
