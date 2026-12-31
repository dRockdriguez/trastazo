import type { CheckedDrumPiece, NoteMarks } from './sound-bridge';
import type { DrumEvent, NoteEvent } from './timeline';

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

/** Un golpe de batería que se comprueba. */
export interface CheckedHit {
  /** Segundo de la canción en el que se toca. */
  start: number;
  piece: CheckedDrumPiece;
}

/** Sin los adornos. Con el charles, lo que se distingue es si se pisa. */
export function checkedHits(events: DrumEvent[]): CheckedHit[] {
  return events
    .filter(({ grace }) => !grace)
    .map(({ start, piece, hiHatStroke }) => ({ start, piece: hiHatStroke === 'pedal' ? 'hiHatPedal' : piece }));
}

/** Lo que hay que saber de lo que se comprueba, sea un grupo de notas o un golpe. */
interface Checked {
  /** Segundo de la canción en el que se toca. */
  start: number;
}

/** El destello de un grupo de notas o de un golpe acertado. */
export interface Flash<Item extends Checked = CheckedGroup> {
  item: Item;
  /** Segundo de la canción en el que se toca. */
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

export interface Marks<Item extends Checked = CheckedGroup> {
  /** Empieza sin destellos y con la cuenta a cero con las notas que se han mandado a comprobar. */
  check(target: number, items: Item[]): void;
  receive(results: NoteMarks): void;
  /** Sin escuchar (guitarra apagada o batería sin conectar) se borran los destellos y no entra ningún resultado. La cuenta se conserva. */
  setListening(on: boolean): void;
  /** Olvida también las notas, para no contar nada hasta que se manden otras. */
  clear(): void;
  /**
   * Los destellos a la vista a esa hora de la página. Hay que pedirlos en cada fotograma: cada uno empieza
   * en la primera petición después de su resultado.
   */
  flashes(now: number): Flash<Item>[];
  /** La cuenta de lo comprobado, o `null` sin escuchar. */
  score(): Score | null;
}

export function createMarks<Item extends Checked = CheckedGroup>(): Marks<Item> {
  let target: number | null = null;
  let items: Item[] = [];
  /**
   * Por el índice de su elemento, con la hora de la página a la que empezó, o null si aún no se ha visto.
   * `early` es el de un golpe adelantado cuyo acierto aún no ha llegado.
   */
  const flashes = new Map<number, { item: Item; since: number | null; early: boolean }>();
  let listening = true;
  let hits = 0;
  let misses = 0;

  function reset(): void {
    flashes.clear();
    hits = 0;
    misses = 0;
  }

  return {
    check(newTarget, newItems) {
      target = newTarget;
      items = newItems;
      reset();
    },
    receive(results) {
      if (!listening || results.target !== target) return;
      for (const index of results.early ?? []) {
        const item = items[index];
        if (item) flashes.set(index, { item, since: null, early: true });
      }
      for (const [index, hit] of results.marks) {
        const item = items[index];
        if (!item) continue;
        if (!hit) {
          misses++;
          continue;
        }
        hits++;
        const flash = flashes.get(index);
        // El de un golpe adelantado ya ha salido.
        if (flash?.early) flash.early = false;
        else flashes.set(index, { item, since: null, early: false });
      }
    },
    setListening(on) {
      listening = on;
      if (!on) flashes.clear();
    },
    clear() {
      target = null;
      items = [];
      reset();
    },
    flashes(now) {
      const shown: Flash<Item>[] = [];
      for (const [index, flash] of flashes) {
        flash.since ??= now;
        const age = now - flash.since;
        if (age < FLASH_SECONDS) shown.push({ item: flash.item, start: flash.item.start, age });
        else flashes.delete(index);
      }
      return shown;
    },
    score: () => (listening ? percentages(hits, misses) : null),
  };
}
