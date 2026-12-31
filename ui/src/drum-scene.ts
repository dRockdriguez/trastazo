import type { DrumPiece, HiHatStroke } from './drums';
import { firstIndexWhere, LEAD_TIME } from './scene';
import type { DrumEvent } from './timeline';

export interface Lane {
  piece: DrumPiece;
  name: string;
  color: string;
}

/** De izquierda a derecha. */
export const LANES: Lane[] = [
  { piece: 'hiHat', name: 'Charles', color: '#ffd92e' },
  { piece: 'crash', name: 'Crash', color: '#3d8bff' },
  { piece: 'snare', name: 'Caja', color: '#ff4d4d' },
  { piece: 'highTom', name: 'Tom agudo', color: '#46d957' },
  { piece: 'midTom', name: 'Tom medio', color: '#b566ff' },
  { piece: 'floorTom', name: 'Tom de suelo', color: '#5cf2f2' },
  { piece: 'ride', name: 'Ride', color: '#ff6ec7' },
];

/** El bombo no tiene carril: cruza toda la carretera. */
export const KICK_COLOR = '#ff9230';

/** El bombo, la caja y los toms, un plato relleno, el charles abierto y el pisado con el pie, que lleva una «P». */
export type HitShape = 'bar' | 'drum' | 'cymbal' | 'openCymbal' | 'pedal';

export interface VisibleHit {
  /** Segundos hasta la línea: 0 es la línea. */
  timeLeft: number;
  piece: DrumPiece;
  /** Índice en `LANES`, o null si es el bombo. */
  lane: number | null;
  color: string;
  shape: HitShape;
  /** Es lo próximo que hay que tocar, solo o con los demás golpes del mismo instante. */
  next: boolean;
}

/** El destello de un golpe acertado, en su sitio de la línea. */
export interface DrumFlash {
  /** Índice en `LANES`, o null si es el bombo. */
  lane: number | null;
  color: string;
  /** Segundos de la página que lleva a la vista. */
  age: number;
}

export interface DrumScene {
  /** Golpes que llegan a la línea en los `visibleSeconds` siguientes a ese segundo de la canción. */
  at(seconds: number, visibleSeconds: number): VisibleHit[];
}

/** Segundos que se perdonan por redondeo, para que un golpe se vea en la línea justo en su instante. */
const ROUNDING_MARGIN = 1e-6;

/** Los eventos van ordenados por su inicio. */
export function createDrumScene(events: DrumEvent[]): DrumScene {
  const hits = events.map(({ start, piece, hiHatStroke }) => ({
    start,
    piece,
    ...placeOf(piece),
    shape: hitShape(piece, hiHatStroke),
  }));

  return {
    at(seconds, visibleSeconds) {
      const visibleHits: VisibleHit[] = [];
      const first = firstIndexWhere(hits, ({ start }) => start >= seconds - ROUNDING_MARGIN);
      const nextStart = hits[first]?.start;
      for (let i = first; i < hits.length; i++) {
        const { start, ...hit } = hits[i]!;
        if (start > seconds + visibleSeconds) break;
        visibleHits.push({ timeLeft: start - seconds, ...hit, next: start === nextStart });
      }
      return visibleHits;
    },
  };
}

/** El pisado cae en el carril del charles. */
export function drumFlash(piece: DrumPiece | 'hiHatPedal', age: number): DrumFlash {
  return { ...placeOf(piece === 'hiHatPedal' ? 'hiHat' : piece), age };
}

/** El carril y el color de una pieza. */
function placeOf(piece: DrumPiece): { lane: number | null; color: string } {
  const lane = piece === 'kick' ? null : LANES.findIndex((lane) => lane.piece === piece);
  return { lane, color: lane === null ? KICK_COLOR : LANES[lane]!.color };
}

/** Los carriles que se tocan enseguida, por su índice en `LANES`. El bombo no enciende ninguno. */
export function lanesInUse(hits: VisibleHit[]): Set<number> {
  return new Set(hits.flatMap(({ timeLeft, lane }) => (lane !== null && timeLeft <= LEAD_TIME ? [lane] : [])));
}

function hitShape(piece: DrumPiece, hiHatStroke: HiHatStroke | null): HitShape {
  if (hiHatStroke === 'open') return 'openCymbal';
  if (hiHatStroke === 'pedal') return 'pedal';
  if (piece === 'kick') return 'bar';
  return piece === 'hiHat' || piece === 'crash' || piece === 'ride' ? 'cymbal' : 'drum';
}
