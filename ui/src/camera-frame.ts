type Vertical = 'top' | 'bottom';
type Horizontal = 'left' | 'right';
export type Corner = `${Vertical}-${Horizontal}`;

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
  readonly corner: Corner;
  /** Con `null` se oculta. */
  show(stream: MediaStream | null): void;
  /** Dónde va en una imagen de ese tamaño, o `null` si no hay nada que dibujar. */
  rectangleIn(width: number, height: number): Rectangle | null;
}

/** Partes del ancho de la autopista. La hoja de estilos usa las mismas. */
const WIDTH = 0.24;
const MARGIN = 0.02;

interface Gesture {
  pointer: number;
  x: number;
  y: number;
  /** El centro del recuadro al cogerlo. */
  centerX: number;
  centerY: number;
}

/** El recuadro en el que se ve el usuario. Se coloca en una esquina del elemento que lo contiene. */
export function createCameraFrame(): CameraFrame {
  const element = document.createElement('div');
  element.className = 'camera-frame';
  element.hidden = true;
  element.setAttribute('role', 'group');
  element.tabIndex = 0;
  element.setAttribute('aria-label', 'Tu cámara. Con las flechas cambia de esquina');
  const video = document.createElement('video');
  video.muted = true;
  video.autoplay = true;
  video.playsInline = true;
  element.append(video);

  let vertical: Vertical = 'bottom';
  let horizontal: Horizontal = 'right';
  let gesture: Gesture | null = null;

  const corner = (): Corner => `${vertical}-${horizontal}`;

  function place(): void {
    element.dataset.corner = corner();
  }

  function endGesture(): void {
    gesture = null;
    element.style.translate = '';
  }

  element.addEventListener('pointerdown', (event) => {
    // Mientras dura un gesto, los demás dedos no cuentan.
    if (event.button !== 0 || (gesture && gesture.pointer !== event.pointerId)) return;
    element.setPointerCapture(event.pointerId);
    const { left, top, width, height } = element.getBoundingClientRect();
    gesture = {
      pointer: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      centerX: left + width / 2,
      centerY: top + height / 2,
    };
  });
  element.addEventListener('pointermove', ({ pointerId, clientX, clientY }) => {
    if (gesture?.pointer !== pointerId) return;
    element.style.translate = `${clientX - gesture.x}px ${clientY - gesture.y}px`;
  });
  element.addEventListener('pointerup', ({ pointerId, clientX, clientY }) => {
    if (gesture?.pointer !== pointerId) return;
    const { left, top, width, height } = element.parentElement!.getBoundingClientRect();
    horizontal = gesture.centerX + clientX - gesture.x < left + width / 2 ? 'left' : 'right';
    vertical = gesture.centerY + clientY - gesture.y < top + height / 2 ? 'top' : 'bottom';
    endGesture();
    place();
  });
  // La captura se pierde, por ejemplo, si el recuadro se oculta a mitad del gesto.
  for (const kind of ['pointercancel', 'lostpointercapture'] as const) {
    element.addEventListener(kind, ({ pointerId }) => {
      if (gesture?.pointer === pointerId) endGesture();
    });
  }
  element.addEventListener('keydown', ({ key }) => {
    if (key === 'ArrowLeft') horizontal = 'left';
    if (key === 'ArrowRight') horizontal = 'right';
    if (key === 'ArrowUp') vertical = 'top';
    if (key === 'ArrowDown') vertical = 'bottom';
    place();
  });
  place();

  return {
    element,
    video,
    get corner() {
      return corner();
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
        x: horizontal === 'left' ? margin : imageWidth - margin - width,
        y: vertical === 'top' ? margin : imageHeight - margin - height,
        width,
        height,
      };
    },
  };
}
