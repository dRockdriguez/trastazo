import { describe, expect, it } from 'vitest';
import { checkedGroups, createMarks } from '../src/marks';
import type { NoteEvent } from '../src/timeline';

const note = (start: number, duration = 0.1, fret = 5): NoteEvent => ({
  start,
  duration,
  string: 1,
  fret,
  dead: false,
  key: 40 + fret,
  unpicked: false,
});

/** Notas en los segundos 1, 2 y 3, con `target` 7. Si no se dice otra cosa, siguen sonando todo el test. */
function createChecked(duration = 10) {
  const marks = createMarks();
  marks.check(7, checkedGroups([note(1, duration), note(2, duration), note(3, duration)]));
  /** Lo que se ve: el segundo de cada nota marcada y si está acertada. */
  const at = (seconds: number) => marks.at(seconds).map(({ start, hit }) => [start, hit]);
  return { marks, at };
}

describe('Las marcas se borran al volver atrás', () => {
  it('Saltar y volver al principio: borra las de las notas desde ese punto, incluida la que cae justo en él', () => {
    const { marks, at } = createChecked();
    for (const [index, seconds] of [1, 2].entries()) {
      at(seconds + 0.05);
      marks.receive({ target: 7, marks: [[index, true]] });
    }
    expect(at(2.1)).toEqual([[1, true], [2, true]]);

    expect(at(2)).toEqual([[1, true]]);
    expect(at(0)).toEqual([]);
  });

  it('saltar en marcha: borra la de la nota del destino aunque el primer fotograma ya la haya pasado', () => {
    const { marks, at } = createChecked();
    at(1.3);
    marks.receive({ target: 7, marks: [[0, true]] });

    expect(at(1.016)).toEqual([]);
  });

  it('un reloj que se corrige unos milisegundos no es un salto: la marca sigue', () => {
    const { marks, at } = createChecked();
    at(1.05);
    marks.receive({ target: 7, marks: [[0, true]] });

    expect(at(1.045)).toEqual([[1, true]]);
  });

  it('Vuelta de un trozo: las notas no llevan marca hasta que vuelven a pasar por la línea', () => {
    const { marks, at } = createChecked();
    at(2.2);
    marks.receive({ target: 7, marks: [[0, true], [1, false]] });

    expect(at(0.5)).toEqual([]);
    expect(at(2.2)).toEqual([]);
  });

  it('un resultado atrasado de la vuelta anterior se descarta: su nota está más de 50 ms por delante', () => {
    const { marks, at } = createChecked();
    at(1.94);

    marks.receive({ target: 7, marks: [[1, true]] });
    expect(at(1.94)).toEqual([]);

    at(1.96);
    marks.receive({ target: 7, marks: [[1, true]] });
    expect(at(1.96)).toEqual([[2, true]]);
  });

  it('los resultados de otro `target` se ignoran, y mandar otras notas borra las marcas', () => {
    const { marks, at } = createChecked();
    at(1.1);

    marks.receive({ target: 6, marks: [[0, true]] });
    expect(at(1.1)).toEqual([]);

    marks.receive({ target: 7, marks: [[0, true]] });
    marks.check(8, checkedGroups([note(1)]));
    expect(at(1.1)).toEqual([]);
  });

  it('Apagar la guitarra con marcas a la vista: desaparecen, y no entra ninguna más hasta encenderla', () => {
    const { marks, at } = createChecked();
    at(1.1);
    marks.receive({ target: 7, marks: [[0, true]] });

    marks.setListening(false);
    expect(at(1.1)).toEqual([]);
    marks.receive({ target: 7, marks: [[0, true]] });
    expect(at(1.1)).toEqual([]);

    marks.setListening(true);
    marks.receive({ target: 7, marks: [[0, true]] });
    expect(at(1.1)).toEqual([[1, true]]);
  });

  it('al abrir otro archivo se borran las marcas y las notas anteriores', () => {
    const { marks, at } = createChecked();
    at(1.1);
    marks.receive({ target: 7, marks: [[0, true]] });

    marks.clear();
    expect(at(1.1)).toEqual([]);
    marks.receive({ target: 7, marks: [[0, true]] });
    expect(at(1.1)).toEqual([]);
  });
});

describe('Marca al pasar por la línea', () => {
  it('Nota corta: su marca se ve al menos 0,5 s desde que llega el resultado', () => {
    const { marks, at } = createChecked(0.1);
    at(1.3);
    marks.receive({ target: 7, marks: [[0, false]] });

    expect(at(1.79)).toEqual([[1, false]]);
    expect(at(1.81)).toEqual([]);
  });

  it('una nota larga lleva la marca mientras suena', () => {
    const { marks, at } = createChecked(0.9);
    at(1.1);
    marks.receive({ target: 7, marks: [[0, true]] });

    expect(at(1.89)).toEqual([[1, true]]);
    expect(at(1.91)).toEqual([]);
  });

  it('si el resultado llega antes que la nota, los 0,5 s cuentan desde su momento', () => {
    const { marks, at } = createChecked(0.1);
    at(0.97);
    marks.receive({ target: 7, marks: [[0, true]] });

    expect(at(1.49)).toEqual([[1, true]]);
    expect(at(1.51)).toEqual([]);
  });
});

describe('Orden de las marcas', () => {
  it('van por el momento de su nota, aunque los resultados lleguen en otro orden', () => {
    const { marks, at } = createChecked();
    at(2.2);
    marks.receive({ target: 7, marks: [[1, true]] });
    marks.receive({ target: 7, marks: [[0, false]] });

    expect(at(2.2)).toEqual([[1, false], [2, true]]);
  });
});
