import type { NoteMarks } from './sound-bridge';
import type { NoteEvent } from './timeline';

/** Lo que dura como poco una marca a la vista, en segundos de la canción. A menos velocidad dura más. */
const MIN_SECONDS = 0.5;
/** Un resultado de una nota que está más por delante que esto es de la vuelta anterior. */
const MAX_EARLY_SECONDS = 0.05;
/** Retroceder menos que esto es una corrección del reloj, no un salto. */
const CLOCK_JITTER_SECONDS = 0.02;
/** Al saltar en marcha, el primer fotograma ya ha pasado el destino: se borra también lo de justo antes. */
const LANDING_SECONDS = 0.1;

/** Las notas de un instante que se comprueban juntas y llevan una sola marca. */
export interface CheckedGroup {
  /** Segundo de la canción en el que se tocan. */
  start: number;
  notes: NoteEvent[];
}

/** Sin las muertas ni las que no se vuelven a picar. Los eventos van ordenados por su inicio. */
export function checkedGroups(events: NoteEvent[]): CheckedGroup[] {
  const groups: CheckedGroup[] = [];
  for (const note of events) {
    if (note.dead || note.unpicked) continue;
    const previous = groups.at(-1);
    if (previous?.start === note.start) previous.notes.push(note);
    else groups.push({ start: note.start, notes: [note] });
  }
  return groups;
}

/** Una marca a la vista: la de su grupo de notas. */
export interface ShownMark extends CheckedGroup {
  hit: boolean;
}

export interface Marks {
  /** Empieza sin marcas con las notas que se han mandado a comprobar. */
  check(target: number, groups: CheckedGroup[]): void;
  receive(results: NoteMarks): void;
  /** Con la guitarra apagada se borran las marcas y no entra ninguna. */
  setListening(on: boolean): void;
  /** Olvida también las notas, para no marcar nada hasta que se manden otras. */
  clear(): void;
  /** Las marcas a la vista en ese segundo de la canción. Hay que pedirlas en cada fotograma. */
  at(seconds: number): ShownMark[];
}

export function createMarks(): Marks {
  let target: number | null = null;
  let groups: CheckedGroup[] = [];
  /** Por el índice de su grupo, con el segundo en el que se dejan de ver. */
  const marks = new Map<number, ShownMark & { until: number }>();
  let latest = 0;
  let listening = true;

  return {
    check(newTarget, newGroups) {
      target = newTarget;
      groups = newGroups;
      marks.clear();
    },
    receive(results) {
      if (!listening || results.target !== target) return;
      for (const [index, hit] of results.marks) {
        const group = groups[index];
        if (!group || group.start > latest + MAX_EARLY_SECONDS) continue;
        const duration = Math.max(...group.notes.map((note) => note.duration));
        const until = Math.max(group.start + duration, Math.max(group.start, latest) + MIN_SECONDS);
        marks.set(index, { ...group, hit, until });
      }
    },
    setListening(on) {
      listening = on;
      if (!on) marks.clear();
    },
    clear() {
      target = null;
      groups = [];
      marks.clear();
      latest = 0;
    },
    at(seconds) {
      const wentBack = seconds < latest - CLOCK_JITTER_SECONDS;
      for (const [index, { start, until }] of marks) {
        if (seconds >= until || (wentBack && start >= seconds - LANDING_SECONDS)) marks.delete(index);
      }
      latest = seconds;
      return [...marks.values()].sort((a, b) => a.start - b.start);
    },
  };
}
