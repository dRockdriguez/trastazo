import type { DrumPiece, HiHatStroke } from './drums';
import type { Score, Techniques } from './score-reader';
import type { SongClick } from './sound-bridge';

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
  /** Número MIDI de lo que suena. */
  key: number;
  /** No se vuelve a picar. */
  unpicked: boolean;
  /** Solo si la nota lleva alguna. Los tiempos van en segundos desde `start`. */
  techniques?: Techniques;
}

/** Un golpe de batería cada vez que suena. */
export interface DrumEvent {
  /** Segundo de la canción en el que se toca. */
  start: number;
  piece: DrumPiece;
  /** null si no es el charles. */
  hiHatStroke: HiHatStroke | null;
  /** Solo está si es un adorno. */
  grace?: true;
}

/** Un sonido de una pista cada vez que suena. */
export interface SoundEvent {
  /** Segundo de la canción en el que empieza. */
  start: number;
  /** En segundos. */
  duration: number;
  /** Número MIDI del tono o, en las pistas de percusión, del sonido. */
  key: number;
  /** Intensidad MIDI, de 1 a 127. */
  velocity: number;
  /** Programa MIDI con el que suena, desde 0. */
  program: number;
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
  /** Golpes de una pista de batería en el orden en que se tocan. `track` es su índice en la partitura. */
  drumEvents(track: number): DrumEvent[];
  /** Lo que se oye de una pista, en orden y sin dos sonidos del mismo tono a la vez. `track` es su índice. */
  soundEvents(track: number): SoundEvent[];
  /** Un clic por pulso, en orden. Es fuerte el primero de cada compás, salvo en una anacrusa. */
  clicks(): SongClick[];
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
  // Si la canción empieza con una nota o un golpe de adorno, el primer compás espera a que suene.
  let duration = 0 - toWrittenSeconds(Math.min(0, ...leadingGraceNotes(score)));
  for (const bar of score.playOrder) {
    passes.push({ bar, start: duration });
    const barOrigin = barQuarters[bar - 1]!;
    duration += toWrittenSeconds(barOrigin + score.durations[bar - 1]!) - toWrittenSeconds(barOrigin);
  }

  const passAt = (seconds: number) => lastUpTo(passes, seconds, ({ start }) => start);

  /**
   * Un evento por cada vez que suena cada nota o golpe. `secondsAt` da el segundo de la canción de una posición
   * del compás, en negras.
   */
  function inPlayOrder<Written extends { bar: number }, Event extends { start: number }>(
    written: Written[],
    toEvent: (item: Written, secondsAt: (position: number) => number) => Event,
  ): Event[] {
    const writtenByBar = score.durations.map((): Written[] => []);
    for (const item of written) writtenByBar[item.bar - 1]!.push(item);

    const events = passes.flatMap(({ bar, start }, index) => {
      const barOrigin = barQuarters[bar - 1]!;
      const previousBar = passes[index - 1]?.bar;
      const previousBarEnd = previousBar ? barQuarters[previousBar - 1]! + score.durations[previousBar - 1]! : 0;
      /** Antes del principio del compás, al tempo del que acaba de sonar. */
      const secondsAt = (position: number) => {
        const reference = position < 0 ? previousBarEnd : barOrigin;
        return start + toWrittenSeconds(reference + position) - toWrittenSeconds(reference);
      };
      return writtenByBar[bar - 1]!.map((item) => toEvent(item, secondsAt));
    });
    // Los adornos y los compases con más notas de las que caben invaden el compás de al lado.
    return events.sort((a, b) => a.start - b.start);
  }

  return {
    duration,
    barBoundaries: [...passes.map(({ start }) => start), duration],
    events: (track) =>
      inPlayOrder(score.tracks[track]!.notes, ({ position, duration, string, fret, dead, key, unpicked, techniques }, secondsAt) => {
        const start = secondsAt(position);
        const event: NoteEvent = { start, duration: secondsAt(position + duration) - start, string, fret, dead, key, unpicked };
        if (techniques) event.techniques = inSeconds(techniques, (quarters) => secondsAt(position + quarters) - start);
        return event;
      }),
    drumEvents: (track) =>
      inPlayOrder(score.tracks[track]!.hits, ({ position, piece, hiHatStroke, grace }, secondsAt) => ({
        start: secondsAt(position),
        piece,
        hiHatStroke,
        ...(grace && { grace }),
      })),
    soundEvents: (track) =>
      withoutOverlaps(
        inPlayOrder(score.tracks[track]!.sounds, ({ position, duration, key, velocity, program }, secondsAt) => {
          const start = secondsAt(position);
          return { start, duration: secondsAt(position + duration) - start, key, velocity, program };
        }),
      ),
    clicks: () =>
      inPlayOrder(writtenBeats(score), ({ position, strong }, secondsAt) => ({
        start: secondsAt(position),
        strong,
      })).map(({ start, strong }) => [start, strong]),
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

/** Las mismas técnicas con sus tiempos, que vienen en negras desde el inicio de la nota, pasados a segundos. */
function inSeconds(techniques: Techniques, secondsAfter: (quarters: number) => number): Techniques {
  const { bend, vibrato, slideTo } = techniques;
  return {
    ...techniques,
    ...(bend && { bend: bend.map(({ at, value }) => ({ at: secondsAfter(at), value })) }),
    ...(vibrato && {
      vibrato: vibrato.map(({ from, to, wide }) => ({ from: secondsAfter(from), to: secondsAfter(to), wide })),
    }),
    ...(slideTo && {
      slideTo: { fret: slideTo.fret, from: secondsAfter(slideTo.from), at: secondsAfter(slideTo.at) },
    }),
  };
}

/** Pulsos de cada compás escrito, con la posición en negras. Una anacrusa solo tiene los últimos de su compás. */
function writtenBeats({ durations, timeSignatures }: Score): { bar: number; position: number; strong: boolean }[] {
  return timeSignatures.flatMap(({ numerator, denominator }, index) =>
    Array.from({ length: numerator }, (_, beat) => ({
      bar: index + 1,
      position: durations[index]! - (numerator - beat) * (4 / denominator),
      strong: beat === 0,
    })).filter(({ position }) => position >= 0),
  );
}

/**
 * Cada sonido termina donde empieza el siguiente del mismo tono. De los que empiezan a la vez queda uno, con la
 * mayor duración y la mayor intensidad. Los eventos llegan en orden.
 */
function withoutOverlaps(events: SoundEvent[]): SoundEvent[] {
  const lastByKey = new Map<number, SoundEvent>();
  return events.filter((event) => {
    const previous = lastByKey.get(event.key);
    if (previous && event.start - previous.start < ROUNDING_MARGIN) {
      previous.duration = Math.max(previous.duration, event.duration);
      previous.velocity = Math.max(previous.velocity, event.velocity);
      return false;
    }
    if (previous) previous.duration = Math.min(previous.duration, event.start - previous.start);
    lastByKey.set(event.key, event);
    return true;
  });
}

/** Posiciones negativas del primer compás que suena, en todas las pistas para que sigan a la vez. */
function leadingGraceNotes({ tracks, playOrder }: Score): number[] {
  return tracks
    .flatMap(({ notes, hits, sounds }) => [...notes, ...hits, ...sounds])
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
    const previousSpan = spans.at(-1);
    const seconds = previousSpan ? previousSpan.seconds + (quarter - previousSpan.quarter) * previousSpan.secondsPerQuarter : 0;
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
