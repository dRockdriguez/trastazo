export interface Position {
  x: number;
  y: number;
}

export interface Rectangle {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CameraFrame {
  element: HTMLElement;
  /** La imagen de la cámara, para dibujarla en el vídeo. */
  video: HTMLVideoElement;
  /** De 0, pegado a la izquierda o arriba, a 1, pegado a la derecha o abajo. Así no se sale al cambiar la ventana. */
  readonly position: Position;
  /** Con `null` se oculta. */
  show(stream: MediaStream | null): void;
  /** Dónde va en una imagen de ese tamaño, o `null` si no hay nada que dibujar. */
  rectangleIn(width: number, height: number): Rectangle | null;
}

/** Partes del ancho de la autopista. La hoja de estilos usa las mismas. */
const WIDTH = 0.24;
const MARGIN = 0.02;
/** Lo que lo mueve cada flecha. */
const STEP = 0.05;

const clamp = (value: number): number => Math.min(1, Math.max(0, value));

interface Gesture {
  pointer: number;
  /** De dónde se ha cogido, desde la esquina de arriba a la izquierda del recuadro. */
  gripX: number;
  gripY: number;
}

/** El recuadro en el que se ve el usuario. Se mueve por el elemento que lo contiene. */
export function createCameraFrame(): CameraFrame {
  const element = document.createElement('div');
  element.className = 'camera-frame';
  element.hidden = true;
  element.setAttribute('role', 'group');
  element.tabIndex = 0;
  element.setAttribute('aria-label', 'Tu cámara. Muévela con las flechas');
  const video = document.createElement('video');
  video.muted = true;
  video.autoplay = true;
  video.playsInline = true;
  element.append(video);

  let position: Position = { x: 1, y: 1 };
  let gesture: Gesture | null = null;

  function place(x: number, y: number): void {
    position = { x: clamp(x), y: clamp(y) };
    element.style.setProperty('--x', String(position.x));
    element.style.setProperty('--y', String(position.y));
  }

  element.addEventListener('pointerdown', (event) => {
    // Mientras dura un gesto, los demás dedos no cuentan.
    if (event.button !== 0 || (gesture && gesture.pointer !== event.pointerId)) return;
    element.setPointerCapture(event.pointerId);
    const { left, top } = element.getBoundingClientRect();
    gesture = { pointer: event.pointerId, gripX: event.clientX - left, gripY: event.clientY - top };
  });
  element.addEventListener('pointermove', ({ pointerId, clientX, clientY }) => {
    if (gesture?.pointer !== pointerId) return;
    const area = element.parentElement!.getBoundingClientRect();
    const { width, height } = element.getBoundingClientRect();
    const margin = area.width * MARGIN;
    const roomX = area.width - width - 2 * margin;
    const roomY = area.height - height - 2 * margin;
    place(
      roomX > 0 ? (clientX - gesture.gripX - area.left - margin) / roomX : position.x,
      roomY > 0 ? (clientY - gesture.gripY - area.top - margin) / roomY : position.y,
    );
  });
  // La captura se pierde, por ejemplo, si el recuadro se oculta a mitad del gesto.
  for (const kind of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    element.addEventListener(kind, ({ pointerId }) => {
      if (gesture?.pointer === pointerId) gesture = null;
    });
  }
  element.addEventListener('keydown', (event) => {
    const { x, y } = position;
    if (event.key === 'ArrowLeft') place(x - STEP, y);
    else if (event.key === 'ArrowRight') place(x + STEP, y);
    else if (event.key === 'ArrowUp') place(x, y - STEP);
    else if (event.key === 'ArrowDown') place(x, y + STEP);
    else return;
    event.preventDefault();
  });
  place(1, 1);

  return {
    element,
    video,
    get position() {
      return position;
    },
    show(stream) {
      video.srcObject = stream;
      element.hidden = stream === null;
    },
    rectangleIn(imageWidth, imageHeight) {
      if (element.hidden || video.videoWidth === 0) return null;
      const width = imageWidth * WIDTH;
      const height = (width * video.videoHeight) / video.videoWidth;
      const margin = imageWidth * MARGIN;
      return {
        x: margin + position.x * (imageWidth - width - 2 * margin),
        y: margin + position.y * (imageHeight - height - 2 * margin),
        width,
        height,
      };
    },
  };
}
