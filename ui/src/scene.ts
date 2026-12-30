import type { ShownMark } from './marks';
import type { NoteEvent } from './timeline';

/** Las notas que duran más de 0,3 segundos llevan estela. El margen absorbe los errores de redondeo. */
const MAX_DURATION_WITHOUT_TAIL = 0.3 + 1e-6;

/** Absorbe los errores de redondeo al comparar instantes. */
const TIME_MARGIN = 1e-6;

export interface VisibleNote {
  /** Segundos hasta la línea: 0 es la línea, y es negativo mientras suena. */
  timeLeft: number;
  /** Segundos de estela que quedan por pasar, o 0 si la nota no lleva. */
  tail: number;
  /** La 1 es la más grave. */
  string: number;
  /** Puesto de la cuerda contando desde abajo, desde 0. */
  level: number;
  color: string;
  fret: number;
  /** El número del traste, o una X si es una nota muerta. */
  text: string;
  open: boolean;
  /** El mismo número en todas las notas de un acorde, o null si es una nota suelta. */
  group: number | null;
  /** Es lo próximo que hay que tocar, sola o con el resto de su acorde. */
  next: boolean;
}

/** La marca de una nota o de un acorde, que se dibuja sobre la línea. */
export interface VisibleMark {
  hit: boolean;
  /** Puesto de la cuerda contando desde abajo. En un acorde, la de más arriba. */
  level: number;
  /** El traste, o el centro de los que se pisan en un acorde. null si todas las cuerdas van al aire. */
  fret: number | null;
  chord: boolean;
}

export function visibleMarks(marks: ShownMark[], stringCount: number, lowOnTop: boolean): VisibleMark[] {
  return marks.map(({ hit, notes }) => {
    const frets = notes.map(({ fret }) => fret).filter((fret) => fret > 0);
    return {
      hit,
      level: Math.max(...notes.map(({ string }) => stringLevel(string, stringCount, lowOnTop))),
      fret: frets.length === 0 ? null : (Math.min(...frets) + Math.max(...frets)) / 2,
      chord: notes.length > 1,
    };
  });
}

/**
 * Las marcas que se ven. Van de la nota más antigua a la más reciente, y la que queda pisada por una
 * posterior no se dibuja: un ✓ encima de un ✗ no se entiende.
 */
export function uncovered<T extends { x: number; y: number }>(marks: T[], size: number): T[] {
  return marks.filter(
    (mark, index) =>
      !marks.slice(index + 1).some((later) => Math.abs(later.x - mark.x) < size && Math.abs(later.y - mark.y) < size),
  );
}

export interface HighwayScene {
  /** Notas que suenan en ese segundo de la canción o que llegan en los `visibleSeconds` siguientes. */
  at(seconds: number, lowOnTop: boolean, visibleSeconds: number): VisibleNote[];
}

/** Los eventos van ordenados por su inicio. */
export function createScene(events: NoteEvent[], stringCount: number): HighwayScene {
  let latestEnd = -Infinity;
  const notes = events.map(({ start, duration, string, fret, dead }) => {
    const end = start + duration;
    latestEnd = Math.max(latestEnd, end);
    return {
      start,
      end,
      hasTail: duration > MAX_DURATION_WITHOUT_TAIL,
      /** El fin más tardío hasta esta nota. Nunca baja, así que permite buscar aunque haya notas largas. */
      latestEnd,
      string,
      color: stringColor(string, stringCount),
      fret,
      text: dead ? 'X' : String(fret),
      open: fret === 0,
      group: null as number | null,
    };
  });
  notes.forEach((note, index) => {
    const previousNote = notes[index - 1];
    if (previousNote?.start !== note.start) return;
    previousNote.group ??= index - 1;
    note.group = previousNote.group;
  });

  return {
    at(seconds, lowOnTop, visibleSeconds) {
      const visibleNotes: VisibleNote[] = [];
      let nextStart: number | null = null;
      for (let i = firstIndexWhere(notes, (note) => note.latestEnd >= seconds); i < notes.length; i++) {
        const { start, end, hasTail, string, color, fret, text, open, group } = notes[i]!;
        if (start > seconds + visibleSeconds) break;
        // La que acaba justo cuando empieza otra ya no se ve: solo cuenta lo que toca ahora.
        if (start < seconds && end <= seconds + TIME_MARGIN) continue;
        if (start >= seconds - TIME_MARGIN) nextStart ??= start;
        visibleNotes.push({
          timeLeft: start - seconds,
          tail: hasTail ? end - Math.max(start, seconds) : 0,
          string,
          level: stringLevel(string, stringCount, lowOnTop),
          color,
          fret,
          text,
          open,
          group,
          next: start === nextStart,
        });
      }
      return visibleNotes;
    },
  };
}

