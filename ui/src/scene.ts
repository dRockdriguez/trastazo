import type { NoteEvent } from './timeline';

/** Con cuánta antelación aparece una nota al fondo de la autopista. */
export const VISIBLE_SECONDS = 3;

/** Las notas que duran más de 0,3 segundos llevan estela. El margen absorbe los errores de redondeo. */
const MAX_DURATION_WITHOUT_TAIL = 0.3 + 1e-6;

export interface VisibleNote {
  /** Segundos hasta la línea: 0 es la línea, y es negativo mientras pasa la estela. */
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
}

export interface HighwayScene {
  /** Notas que se ven en ese segundo de la canción. */
  at(seconds: number, lowOnTop: boolean): VisibleNote[];
}

/** Los eventos van ordenados por su inicio. */
export function createScene(events: NoteEvent[], stringCount: number): HighwayScene {
  let latestEnd = -Infinity;
  const notes = events.map(({ start, duration, string, fret, dead }) => {
    const end = duration > MAX_DURATION_WITHOUT_TAIL ? start + duration : start;
    latestEnd = Math.max(latestEnd, end);
    return {
      start,
      end,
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
    at(seconds, lowOnTop) {
      const visibleNotes: VisibleNote[] = [];
      for (let i = firstIndexWhere(notes, (note) => note.latestEnd >= seconds); i < notes.length; i++) {
        const { start, end, string, color, fret, text, open, group } = notes[i]!;
        if (start > seconds + VISIBLE_SECONDS) break;
        if (end < seconds) continue;
        visibleNotes.push({
          timeLeft: start - seconds,
          tail: end - Math.max(start, seconds),
          string,
          level: stringLevel(string, stringCount, lowOnTop),
          color,
          fret,
          text,
          open,
          group,
        });
      }
      return visibleNotes;
    },
  };
}

/** Los segundos que faltan para cada límite de compás a la vista. */
export function visibleBoundaries(boundaries: number[], seconds: number): number[] {
  return boundaries.map((limit) => limit - seconds).filter((timeLeft) => timeLeft >= 0 && timeLeft <= VISIBLE_SECONDS);
}

/** Con cuánta antelación se enciende una cuerda, o un carril de la batería, antes de tocarlos. */
export const LEAD_TIME = 1.5;

/** Las cuerdas que suenan o que se tocan enseguida. */
export function stringsInUse(notes: VisibleNote[]): Set<number> {
  return new Set(notes.filter(({ timeLeft }) => timeLeft <= LEAD_TIME).map(({ string }) => string));
}

/** Con cuánta antelación se marca en la cuerda el hueco donde caerá una nota. */
const SLOT_LEAD_TIME = 1;
/** Desde aquí la nota ya se ve encima de su hueco. */
const SLOT_OVERLAP_TIME = 0.1;
/** Al saltar a un compás, el redondeo puede dejar la nota un pelo antes de la línea. */
const hasArrived = (timeLeft: number) => timeLeft <= 1e-6;

/** El sitio de la cuerda donde va a caer una nota. */
export interface Slot {
  string: number;
  level: number;
  color: string;
  fret: number;
  text: string;
  /** De 0 a 1: crece según se acerca la nota. */
  intensity: number;
}

/**
 * Los huecos que se ven. Si van a caer varias notas en el mismo sitio, manda la primera.
 * Donde aún suena una nota no hay hueco: ya está ella, con su número.
 */
export function slotsIn(notes: VisibleNote[]): Slot[] {
  const slots = new Map<string, Slot>();
  const placeOf = ({ string, fret }: VisibleNote) => `${string} ${fret}`;
  const taken = new Set(notes.filter(({ timeLeft }) => hasArrived(timeLeft)).map(placeOf));
  for (const note of notes) {
    const { timeLeft, string, level, color, fret, text, open } = note;
    if (open || hasArrived(timeLeft) || timeLeft >= SLOT_LEAD_TIME) continue;
    const place = placeOf(note);
    if (taken.has(place) || slots.has(place)) continue;
    slots.set(place, { string, level, color, fret, text, intensity: 1 - timeLeft / SLOT_LEAD_TIME });
  }
  return [...slots.values()];
}

/** Mientras cae en su hueco, la nota no pinta su número: ya lo lleva el hueco, y se vería doble. */
export function showsOwnText({ timeLeft, open }: VisibleNote): boolean {
  return open || hasArrived(timeLeft) || timeLeft >= SLOT_OVERLAP_TIME;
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
  const allNotes = notes.filter(({ open, timeLeft, tail }) => !open && (timeLeft > 0 || tail <= nextIn + 1e-6));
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
