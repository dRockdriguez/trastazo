import { describe, expect, it } from 'vitest';
import { uncovered } from '../src/scene';

const mark = (name: string, x: number, y: number) => ({ name, x, y });
/** De las marcas, de la nota más antigua a la más reciente, las que se ven con un tamaño de 0,8. */
const seen = (...marks: ReturnType<typeof mark>[]) => uncovered(marks, 0.8).map(({ name }) => name);

describe('Marcas que se pisan', () => {
  it('en el mismo sitio se ve solo la de la nota más reciente', () => {
    expect(seen(mark('old', 2.5, 1), mark('new', 2.5, 1))).toEqual(['new']);
  });

  it('en cuerdas o trastes vecinos, si se pisan en parte, también', () => {
    expect(seen(mark('old', 2.5, 1), mark('new', 2.5, 1.62))).toEqual(['new']);
    expect(seen(mark('old', 2.5, 1), mark('new', 3, 1))).toEqual(['new']);
  });

  it('separadas se ven las dos', () => {
    expect(seen(mark('a', 2.5, 1), mark('b', 3.5, 1))).toEqual(['a', 'b']);
    expect(seen(mark('a', 2.5, 1), mark('b', 2.5, 2.24))).toEqual(['a', 'b']);
  });
});
