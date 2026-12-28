export interface BarSummary {
  /** En segundos de la canción. */
  start: number;
  duration: number;
  /** Cuánto se toca, de 0 a 1. El 1 es el compás más cargado de la canción. */
  level: number;
}

/** Una nota o un golpe de batería: aquí solo importa cuándo empieza. */
interface Attack {
  /** En segundos de la canción. */
  start: number;
}

/** Los límites y los eventos van en orden. Un acorde cuenta como un solo ataque. */
export function summarizeBars(boundaries: number[], events: Attack[]): BarSummary[] {
  const attacks = [...new Set(events.map(({ start }) => start))];
  let nextAttack = 0;
  const bars = boundaries.slice(0, -1).map((start, index) => {
    const end = boundaries[index + 1]!;
    const firstAttack = nextAttack;
    // El margen evita que un error de redondeo pase el primer ataque de un compás al anterior.
    while (nextAttack < attacks.length && attacks[nextAttack]! < end - 1e-6) nextAttack++;
    const duration = end - start;
    return { start, duration, density: duration > 0 ? (nextAttack - firstAttack) / duration : 0 };
  });
  const highestDensity = bars.reduce((largest, { density }) => Math.max(largest, density), 0);
  return bars.map(({ start, duration, density }) => ({
    start,
    duration,
    level: highestDensity === 0 ? 0 : density / highestDensity,
  }));
}

/** Índices de los compases que se tocan, los dos incluidos. */
export interface BarRange {
  from: number;
  to: number;
}

/** Lo que pide el usuario, con índices de los compases que se tocan. */
export interface MinimapActions {
  seek(index: number): void;
  setLoop(from: number, to: number): void;
}

export interface Minimap {
  element: HTMLElement;
  /** Dibuja la canción entera, vista desde una pista. */
  show(boundaries: number[], events: Attack[]): void;
  /** Se llama en cada fotograma. `text` dice por dónde va a quien no ve el dibujo. */
  advance(seconds: number, text: string): void;
  /** Resalta los bloques del trozo que se repite. Con `null` no hay ninguno. */
  showLoop(loop: BarRange | null): void;
}

const SVG = 'http://www.w3.org/2000/svg';
/** Para que un compás sin notas también se vea. */
const MIN_HEIGHT = 0.06;
/** En píxeles. Mover menos el puntero es pulsar. */
const DRAG_THRESHOLD = 5;

interface Gesture {
  pointer: number;
  x: number;
  y: number;
  pressedBar: number;
  /** Falta mientras el gesto sea solo pulsar. */
  loop?: BarRange;
}

export function createMinimap({ seek, setLoop }: MinimapActions): Minimap {
  const element = document.createElement('div');
  element.className = 'minimap';
  element.setAttribute('role', 'slider');
  element.tabIndex = 0;
  element.setAttribute('aria-valuemin', '1');
  element.setAttribute('aria-label', 'Avance de la canción');
  const drawing = document.createElementNS(SVG, 'svg');
  drawing.setAttribute('preserveAspectRatio', 'none');
  drawing.setAttribute('aria-hidden', 'true');
  element.append(drawing);

  let bars: BarSummary[] = [];
  let blocks: SVGRectElement[] = [];
  let total = 0;
  let current = -1;
  let markedLoop: BarRange | null = null;
  let gesture: Gesture | null = null;

  /** Fuera de la canción, el compás del extremo. */
  function barAt(seconds: number): number {
    const index = bars.findIndex(({ start, duration }) => seconds < start + duration);
    return index === -1 ? bars.length - 1 : index;
  }

  /** El último que empieza antes: un compás sin duración empieza a la vez que el siguiente. */
  function barBeforeCurrent(): number {
    let index = current;
    while (index > 0 && bars[index]!.start === bars[current]!.start) index--;
    return index;
  }

  function barUnderPointer({ clientX }: PointerEvent): number {
    const { left, width } = element.getBoundingClientRect();
    return barAt(((clientX - left) / width) * total);
  }

  /** Mientras se arrastra, se ve el trozo que se formaría al soltar. */
  function drawLoop(): void {
    const loop = gesture?.loop ?? markedLoop;
    blocks.forEach((block, index) => {
      block.classList.toggle('in-loop', loop !== null && index >= loop.from && index <= loop.to);
    });
  }

  function trackGesture(event: PointerEvent): void {
    if (gesture?.pointer !== event.pointerId) return;
    const distance = Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y);
    if (!gesture.loop && distance < DRAG_THRESHOLD) return;
    const underPointer = barUnderPointer(event);
    gesture.loop = {
      from: Math.min(gesture.pressedBar, underPointer),
      to: Math.max(gesture.pressedBar, underPointer),
    };
    drawLoop();
  }

  function endGesture(): void {
    gesture = null;
    drawLoop();
  }

  element.addEventListener('pointerdown', (event) => {
    // Mientras dura un gesto, los demás dedos no cuentan.
    if (event.button !== 0 || (gesture && gesture.pointer !== event.pointerId)) return;
    element.setPointerCapture(event.pointerId);
    gesture = {
      pointer: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      pressedBar: barUnderPointer(event),
    };
  });
  element.addEventListener('pointermove', trackGesture);
  element.addEventListener('pointerup', (event) => {
    trackGesture(event);
    if (gesture?.pointer !== event.pointerId) return;
    const { pressedBar, loop } = gesture;
    endGesture();
    if (loop) setLoop(loop.from, loop.to);
    else seek(pressedBar);
  });
  // La captura se pierde, por ejemplo, si el minimapa se oculta a mitad del gesto.
  for (const kind of ['pointercancel', 'lostpointercapture'] as const) {
    element.addEventListener(kind, ({ pointerId }) => {
      if (gesture?.pointer === pointerId) endGesture();
    });
  }
  element.addEventListener('keydown', ({ key }) => {
    if (key === 'ArrowLeft') seek(barBeforeCurrent());
    if (key === 'ArrowRight' && current < bars.length - 1) seek(current + 1);
  });

  return {
    element,
    show(boundaries, events) {
      bars = summarizeBars(boundaries, events);
      total = boundaries.at(-1) ?? 0;
      current = -1;
      element.setAttribute('aria-valuemax', String(bars.length));
      drawing.setAttribute('viewBox', `0 0 ${total} 1`);
      blocks = bars.map(({ start, duration, level }) => {
        const block = document.createElementNS(SVG, 'rect');
        const height = Math.max(level, MIN_HEIGHT);
        // El hueco de la derecha separa los bloques.
        const attributes = { x: start, y: 1 - height, width: duration * 0.92, height: height };
        for (const [name, value] of Object.entries(attributes)) block.setAttribute(name, String(value));
        return block;
      });
      drawing.replaceChildren(...blocks);
      endGesture();
    },
    advance(seconds, text) {
      const progress = `${total === 0 ? 0 : (seconds / total) * 100}%`;
      if (element.style.getPropertyValue('--progress') !== progress) element.style.setProperty('--progress', progress);
      if (element.getAttribute('aria-valuetext') !== text) element.setAttribute('aria-valuetext', text);

      const next = barAt(seconds);
      if (next === current) return;
      current = next;
      element.setAttribute('aria-valuenow', String(current + 1));
      blocks.forEach((block, index) => {
        block.classList.toggle('past', index < current);
        block.classList.toggle('current', index === current);
      });
    },
    showLoop(loop) {
      markedLoop = loop;
      drawLoop();
    },
  };
}
