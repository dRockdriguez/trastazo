import type { Note, Score } from './score-reader';

/** Una nota cada vez que suena. En una repetición, la misma nota da varios eventos. */
export interface NoteEvent {
  /** Segundo de la canción en el que se toca. */
  start: number;
  /** En segundos. */
  duration: number;
  /** La 1 es la más grave. */
  string: number;
  fret: number;
  dead: boolean;
}

/** Compás que se cuenta antes de empezar a tocar. */
export interface CountIn {
  beats: number;
  /** Con la canción al 100 % de velocidad. */
  secondsPerBeat: number;
}

/** Segundos que se perdonan por redondeo, para que justo en un cambio de tempo valga el nuevo. */
const ROUNDING_MARGIN = 1e-6;

export interface Timeline {
  /** Duración de la canción en segundos, con sus repeticiones. */
  duration: number;
  /** Notas de una pista en el orden en que se tocan. `track` es su índice en la partitura. */
  events(track: number): NoteEvent[];
  /** Segundos en los que empieza cada compás, en el orden en que se tocan, y al final el fin del último. */
  barBoundaries: number[];
  /** Número del compás escrito que suena en ese segundo. */
  barAt(seconds: number): number;
  /** Cuenta atrás para empezar en ese segundo, con su compás escrito y su tempo. */
  countInAt(seconds: number): CountIn;
}

export function createTimeline(score: Score): Timeline {
  /** Negra en la que empieza cada compás en el orden escrito. */
  const barQuarters: number[] = [];
  let quarters = 0;
  for (const duration of score.durations) {
    barQuarters.push(quarters);
    quarters += duration;
  }

  const { toWrittenSeconds, secondsPerQuarterAt } = createWrittenClock(score, barQuarters);

  /** Compases en el orden en que se tocan, con el segundo de la canción en el que empiezan. */
  const passes: { bar: number; start: number }[] = [];
  // Si la canción empieza con una nota de adorno, el primer compás espera a que suene.
  let duration = 0 - toWrittenSeconds(Math.min(0, ...leadingGraceNotes(score)));
  for (const bar of score.playOrder) {
    passes.push({ bar, start: duration });
    const barOrigin = barQuarters[bar - 1]!;
    duration += toWrittenSeconds(barOrigin + score.durations[bar - 1]!) - toWrittenSeconds(barOrigin);
  }

  const passAt = (seconds: number) => lastUpTo(passes, seconds, ({ start }) => start);

  return {
    duration,
    barBoundaries: [...passes.map(({ start }) => start), duration],
    events(track) {
      const notesByBar = score.durations.map((): Note[] => []);
      for (const note of score.tracks[track]!.notes) notesByBar[note.bar - 1]!.push(note);

      const events = passes.flatMap(({ bar, start }, index) => {
        const barOrigin = barQuarters[bar - 1]!;
        const previousItem = passes[index - 1]?.bar;
        const previousBarEnd = previousItem ? barQuarters[previousItem - 1]! + score.durations[previousItem - 1]! : 0;
        /** Segundos desde el principio del compás. Antes de él, al tempo del compás que acaba de sonar. */
        const fromBarStart = (position: number) => {
          const reference = position < 0 ? previousBarEnd : barOrigin;
          return toWrittenSeconds(reference + position) - toWrittenSeconds(reference);
        };
        return notesByBar[bar - 1]!.map((note) => {
          const attack = fromBarStart(note.position);
          return {
            start: start + attack,
            duration: fromBarStart(note.position + note.duration) - attack,
            string: note.string,
            fret: note.fret,
            dead: note.dead,
          };
        });
      });
      // Los adornos y los compases con más notas de las que caben invaden el compás de al lado.
      return events.sort((a, b) => a.start - b.start);
    },
    barAt: (seconds) => passAt(seconds).bar,
    countInAt(seconds) {
      const secondsWithMargin = seconds + ROUNDING_MARGIN;
      const { bar, start } = passAt(secondsWithMargin);
      const writtenSeconds = toWrittenSeconds(barQuarters[bar - 1]!) + secondsWithMargin - start;
      const { numerator, denominator } = score.timeSignatures[bar - 1]!;
      return { beats: numerator, secondsPerBeat: (4 / denominator) * secondsPerQuarterAt(writtenSeconds) };
    },
  };
}

/** Posiciones negativas del primer compás que suena, en todas las pistas para que sigan a la vez. */
function leadingGraceNotes({ tracks, playOrder }: Score): number[] {
  return tracks
    .flatMap(({ notes }) => notes)
    .filter(({ bar, position }) => bar === playOrder[0] && position < 0)
    .map(({ position }) => position);
}

/** Relaciona negras y segundos como si la partitura se tocara en el orden escrito, sin repeticiones ni saltos. */
function createWrittenClock(
  { tempos, durations }: Score,
  barQuarters: number[],
): {
  toWrittenSeconds: (quarter: number) => number;
  /** Lo que dura una negra al tempo de ese segundo escrito. */
  secondsPerQuarterAt: (writtenSeconds: number) => number;
} {
  /** Trozos con el mismo tempo: dónde empiezan, en negras y en segundos. */
  const spans: { quarter: number; seconds: number; secondsPerQuarter: number }[] = [];
  for (const { bar, position, beatsPerMinute } of tempos) {
    const quarter = barQuarters[bar - 1]! + position * durations[bar - 1]!;
    const previousItem = spans.at(-1);
    const seconds = previousItem ? previousItem.seconds + (quarter - previousItem.quarter) * previousItem.secondsPerQuarter : 0;
    spans.push({ quarter, seconds, secondsPerQuarter: 60 / beatsPerMinute });
  }

  return {
    toWrittenSeconds(quarter) {
      const span = lastUpTo(spans, quarter, ({ quarter }) => quarter);
      return span.seconds + (quarter - span.quarter) * span.secondsPerQuarter;
    },
    secondsPerQuarterAt: (writtenSeconds) =>
      lastUpTo(spans, writtenSeconds, ({ seconds }) => seconds).secondsPerQuarter,
  };
}

/** Último elemento cuyo valor no pasa del límite, o el primero si todos pasan. Van ordenados por ese valor. */
function lastUpTo<T>(elements: T[], limit: number, value: (element: T) => number): T {
  let from = 0;
  let to = elements.length;
  while (to - from > 1) {
    const mid = (from + to) >> 1;
    if (value(elements[mid]!) <= limit) from = mid;
    else to = mid;
  }
  return elements[from]!;
}
