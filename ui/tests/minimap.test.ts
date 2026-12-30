import { describe, expect, it, vi } from 'vitest';
import type { NoteEvent } from '../src/timeline';
import { createMinimap, summarizeBars } from '../src/minimap';

const events = (...starts: number[]): NoteEvent[] =>
  starts.map((start) => ({ start, duration: 0.1, string: 1, fret: 1, dead: false, key: 41, unpicked: false }));

describe('Resumen de los compases', () => {
  it('la altura es la cantidad de ataques por segundo, comparada con la del compás más cargado', () => {
    expect(summarizeBars([0, 2, 4, 8], events(0, 0.5, 1, 1.5, 2, 3, 4, 5, 6, 7))).toEqual([
      { start: 0, duration: 2, level: 1 },
      { start: 2, duration: 2, level: 0.5 },
      { start: 4, duration: 4, level: 0.5 },
    ]);
  });

  it('un acorde cuenta como un solo ataque y un compás sin notas queda a cero', () => {
    const levels = summarizeBars([0, 2, 4, 6], events(0, 0, 0, 2, 3)).map(({ level }) => level);
    expect(levels).toEqual([0.5, 1, 0]);
  });

  it('un compás sin duración, como una anacrusa vacía, no estropea los demás', () => {
    expect(summarizeBars([0, 0, 2, 4], events(0, 1, 2)).map(({ level }) => level)).toEqual([0, 1, 0.5]);
  });

  it('una pista sin notas queda toda a cero', () => {
    expect(summarizeBars([0, 2], []).map(({ level }) => level)).toEqual([0]);
  });

  it('un adorno antes del primer compás cuenta en el primero', () => {
    expect(summarizeBars([0.1, 2.1, 4.1], events(0, 0.1, 2.1)).map(({ level }) => level)).toEqual([1, expect.closeTo(0.5, 6)]);
  });
});

/** El minimapa no empieza en el borde de la ventana, para que se note si se olvida restarlo. */
const LEFT = 100;
const PIXELS_PER_SECOND = 20;

/** Con compases de 2 segundos, cada bloque mide 40 píxeles, hueco incluido. */
const twoSecondBars = (count: number): number[] => Array.from({ length: count + 1 }, (_, index) => index * 2);

function mount(boundaries: number[]) {
  const seek = vi.fn<(index: number) => void>();
  const setLoop = vi.fn<(from: number, to: number) => void>();
  const minimap = createMinimap({ seek, setLoop });
  const { element } = minimap;
  // jsdom no calcula medidas ni captura el puntero.
  const width = boundaries.at(-1)! * PIXELS_PER_SECOND;
  element.getBoundingClientRect = () => new DOMRect(LEFT, 0, width, 40);
  element.setPointerCapture = () => {};
  element.releasePointerCapture = () => {};
  element.hasPointerCapture = () => true;
  minimap.show(boundaries, []);
  minimap.advance(0, '');

  /** `x` son píxeles desde el borde izquierdo del minimapa. */
  const pointer = (kind: string, x: number, button: number, buttons: number): void => {
    const event = new MouseEvent(kind, { bubbles: true, cancelable: true, clientX: LEFT + x, button, buttons });
    Object.defineProperties(event, { pointerId: { value: 1 }, isPrimary: { value: true }, pointerType: { value: 'mouse' } });
    element.dispatchEvent(event);
  };
  return {
    minimap,
    element,
    seek,
    setLoop,
    press: (x: number, button = 0) => pointer('pointerdown', x, button, button === 2 ? 2 : 1),
    move: (x: number, buttons = 1) => pointer('pointermove', x, -1, buttons),
    release: (x: number, button = 0) => pointer('pointerup', x, button, 0),
    cancel: () => pointer('pointercancel', 0, -1, 0),
    pressKey: (key: string) => element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })),
    inLoop: () =>
      [...element.querySelectorAll('rect')].flatMap((block, index) =>
        block.classList.contains('in-loop') ? [index] : [],
      ),
  };
}

describe('Minimapa', () => {
  it('pinta un bloque por compás y marca por dónde va', () => {
    const { minimap, element } = mount([0, 2, 4, 8]);
    minimap.advance(2, 'Compás 2 de 3');

    expect(element.querySelectorAll('rect')).toHaveLength(3);
    expect(element.style.getPropertyValue('--progress')).toBe('25%');
    expect([...element.querySelectorAll('rect')].map((block) => block.classList.contains('current'))).toEqual([
      false,
      true,
      false,
    ]);
  });
});

