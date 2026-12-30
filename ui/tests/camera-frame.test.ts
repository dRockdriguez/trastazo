import { afterEach, describe, expect, it } from 'vitest';
import { createCameraFrame, type Corner } from '../src/camera-frame';

/** La autopista no empieza en el borde de la ventana, para que se note si se olvida restarlo. */
const HIGHWAY = new DOMRect(1000, 500, 1000, 600);
/** El recuadro, abajo a la derecha de la autopista. */
const FRAME = new DOMRect(1740, 945, 240, 135);

/** jsdom no crea cámaras: basta con reconocer que es la misma. */
const fakeStream = () => ({}) as MediaStream;

function mount() {
  const frame = createCameraFrame();
  const { element } = frame;
  const highway = document.createElement('div');
  highway.append(element);
  document.body.append(highway);
  // jsdom no calcula medidas ni captura el puntero.
  highway.getBoundingClientRect = () => HIGHWAY;
  element.getBoundingClientRect = () => FRAME;
  element.setPointerCapture = () => {};
  element.releasePointerCapture = () => {};
  element.hasPointerCapture = () => true;
  const video = element.querySelector('video')!;
  video.play = () => Promise.resolve();

  /** `x` e `y` son píxeles desde la esquina de arriba a la izquierda de la autopista. */
  const pointer = (kind: string, x: number, y: number): void => {
    const event = new MouseEvent(kind, {
      bubbles: true,
      cancelable: true,
      clientX: HIGHWAY.left + x,
      clientY: HIGHWAY.top + y,
      button: kind === 'pointermove' ? -1 : 0,
      buttons: kind === 'pointerup' ? 0 : 1,
    });
    Object.defineProperties(event, { pointerId: { value: 1 }, isPrimary: { value: true }, pointerType: { value: 'mouse' } });
    element.dispatchEvent(event);
  };
  return {
    frame,
    element,
    video,
    /** Lo que mide la imagen que da la cámara. */
    setCameraSize(width: number, height: number): void {
      Object.defineProperties(video, {
        videoWidth: { value: width, configurable: true },
        videoHeight: { value: height, configurable: true },
      });
    },
    /** Lo coge por el centro. */
    press: () => pointer('pointerdown', 860, 512),
    move: (x: number, y: number) => pointer('pointermove', x, y),
    release: (x: number, y: number) => pointer('pointerup', x, y),
    pressKey: (key: string) => element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })),
  };
}

afterEach(() => document.body.replaceChildren());

