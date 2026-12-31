import { describe, expect, it } from 'vitest';
import type { DrumPiece, HiHatStroke } from '../src/drums';
import { checkedGroups, checkedHits, createMarks, type CheckedHit } from '../src/marks';
import type { DrumEvent, NoteEvent } from '../src/timeline';

const note = (start: number, duration = 0.1, fret = 5): NoteEvent => ({
  start,
  duration,
  string: 1,
  fret,
  dead: false,
  key: 40 + fret,
  unpicked: false,
});

/** Una nota por segundo desde el 1, con `target` 7. */
function createCounted(count = 1000) {
  const marks = createMarks();
  marks.check(7, checkedGroups(Array.from({ length: count }, (_, index) => note(index + 1))));
  /** Manda el resultado de las primeras notas: `hits` acertadas y, después, `misses` falladas. */
  const play = (hits: number, misses: number) =>
    marks.receive({
      target: 7,
      marks: Array.from({ length: hits + misses }, (_, index): [number, boolean] => [index, index < hits]),
    });
  return { marks, play };
}

const DASH = { correct: null, incorrect: null };

describe('Porcentajes de correctas e incorrectas', () => {
  it('Ocho de diez: 80 % de correctas y 20 % de incorrectas', () => {
    const { marks, play } = createCounted();
    play(8, 2);

    expect(marks.score()).toEqual({ correct: 80, incorrect: 20 });
  });

  it('Casi todas: con 999 correctas y 1 fallada se ve 99 % y 1 %', () => {
    const { marks, play } = createCounted();
    play(999, 1);

    expect(marks.score()).toEqual({ correct: 99, incorrect: 1 });
  });

  it('sin ningún fallo se ve 100 % de correctas', () => {
    const { marks, play } = createCounted();
    play(3, 0);

    expect(marks.score()).toEqual({ correct: 100, incorrect: 0 });
  });

  it('van sin decimales y suman 100', () => {
    const { marks, play } = createCounted();
    play(1, 7);

    expect(marks.score()).toEqual({ correct: 13, incorrect: 87 });
  });

  it('Sin notas todavía: un guion en lugar de cada porcentaje', () => {
    const { marks } = createCounted();

    expect(marks.score()).toEqual(DASH);
  });
});

describe('Cada paso por la línea cuenta una vez', () => {
  it('Bucle de 10 notas: 5 aciertos en una vuelta y 10 en la otra son 75 % y 25 %', () => {
    const { marks, play } = createCounted(10);
    play(5, 5);
    play(10, 0);

    expect(marks.score()).toEqual({ correct: 75, incorrect: 25 });
  });

  it('Nota pegada al final del trozo: cuenta aunque el trozo ya haya vuelto a empezar', () => {
    const { marks } = createCounted(10);
    marks.receive({ target: 7, marks: [[9, true]] });

    expect(marks.score()).toEqual({ correct: 100, incorrect: 0 });
  });
});

describe('Acordes', () => {
  it('Acorde de cuatro notas: suma una sola nota', () => {
    const marks = createMarks();
    marks.check(7, checkedGroups([note(1, 0.1, 3), note(1, 0.1, 5), note(1, 0.1, 7), note(1, 0.1, 9), note(2)]));
    marks.receive({ target: 7, marks: [[0, true], [1, false]] });

    expect(marks.score()).toEqual({ correct: 50, incorrect: 50 });
  });
});