describe('Moverse con el minimapa', () => {
  it('Pulsar: mover 4 píxeles antes de soltar salta al compás pulsado y no marca ningún trozo', () => {
    const { press, move, release, seek, setLoop } = mount(twoSecondBars(12));
    // Los 4 píxeles acaban en el sexto bloque: cuenta el que se pulsó.
    press(198);
    move(202);
    expect(seek).not.toHaveBeenCalled();
    release(202);

    expect(seek.mock.calls).toEqual([[4]]);
    expect(setLoop).not.toHaveBeenCalled();
  });

  it('Pulsar: con compases de distinto largo, el hueco entre bloques es del bloque de su izquierda', () => {
    const { press, release, seek } = mount([0, 2, 4, 8]);
    for (const x of [39, 41, 159]) {
      press(x);
      release(x);
    }

    expect(seek.mock.calls).toEqual([[0], [1], [2]]);
  });

  it.each([
    ['del tercer bloque al quinto', 100, 180],
    ['del quinto bloque al tercero', 180, 100],
  ])('Arrastrar en los dos sentidos: %s marca el mismo trozo, al soltar', (_, from, to) => {
    const { press, move, release, seek, setLoop } = mount(twoSecondBars(8));
    press(from);
    move(140);
    move(to);
    expect(setLoop).not.toHaveBeenCalled();
    release(to);

    expect(setLoop.mock.calls).toEqual([[2, 4]]);
    expect(seek).not.toHaveBeenCalled();
  });

  it.each([
    ['a la derecha', 105],
    ['a la izquierda', 95],
  ])('Trozo de un solo compás: mover 5 píxeles %s sin salir del tercer bloque lo marca', (_, to) => {
    const { press, move, release, seek, setLoop } = mount(twoSecondBars(8));
    press(100);
    move(to);
    release(to);

    expect(setLoop.mock.calls).toEqual([[2, 2]]);
    expect(seek).not.toHaveBeenCalled();
  });

  it('Arrastrar: sigue siendo arrastrar aunque se vuelva al punto inicial', () => {
    const { press, move, release, seek, setLoop } = mount(twoSecondBars(8));
    press(100);
    move(140);
    move(100);
    release(100);

    expect(setLoop.mock.calls).toEqual([[2, 2]]);
    expect(seek).not.toHaveBeenCalled();
  });

  it.each([
    ['por la derecha', 900, [2, 7]],
    ['por la izquierda', -60, [0, 2]],
  ])('Arrastrar: al soltar fuera %s cuenta el bloque del extremo', (_, to, loop) => {
    const { press, move, release, setLoop } = mount(twoSecondBars(8));
    press(100);
    move(to);
    release(to);

    expect(setLoop.mock.calls).toEqual([loop]);
  });

  it('Arrastrar: mientras se arrastra se ve qué bloques formarían el trozo', () => {
    const { press, move, inLoop } = mount(twoSecondBars(8));
    press(100);
    move(180);
    expect(inLoop()).toEqual([2, 3, 4]);
    move(60);
    expect(inLoop()).toEqual([1, 2]);
  });

  it('si el navegador cancela el gesto, no pasa nada y se vuelve a ver el trozo de antes', () => {
    const { minimap, press, move, release, cancel, seek, setLoop, inLoop } = mount(twoSecondBars(8));
    minimap.showLoop({ from: 5, to: 6 });
    press(100);
    move(180);
    expect(inLoop()).toEqual([2, 3, 4]);
    cancel();
    release(180);

    expect(inLoop()).toEqual([5, 6]);
    expect(seek).not.toHaveBeenCalled();
    expect(setLoop).not.toHaveBeenCalled();
  });

  it('solo cuenta el botón principal, y pasar por encima sin apretar no hace nada', () => {
    const { press, move, release, seek, setLoop, inLoop } = mount(twoSecondBars(8));
    press(100, 2);
    move(180, 2);
    expect(inLoop()).toEqual([]);
    release(180, 2);
    move(20, 0);
    move(180, 0);
    expect(inLoop()).toEqual([]);
    expect(seek).not.toHaveBeenCalled();
    expect(setLoop).not.toHaveBeenCalled();

    // El botón principal sí funciona después.
    press(100);
    release(100);
    expect(seek.mock.calls).toEqual([[2]]);
  });

  it('el minimapa muestra qué bloques forman el trozo, también al volver a dibujarse, hasta que se quita', () => {
    const { minimap, inLoop } = mount(twoSecondBars(8));
    minimap.showLoop({ from: 2, to: 4 });
    expect(inLoop()).toEqual([2, 3, 4]);

    minimap.show(twoSecondBars(8), events(0, 2, 3));
    expect(inLoop()).toEqual([2, 3, 4]);

    minimap.showLoop(null);
    expect(inLoop()).toEqual([]);
  });
});

