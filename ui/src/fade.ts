import { VISIBLE_SECONDS } from './scene';

/** Hasta esta distancia las notas se ven enteras: son las que hay que tocar ya. */
const OPAQUE_SECONDS = 0.6;
const FARTHEST_OPACITY = 0.12;
/** Pocos valores distintos, para poder compartir los materiales entre notas. */
const STEPS = 20;

/** El suelo se pinta antes que las notas, para que se vea a través de las lejanas. */
export const FLOOR_ORDER = -1000;
/** Las rayas de compás, encima del suelo y debajo de las notas. */
export const BAR_LINE_ORDER = FLOOR_ORDER + 1;

/** De 0 a 1. Las notas lejanas se transparentan para no tapar ni distraer de las próximas. */
export function opacityAt(timeLeft: number): number {
  const distance = Math.min(Math.max((timeLeft - OPAQUE_SECONDS) / (VISIBLE_SECONDS - OPAQUE_SECONDS), 0), 1);
  const opacity = 1 - (1 - FARTHEST_OPACITY) * distance ** 0.7;
  return toStep(opacity);
}

export function toStep(opacity: number): number {
  return Math.round(opacity * STEPS) / STEPS;
}
