import type { VisibleNote } from './scene';
import type { Techniques } from './score-reader';

/** Lo que sube la estela por cada tono que se estira, en unidades de la escena. */
const RISE_PER_TONE = 0.8;
const MAX_TONES = 3;
const QUARTER_TONES_PER_TONE = 4;
/** Lo que dura una onda del vibrato, en segundos, y lo que se aparta de la cuerda. */
const WAVE_PERIOD = 0.15;
const WAVE = 0.08;
const WIDE_WAVE = 0.16;
/** Cada cuánto se toma un punto donde la estela se curva, en segundos desde el inicio de la nota. */
const STEP = WAVE_PERIOD / 8;
/** Absorbe los errores de redondeo al comparar instantes. */
const TIME_MARGIN = 1e-6;

/** El tamaño de la cifra en la línea, lo que crece por cada unidad de distancia y su tope. */
const LABEL_SIZE = 0.6;
const LABEL_GROWTH = 0.03;
const MAX_LABEL_SIZE = 1.8;

/** La cifra crece al alejarse para que se lea antes de llegar, aunque menos de lo que la perspectiva la encoge. */
export function labelSize(distance: number): number {
  return Math.min(LABEL_SIZE + LABEL_GROWTH * distance, MAX_LABEL_SIZE);
}

/** Un punto de una estela con forma. */
export interface TailPoint {
  /** Segundos hasta que pasa por la línea. */
  time: number;
  /** Posición a lo ancho del mástil: el traste n va de n − 1 a n. */
  x: number;
  /** Altura sobre su cuerda, en unidades de la escena. */
  rise: number;
}

type Bend = NonNullable<Techniques['bend']>;
type Vibrato = NonNullable<Techniques['vibrato']>;

/**
 * El trozo de estela que queda por pasar, hasta `until` segundos de la línea. `openX` es donde se dibuja una
 * cuerda al aire.
 */
export function tailPoints(note: VisibleNote, openX: number, until = Infinity): TailPoint[] {
  const { elapsed, tail } = note;
  const { bend = [], vibrato = [] } = note.techniques ?? {};
  const from = Math.max(elapsed, 0);
  const to = Math.min(from + tail, elapsed + until);
  const { slideTo } = note.techniques ?? {};
  const points = instants(bend, vibrato, from, to, slideTo ? [slideTo.from, slideTo.at] : []);

  return points.flatMap((instant) => {
    const point = (quarterTones: number): TailPoint => ({
      time: instant - elapsed,
      x: xAt(note, instant, openX),
      rise: riseOf(quarterTones) + waveAt(vibrato, instant),
    });
    const value = valueAt(bend, instant);
    // En un salto de altura hay dos puntos en el mismo instante: el de antes y el de después.
    const before = bend.find(({ at }) => Math.abs(at - instant) <= TIME_MARGIN)?.value ?? value;
    // Con el salto ya en la línea, de la altura de antes no queda nada por pasar.
    const jumpsAhead = before !== value && instant - elapsed > TIME_MARGIN;
    return jumpsAhead ? [point(before), point(value)] : [point(value)];
  });
}

/** Dónde va la estela a lo ancho en ese instante: en su traste o, con un slide, camino del de destino. */
function xAt(note: VisibleNote, instant: number, openX: number): number {
  const xOf = (fret: number) => (fret === 0 ? openX : fret - 0.5);
  const { slideTo } = note.techniques ?? {};
  const start = xOf(note.fret);
  if (!slideTo) return start;
  const length = slideTo.at - slideTo.from;
  const progress = length > 0 ? Math.min(Math.max((instant - slideTo.from) / length, 0), 1) : 1;
  return start + (xOf(slideTo.fret) - start) * progress;
}

/** Los instantes de la nota en los que hay un punto: los extremos, los de la partitura y los de las curvas. */
function instants(bend: Bend, vibrato: Vibrato, from: number, to: number, others: number[]): number[] {
  const curves = [
    ...vibrato,
    ...bend.slice(1).flatMap(({ at, value }, i) => (value === bend[i]!.value ? [] : [{ from: bend[i]!.at, to: at }])),
  ];
  const found = [from, to, ...others, ...bend.map(({ at }) => at), ...vibrato.flatMap((span) => [span.from, span.to])];
  for (const curve of curves) {
    const end = Math.min(curve.to, to);
    // Los pasos se cuentan desde el inicio de la nota para que la onda no resbale.
    for (let step = Math.ceil(Math.max(curve.from, from) / STEP); step * STEP < end - TIME_MARGIN; step++) found.push(step * STEP);
  }
  return found
    .filter((instant) => instant >= from && instant <= to)
    .sort((a, b) => a - b)
    .filter((instant, index, sorted) => index === 0 || instant - sorted[index - 1]! > TIME_MARGIN);
}

/**
 * Lo que el vibrato aparta la estela en ese instante. Solo está en la cuerda donde empieza o acaba de ondular: una
 * ligadura con vibrato a los dos lados no corta la onda.
 */