describe('Notas que no se comprueban: las que llevan bending', () => {
  const bent = (start: number, fret = 5): NoteEvent => ({
    ...note(start, 0.5, fret),
    techniques: { bend: [{ at: 0, value: 0 }, { at: 0.25, value: 4 }] },
  });
  const frets = (events: NoteEvent[]) => checkedGroups(events).map(({ start, notes }) => [start, notes.map(({ fret }) => fret)]);

  it('Bending: la nota suelta no se comprueba; en un acorde cuentan las demás, y uno entero con bending no cuenta', () => {
    expect(frets([bent(1), note(2, 0.1, 3), bent(2, 7), note(2, 0.1, 9), bent(3, 3), bent(3, 7), note(4)])).toEqual([
      [2, [3, 9]],
      [4, [5]],
    ]);
  });

  it('con otras técnicas se comprueban como hasta ahora', () => {
    const events: NoteEvent[] = [
      { ...note(1), techniques: { vibrato: [{ from: 0, to: 0.1, wide: false }] } },
      { ...note(2), techniques: { palmMute: true, harmonic: true } },
      { ...note(3), techniques: { slideTo: { fret: 8, from: 0, at: 0.1 } } },
    ];

    expect(frets(events)).toEqual([[1, [5]], [2, [5]], [3, [5]]]);
  });
});

describe('Cuándo se comprueba', () => {
  it('Apagar la guitarra: los porcentajes desaparecen y al encenderla se ven los que había', () => {
    const { marks, play } = createCounted();
    play(8, 2);

    marks.setListening(false);
    expect(marks.score()).toBeNull();
    marks.receive({ target: 7, marks: [[10, false]] });

    marks.setListening(true);
    expect(marks.score()).toEqual({ correct: 80, incorrect: 20 });
  });
});

describe('Cuándo se pone a cero la cuenta', () => {
  it('mandar las notas con otro `target` la borra, y los resultados del anterior no cuentan', () => {
    const { marks, play } = createCounted();
    play(8, 2);

    marks.check(8, checkedGroups([note(1)]));
    marks.receive({ target: 7, marks: [[0, true]] });

    expect(marks.score()).toEqual(DASH);
  });

  it('al abrir otro archivo se borra', () => {
    const { marks, play } = createCounted();
    play(8, 2);

    marks.clear();

    expect(marks.score()).toEqual(DASH);
  });
});

/** Los destellos a la vista a esa hora de la página, como [segundo de la nota, antigüedad]. */
const flashesOf = (marks: ReturnType<typeof createMarks>, now: number) =>
  marks
    .flashes(now)
    .map(({ start, age }): [number, number] => [start, Number(age.toFixed(3))])
    .sort(([a], [b]) => a - b);

describe('Destello al acertar', () => {
  it('Acierto y fallo: solo la acertada da destello, aunque la canción aún no haya llegado a ella', () => {
    const { marks, play } = createCounted();
    play(1, 1);

    expect(flashesOf(marks, 100)).toEqual([[1, 0]]);
  });

  it('empieza al máximo en el primer fotograma tras el resultado y dura 0,4 s de reloj de página', () => {
    const { marks, play } = createCounted();
    expect(flashesOf(marks, 90)).toEqual([]);
    play(1, 0);

    expect(flashesOf(marks, 100)).toEqual([[1, 0]]);
    expect(flashesOf(marks, 100.39)).toEqual([[1, 0.39]]);
    expect(flashesOf(marks, 100.41)).toEqual([]);
  });

  it('cada destello lleva su tiempo, y la misma nota vuelve a brillar en otra vuelta', () => {
    const { marks } = createCounted();
    marks.receive({ target: 7, marks: [[0, true]] });
    marks.flashes(100);
    marks.receive({ target: 7, marks: [[1, true]] });

    expect(flashesOf(marks, 100.2)).toEqual([[1, 0.2], [2, 0]]);
    expect(flashesOf(marks, 101)).toEqual([]);

    marks.receive({ target: 7, marks: [[0, true]] });
    expect(flashesOf(marks, 102)).toEqual([[1, 0]]);
  });

  it('los resultados de otro `target` no dan destello', () => {
    const { marks } = createCounted();
    marks.receive({ target: 6, marks: [[0, true]] });

    expect(flashesOf(marks, 100)).toEqual([]);
  });

  it('Apagar la guitarra: los destellos desaparecen, y no entra ninguno hasta encenderla', () => {
    const { marks, play } = createCounted();
    play(1, 0);
    marks.flashes(100);

    marks.setListening(false);
    expect(flashesOf(marks, 100.1)).toEqual([]);
    play(1, 0);
    marks.setListening(true);
    expect(flashesOf(marks, 100.2)).toEqual([]);

    play(1, 0);
    expect(flashesOf(marks, 100.3)).toEqual([[1, 0]]);
  });

  it('empezar de cero con otro `target` borra los destellos', () => {
    const { marks, play } = createCounted();
    play(1, 0);
    marks.flashes(100);

    marks.check(8, checkedGroups([note(1)]));

    expect(flashesOf(marks, 100.1)).toEqual([]);
  });

  it('al abrir otro archivo se borran los destellos', () => {
    const { marks, play } = createCounted();
    play(1, 0);
    marks.flashes(100);

    marks.clear();

    expect(flashesOf(marks, 100.1)).toEqual([]);
  });
});