describe('Minimapa con teclado y lector de pantalla', () => {
  it('es un control deslizante con foco que dice en qué compás está la canción', () => {
    const { minimap, element } = mount([0, 2, 4, 8]);
    minimap.advance(2, 'Compás 2 de 3');

    expect(element.getAttribute('role')).toBe('slider');
    expect(element.getAttribute('tabindex')).toBe('0');
    expect(element.getAttribute('aria-valuemin')).toBe('1');
    expect(element.getAttribute('aria-valuemax')).toBe('3');
    expect(element.getAttribute('aria-valuenow')).toBe('2');
    expect(element.getAttribute('aria-valuetext')).toBe('Compás 2 de 3');
  });

  it('Flechas: la derecha salta al compás siguiente y la izquierda al anterior', () => {
    const { minimap, pressKey, seek } = mount(twoSecondBars(12));
    // Quien usa el minimapa mueve la canción al compás pedido.
    seek.mockImplementation((index) => minimap.advance(index * 2, ''));
    minimap.advance(8, '');
    pressKey('ArrowRight');
    pressKey('ArrowLeft');
    pressKey('ArrowLeft');

    expect(seek.mock.calls).toEqual([[5], [4], [3]]);
  });

  it('Flechas: a mitad de un compás, la izquierda va al anterior', () => {
    const { minimap, pressKey, seek } = mount(twoSecondBars(12));
    minimap.advance(9.5, '');
    pressKey('ArrowLeft');

    expect(seek.mock.calls).toEqual([[3]]);
  });

  it('Flechas: en el primer compás la izquierda va a su principio y en el último la derecha no hace nada', () => {
    const { minimap, pressKey, seek } = mount(twoSecondBars(12));
    minimap.advance(1, '');
    pressKey('ArrowLeft');
    expect(seek.mock.calls).toEqual([[0]]);

    seek.mockClear();
    minimap.advance(23, '');
    pressKey('ArrowRight');
    expect(seek).not.toHaveBeenCalled();
  });
});

describe('Gestos que se cruzan o se quedan a medias', () => {
  const sendPointer = (element: HTMLElement, kind: string, pointerId: number, x: number) =>
    element.dispatchEvent(
      Object.assign(new MouseEvent(kind, { clientX: LEFT + x, button: kind === 'pointermove' ? -1 : 0, bubbles: true }), { pointerId }),
    );

  it('un segundo dedo no cambia ni corta el gesto del primero', () => {
    const { element, seek, setLoop } = mount(twoSecondBars(8));
    sendPointer(element, 'pointerdown', 1, 100);
    sendPointer(element, 'pointerdown', 2, 300);
    sendPointer(element, 'pointermove', 2, 340);
    sendPointer(element, 'pointercancel', 2, 0);
    sendPointer(element, 'pointerup', 1, 100);

    expect(seek.mock.calls).toEqual([[2]]);
    expect(setLoop).not.toHaveBeenCalled();
  });

  it('mostrar otra canción descarta el gesto a medias', () => {
    const { minimap, press, move, release, inLoop, seek, setLoop } = mount(twoSecondBars(8));
    press(100);
    move(180);
    minimap.show([0, 2, 4, 6], []);
    move(220);
    release(220);

    expect(inLoop()).toEqual([]);
    expect(seek).not.toHaveBeenCalled();
    expect(setLoop).not.toHaveBeenCalled();
  });

  it('perder la captura del puntero descarta el gesto', () => {
    const { element, press, move, inLoop } = mount(twoSecondBars(8));
    press(100);
    move(180);
    sendPointer(element, 'lostpointercapture', 1, 0);

    expect(inLoop()).toEqual([]);
  });
});

it('la flecha izquierda pasa de largo los compases sin duración', () => {
  const { minimap, pressKey, seek } = mount([0, 0, 2, 2, 4, 6]);
  minimap.advance(2, 'Compás 3 de 5');
  pressKey('ArrowLeft');

  expect(seek.mock.calls).toEqual([[1]]);
});