describe('Recuadro de la cámara', () => {
  it('está oculto hasta que hay cámara, la muestra sin sonido y al quitarla desaparece y la suelta', () => {
    const { frame, element, video } = mount();
    expect(element.hidden).toBe(true);

    const stream = fakeStream();
    frame.show(stream);
    expect(element.hidden).toBe(false);
    expect(video.srcObject).toBe(stream);
    expect(video.muted).toBe(true);

    frame.show(null);
    expect(element.hidden).toBe(true);
    expect(video.srcObject).toBeNull();
  });

  it('empieza abajo a la derecha', () => {
    const { frame, element } = mount();
    expect(frame.corner).toBe('bottom-right');
    // Con este atributo lo coloca la hoja de estilos.
    expect(element.dataset.corner).toBe('bottom-right');
  });

  it.each<[string, number, number, Corner]>([
    ['arriba a la izquierda', 150, 90, 'top-left'],
    ['arriba a la derecha', 850, 90, 'top-right'],
    ['abajo a la izquierda', 150, 510, 'bottom-left'],
    ['abajo a la derecha', 850, 510, 'bottom-right'],
  ])('Cambiar de esquina: al soltarlo cerca de la de %s queda en ella', (_, x, y, corner) => {
    const { frame, element, press, move, release } = mount();
    frame.show(fakeStream());
    press();
    move(500, 300);
    move(x, y);
    // Hasta soltarlo, en el vídeo sigue en la esquina de antes.
    expect(frame.corner).toBe('bottom-right');
    release(x, y);

    expect(frame.corner).toBe(corner);
    expect(element.dataset.corner).toBe(corner);
  });

  it('pasar el puntero por encima sin haberlo cogido no lo mueve', () => {
    const { frame, move, release } = mount();
    frame.show(fakeStream());
    move(150, 90);
    release(150, 90);

    expect(frame.corner).toBe('bottom-right');
  });

  it('con el teclado: recibe el foco y cada flecha lo lleva a la esquina de ese lado, sin pasarse', () => {
    const { frame, element, pressKey } = mount();
    frame.show(fakeStream());
    expect(element.tabIndex).toBe(0);
    expect(element.getAttribute('aria-label')).toBeTruthy();

    const visited = ['ArrowRight', 'ArrowUp', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'].map((key) => {
      pressKey(key);
      return frame.corner;
    });
    expect(visited).toEqual(['bottom-right', 'top-right', 'top-right', 'top-left', 'bottom-left', 'bottom-right']);
    expect(element.dataset.corner).toBe('bottom-right');
  });

  it('al cambiar de cámara o quitarla y volver a ponerla, sigue en la misma esquina', () => {
    const { frame, pressKey } = mount();
    frame.show(fakeStream());
    pressKey('ArrowUp');
    frame.show(fakeStream());
    expect(frame.corner).toBe('top-right');
    frame.show(null);
    frame.show(fakeStream());

    expect(frame.corner).toBe('top-right');
  });
});

describe('Recuadro de la cámara en el vídeo', () => {
  it.each([
    ['16:9', 1280, 720],
    ['4:3', 640, 480],
    ['vertical', 720, 1280],
  ])('con una cámara %s, conserva su proporción y ocupa el 24 por ciento del ancho de la imagen', (_, width, height) => {
    const { frame, setCameraSize } = mount();
    setCameraSize(width, height);
    frame.show(fakeStream());
    const rectangle = frame.rectangleIn(1920, 1080)!;

    expect(rectangle.width).toBeCloseTo(1920 * 0.24, 6);
    expect(rectangle.width / rectangle.height).toBeCloseTo(width / height, 6);
  });

  it('sale entero y pegado a la misma esquina que en la pantalla, y cambia en cuanto cambia ella', () => {
    const { frame, setCameraSize, pressKey } = mount();
    setCameraSize(1280, 720);
    frame.show(fakeStream());
    /** Lo que queda entre el recuadro y cada borde de la imagen. */
    const gaps = () => {
      const { x, y, width, height } = frame.rectangleIn(1920, 1080)!;
      return { left: x, top: y, right: 1920 - x - width, bottom: 1080 - y - height };
    };
    const expectBeside = (horizontal: 'left' | 'right', vertical: 'top' | 'bottom') => {
      const distances = gaps();
      for (const distance of Object.values(distances)) expect(distance).toBeGreaterThanOrEqual(0);
      // Se admite un margen pequeño, sin fijar cuánto.
      expect(distances[horizontal]).toBeLessThanOrEqual(1920 * 0.05);
      expect(distances[vertical]).toBeLessThanOrEqual(1920 * 0.05);
    };

    expectBeside('right', 'bottom');
    pressKey('ArrowUp');
    expectBeside('right', 'top');
    pressKey('ArrowLeft');
    expectBeside('left', 'top');
    pressKey('ArrowDown');
    expectBeside('left', 'bottom');
  });

  it('sin cámara, o si aún no ha dado ninguna imagen, no hay nada que dibujar', () => {
    const { frame, setCameraSize } = mount();
    frame.show(fakeStream());
    setCameraSize(0, 0);
    expect(frame.rectangleIn(1920, 1080)).toBeNull();

    setCameraSize(1280, 720);
    expect(frame.rectangleIn(1920, 1080)).not.toBeNull();
    frame.show(null);
    expect(frame.rectangleIn(1920, 1080)).toBeNull();
  });
});