/** Los segundos que faltan para cada límite de compás a la vista. */
export function visibleBoundaries(boundaries: number[], seconds: number, visibleSeconds: number): number[] {
  return boundaries.map((limit) => limit - seconds).filter((timeLeft) => timeLeft >= 0 && timeLeft <= visibleSeconds);
}

/** Con cuánta antelación se enciende una cuerda, o un carril de la batería, antes de tocarlos. */
export const LEAD_TIME = 1.5;

/** Las cuerdas que suenan o que se tocan enseguida. */
export function stringsInUse(notes: VisibleNote[]): Set<number> {
  return new Set(notes.filter(({ timeLeft }) => timeLeft <= LEAD_TIME).map(({ string }) => string));
}

/** Los trastes de una guitarra. */
export const FRETS = 24;

/** Uno por dedo. */
const HAND_FRETS = 4;

export interface HandZone {
  from: number;
  to: number;
}

/** Los trastes que se alcanzan sin mover la mano para tocar lo más próximo, o null si no hay nada que pisar. */
export function handZone(notes: VisibleNote[]): HandZone | null {
  const nextIn = notes.find(({ timeLeft, open }) => timeLeft > 0 && !open)?.timeLeft ?? Infinity;
  // Una nota que se mantiene mientras se tocan otras, como un bajo bajo una melodía, no dice dónde está la mano.
  // Una corta ya tocada tampoco: la mano va hacia lo próximo.
  const allNotes = notes.filter(
    ({ open, timeLeft, tail }) => !open && (timeLeft >= 0 || tail > 0) && (timeLeft > 0 || tail <= nextIn + TIME_MARGIN),
  );
  // La mano está en lo último que se ha tocado. Si no suena nada, en lo próximo.
  const lastAttack = allNotes.filter(({ timeLeft }) => timeLeft <= 0).at(-1)?.timeLeft;
  const fretted = lastAttack === undefined ? allNotes : allNotes.filter(({ timeLeft }) => timeLeft >= lastAttack);
  const first = fretted[0];
  if (!first) return null;

  let from = first.fret;
  let to = first.fret;
  for (const { fret, group } of fretted) {
    const bottom = Math.min(from, fret);
    const top = Math.max(to, fret);
    const isInFirstChord = group !== null && group === first.group;
    if (top - bottom >= HAND_FRETS && !isInFirstChord) break;
    from = bottom;
    to = top;
  }
  to = Math.min(Math.max(to, from + HAND_FRETS - 1), Math.max(to, FRETS));
  return { from: Math.min(from, to - HAND_FRETS + 1), to };
}

/** De Mi grave a Mi agudo en una guitarra de 6. El último es el de la cuerda grave añadida. */
const COLORS = ['#ff4d4d', '#ffd92e', '#3d8bff', '#ff9230', '#46d957', '#b566ff', '#5cf2f2'];

/** Las cuerdas que comparten el bajo y la guitarra tienen el mismo color en los dos. */
export function stringColor(string: number, stringCount: number): string {
  // El bajo de 5 y la guitarra de 7 añaden un Si por debajo del Mi grave.
  const hasExtraLowString = stringCount === 5 || stringCount === 7;
  const fromLowE = hasExtraLowString ? string - 2 : string - 1;
  return COLORS[(fromLowE + COLORS.length) % COLORS.length]!;
}

/** Puesto de la cuerda contando desde abajo, desde 0. */
export function stringLevel(string: number, stringCount: number, lowOnTop: boolean): number {
  return lowOnTop ? stringCount - string : string - 1;
}

/** Índice del primer elemento que cumple la condición, o la longitud si no hay. Detrás de él, todos la cumplen. */
export function firstIndexWhere<T>(elements: T[], matches: (element: T) => boolean): number {
  let from = 0;
  let to = elements.length;
  while (from < to) {
    const mid = (from + to) >> 1;
    if (matches(elements[mid]!)) to = mid;
    else from = mid + 1;
  }
  return from;
}
