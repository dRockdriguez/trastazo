import type { NoteMarks } from './sound-bridge';
import type { NoteEvent } from './timeline';

/** Lo que dura un destello, en segundos de la página. */
export const FLASH_SECONDS = 0.4;

/** Las notas de un instante que se comprueban juntas y cuentan como una sola. */
export interface CheckedGroup {
  /** Segundo de la canción en el que se tocan. */
  start: number;
  notes: NoteEvent[];
}

/** Sin las muertas, las que llevan bending ni las que no se vuelven a picar. Los eventos van ordenados por su inicio. */
export function checkedGroups(events: NoteEvent[]): CheckedGroup[] {
  const groups: CheckedGroup[] = [];
  for (const note of events) {
    if (note.dead || note.unpicked || note.techniques?.bend) continue;
    const previous = groups.at(-1);
    if (previous?.start === note.start) previous.notes.push(note);
    else groups.push({ start: note.start, notes: [note] });
  }
  return groups;
}

/** El destello de un grupo acertado. */
export interface Flash {
  /** Segundo de la canción de sus notas. */
  start: number;
  /** Segundos de la página que lleva a la vista. */
  age: number;
}

/** Porcentajes de notas correctas e incorrectas. `null` mientras no se ha comprobado ninguna. */
export interface Score {
  correct: number | null;
  incorrect: number | null;
}

/** Van sin decimales y suman 100. El 100 % de correctas solo sale sin ningún fallo. */
function percentages(hits: number, misses: number): Score {
  const total = hits + misses;
  if (total === 0) return { correct: null, incorrect: null };
  const correct = misses === 0 ? 100 : Math.min(99, Math.round((100 * hits) / total));
  return { correct, incorrect: 100 - correct };
}

export interface Marks {
  /** Empieza sin destellos y con la cuenta a cero con las notas que se han mandado a comprobar. */
  check(target: number, groups: CheckedGroup[]): void;
  receive(results: NoteMarks): void;
  /** Con la guitarra apagada se borran los destellos y no entra ningún resultado. La cuenta se conserva. */
  setListening(on: boolean): void;
  /** Olvida también las notas, para no contar nada hasta que se manden otras. */
  clear(): void;
  /**
   * Los destellos a la vista a esa hora de la página. Hay que pedirlos en cada fotograma: cada uno empieza
   * en la primera petición después de su resultado.
   */
  flashes(now: number): Flash[];
  /** La cuenta de lo comprobado, o `null` con la guitarra apagada. */
  score(): Score | null;
}

export function createMarks(): Marks {
  let target: number | null = null;
  let groups: CheckedGroup[] = [];
  /** Por el índice de su grupo, con la hora de la página a la que empezó, o null si aún no se ha visto. */
  const flashes = new Map<number, { start: number; since: number | null }>();
  let listening = true;
  let hits = 0;
  let misses = 0;

  function reset(): void {
    flashes.clear();
    hits = 0;
    misses = 0;
  }

  return {
    check(newTarget, newGroups) {
      target = newTarget;
      groups = newGroups;
      reset();
    },
    receive(results) {
      if (!listening || results.target !== target) return;
      for (const [index, hit] of results.marks) {
        const group = groups[index];
        if (!group) continue;
        if (hit) {
          hits++;
          flashes.set(index, { start: group.start, since: null });
        } else {
          misses++;
        }
      }
    },
    setListening(on) {
      listening = on;
      if (!on) flashes.clear();
    },
    clear() {
      target = null;
      groups = [];
      reset();
    },
    flashes(now) {
      const shown: Flash[] = [];
      for (const [index, flash] of flashes) {
        flash.since ??= now;
        const age = now - flash.since;
        if (age < FLASH_SECONDS) shown.push({ start: flash.start, age });
        else flashes.delete(index);
      }
      return shown;
    },
    score: () => (listening ? percentages(hits, misses) : null),
  };
}