function waveAt(vibrato: Vibrato, instant: number): number {
  const before = vibrato.some(({ from, to }) => instant > from + TIME_MARGIN && instant <= to + TIME_MARGIN);
  const after = vibrato.find(({ from, to }) => instant >= from - TIME_MARGIN && instant < to - TIME_MARGIN);
  if (!before || !after) return 0;
  return (after.wide ? WIDE_WAVE : WAVE) * Math.sin((2 * Math.PI * instant) / WAVE_PERIOD);
}

/** Cuánto está estirada la cuerda, en cuartos de tono, suavizando la subida entre dos puntos. */
function valueAt(bend: Bend, instant: number): number {
  const next = bend.findIndex(({ at }) => at > instant);
  if (next === -1) return bend.at(-1)?.value ?? 0;
  if (next === 0) return bend[0]!.value;
  const previous = bend[next - 1]!;
  const progress = (instant - previous.at) / (bend[next]!.at - previous.at);
  const smooth = progress * progress * (3 - 2 * progress);
  return previous.value + (bend[next]!.value - previous.value) * smooth;
}

function riseOf(quarterTones: number): number {
  return Math.min(quarterTones / QUARTER_TONES_PER_TONE, MAX_TONES) * RISE_PER_TONE;
}

/** Cuánto se estira, escrito en un punto de la estela. */
export interface TailLabel extends TailPoint {
  text: string;
}

const FRACTIONS = ['', '¼', '½', '¾'];

/** Uno por cada altura máxima del bending. El que ya pasó la línea se queda en ella mientras suena la nota. */
export function tailLabels(note: VisibleNote, openX: number): TailLabel[] {
  const { bend = [] } = note.techniques ?? {};
  return peaks(bend).map(({ at, value }) => ({
    text: `${Math.floor(value / QUARTER_TONES_PER_TONE) || ''}${FRACTIONS[value % QUARTER_TONES_PER_TONE]}`,
    time: Math.max(at - note.elapsed, 0),
    x: xAt(note, Math.max(at, note.elapsed), openX),
    rise: riseOf(value),
  }));
}

/** El primer punto de cada tramo más alto que los de antes y después. */
function peaks(bend: Bend): Bend {
  const changes = bend.filter(({ value }, index) => value !== bend[index - 1]?.value);
  return changes.filter(
    ({ value }, index) => value > (changes[index - 1]?.value ?? 0) && value > (changes[index + 1]?.value ?? 0),
  );
}

/** Lo que mide la cabeza de una nota que no se pica y la fuerza de la estela con palm mute. */
const UNPICKED_SCALE = 0.7;
const MUTED_TAIL_OPACITY = 0.35;

/** Cómo se dibuja la nota en la línea. */
export interface HeadShape {
  /** El rombo es de los armónicos. */
  shape: 'square' | 'diamond';
  /** Sobre el tamaño de una nota normal. */
  scale: number;
  /** Lo que se escribe junto a ella. */
  marks: string[];
  /** Sobre la opacidad de una estela normal. */
  tailOpacity: number;
}

export function headShape(note: VisibleNote): HeadShape {
  const { bend, touch, palmMute, harmonic } = note.techniques ?? {};
  const marks: string[] = [];
  // Previo: se ataca con la cuerda ya estirada.
  if (bend && bend[0]!.at <= TIME_MARGIN && bend[0]!.value > 0) marks.push('↑');
  if (touch) marks.push(touch);
  if (palmMute) marks.push('PM');
  return {
    shape: harmonic ? 'diamond' : 'square',
    scale: touch ? UNPICKED_SCALE : 1,
    marks,
    tailOpacity: palmMute ? MUTED_TAIL_OPACITY : 1,
  };
}

/** Lo que mide un trazo de un slide sin destino, y lo que se separa del centro de la nota. */
const STROKE_WIDTH = 0.5;
const STROKE_HEIGHT = 0.4;
const STROKE_GAP = 0.45;

/** El trazo en diagonal de un slide sin destino, de cara a la cámara. */
export interface SlideStroke {
  /** Segundos hasta que pasa por la línea. */
  time: number;
  /** Los extremos, en el sentido del slide: `x` como en la estela e `y` sobre su cuerda. */
  from: { x: number; y: number };
  to: { x: number; y: number };
}

/** El de entrada llega a la nota y el de salida parte de ella cuando acaba. Bajar es ir hacia la cejuela. */
export function slideStrokes(note: VisibleNote, openX: number): SlideStroke[] {
  const { slideIn, slideOut } = note.techniques ?? {};
  const { elapsed, tail } = note;
  const x = xAt(note, 0, openX);
  /** El extremo junto a la nota y el de fuera, a la izquierda y abajo (-1) o a la derecha y arriba (1). */
  const ends = (side: number) => ({
    near: { x: x + side * STROKE_GAP, y: 0 },
    far: { x: x + side * (STROKE_GAP + STROKE_WIDTH), y: side * STROKE_HEIGHT },
  });
  const strokes: SlideStroke[] = [];
  if (slideIn) {
    const { near, far } = ends(slideIn === 'below' ? -1 : 1);
    strokes.push({ time: Math.max(-elapsed, 0), from: far, to: near });
  }
  if (slideOut) {
    const { near, far } = ends(slideOut === 'down' ? -1 : 1);
    strokes.push({ time: Math.max(elapsed, 0) + tail - elapsed, from: near, to: far });
  }
  return strokes;
}
