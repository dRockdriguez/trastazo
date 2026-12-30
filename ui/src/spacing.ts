/** Lo que mide la carretera, en unidades de la escena. No cambia con la separación. */
export const ROAD_LENGTH = 60;

/** Cuánto avanza una nota en un segundo con la separación al 100 %. */
const UNITS_PER_SECOND = 15;

/** Las notas que dicen dónde va la mano son las de los próximos segundos, se vean o no. */
export const HAND_SECONDS = 3;

/** Con cuánta antelación aparece una nota al fondo de la carretera. `separation` va de 1 a 2. */
export function visibleSeconds(separation: number): number {
  return ROAD_LENGTH / distanceTo(1, separation);
}

/** A qué distancia de la línea se dibuja lo que llega dentro de esos segundos. */
export function distanceTo(seconds: number, separation: number): number {
  return seconds * UNITS_PER_SECOND * separation;
}