describe('Golpes de batería a comprobar', () => {
  const drumHit = (start: number, piece: DrumPiece, hiHatStroke: HiHatStroke | null = null, grace?: true): DrumEvent => ({
    start,
    piece,
    hiHatStroke,
    ...(grace && { grace }),
  });

  it('Flam: va un elemento por golpe, también a la vez, y sin los adornos', () => {
    const events = [drumHit(0.9, 'snare', null, true), drumHit(1, 'snare'), drumHit(1, 'kick')];

    expect(checkedHits(events)).toEqual([
      { start: 1, piece: 'snare' },
      { start: 1, piece: 'kick' },
    ]);
  });

  it('Charles: abierto y cerrado son el mismo, y el pisado otro', () => {
    const events = [drumHit(1, 'hiHat', 'closed'), drumHit(2, 'hiHat', 'open'), drumHit(3, 'hiHat', 'pedal')];

    expect(checkedHits(events).map(({ piece }) => piece)).toEqual(['hiHat', 'hiHat', 'hiHatPedal']);
  });
});

describe('Golpe de batería adelantado', () => {
  function createDrumMarks() {
    const marks = createMarks<CheckedHit>();
    marks.check(7, [
      { start: 1, piece: 'snare' },
      { start: 2, piece: 'kick' },
    ]);
    return marks;
  }
  const pieces = (marks: ReturnType<typeof createDrumMarks>, now: number) =>
    marks.flashes(now).map(({ item, age }) => [item.piece, Number(age.toFixed(3))]);

  it('destella al momento, con su pieza, y sin contar', () => {
    const marks = createDrumMarks();
    marks.receive({ target: 7, marks: [], early: [0] });

    expect(pieces(marks, 100)).toEqual([['snare', 0]]);
    expect(marks.score()).toEqual(DASH);
  });

  it('el acierto posterior cuenta una vez y no repite el destello', () => {
    const marks = createDrumMarks();
    marks.receive({ target: 7, marks: [], early: [0] });
    marks.flashes(100);

    marks.receive({ target: 7, marks: [[0, true]] });

    expect(pieces(marks, 100.1)).toEqual([['snare', 0.1]]);
    expect(marks.score()).toEqual({ correct: 100, incorrect: 0 });
  });

  it('en otra vuelta, un acierto sin adelanto vuelve a destellar', () => {
    const marks = createDrumMarks();
    marks.receive({ target: 7, marks: [], early: [0] });
    marks.flashes(100);
    marks.receive({ target: 7, marks: [[0, true]] });
    marks.flashes(101);

    marks.receive({ target: 7, marks: [[0, true]] });

    expect(pieces(marks, 102)).toEqual([['snare', 0]]);
  });

  it('los adelantos de otro `target` no destellan', () => {
    const marks = createDrumMarks();
    marks.receive({ target: 6, marks: [], early: [0] });

    expect(pieces(marks, 100)).toEqual([]);
  });
});
