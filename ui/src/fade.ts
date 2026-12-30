/** Como mucho, la de las que vienen detrás de la próxima, para que esa destaque. */
const NEAREST_OPACITY = 0.95;
const FARTHEST_OPACITY = 0.12;
/** Pocos valores distintos, para poder compartir los materiales entre notas. */
const STEPS = 20;

/** El suelo se pinta antes que las notas, para que se vea a través de las lejanas. */
export const FLOOR_ORDER = -1000;
/** Las rayas de compás, encima del suelo y debajo de las notas. */
export const BAR_LINE_ORDER = FLOOR_ORDER + 1;

/** Una nota o un golpe a la vista. */
interface Upcoming {
  timeLeft: number;
  next: boolean;
}

/** De 0 a 1. `visibleSeconds` es la antelación con que aparecen las notas. Las lejanas se transparentan para no tapar ni distraer de la próxima. */
export function opacityAt(item: Upcoming, visibleSeconds: number): number {
  if (isFullyLit(item)) return 1;
  const distance = distanceRatio(item, visibleSeconds);
  const opacity = NEAREST_OPACITY - (NEAREST_OPACITY - FARTHEST_OPACITY) * distance ** 0.7;
  return Math.round(opacity * STEPS) / STEPS;
}

/** La fuerza del halo, de 0 a 1. */
export function glowAt(item: Upcoming, visibleSeconds: number): number {
  if (isFullyLit(item)) return 1;
  return 0.5 * (1 - distanceRatio(item, visibleSeconds)) * opacityAt(item, visibleSeconds);
}

/** Lo próximo que hay que tocar y lo que ya suena. */
function isFullyLit({ timeLeft, next }: Upcoming): boolean {
  return next || timeLeft <= 0;
}

/** 0 es la línea y 1, el fondo. */
function distanceRatio({ timeLeft }: Upcoming, visibleSeconds: number): number {
  return Math.min(timeLeft / visibleSeconds, 1);
}
