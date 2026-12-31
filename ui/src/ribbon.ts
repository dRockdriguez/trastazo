import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial } from 'three';
import type { TailPoint } from './technique-shapes';

/** Los tramos que caben en una cinta. Una carretera entera ondulando no llega a tantos. */
const SEGMENTS = 256;
/** Cada punto son dos vértices, uno a cada lado. */
const VERTICES = (SEGMENTS + 1) * 2;

/** Una estela con forma: una cinta tumbada cuya geometría se reescribe en cada fotograma, sin crear otra. */
export type Ribbon = Mesh<BufferGeometry, MeshBasicMaterial>;

/** Lo que las luces de la escena aclaran la cara de arriba de una estela recta. */
const LIT = 1.11;

/**
 * Sin luces y por las dos caras: al bajar hacia el fondo, la cinta enseña la de abajo, que no puede desaparecer ni
 * oscurecerse.
 */
export function createRibbonMaterial(color: string, opacity: number): MeshBasicMaterial {
  const material = new MeshBasicMaterial({ color, transparent: true, opacity, side: DoubleSide });
  material.color.multiplyScalar(LIT);
  return material;
}

export function createRibbon(): Ribbon {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(VERTICES * 3), 3));
  const indices = Array.from({ length: SEGMENTS }, (_, segment) => {
    const left = segment * 2;
    return [left, left + 1, left + 3, left, left + 3, left + 2];
  }).flat();
  geometry.setIndex(indices);
  const ribbon: Ribbon = new Mesh(geometry);
  // Los vértices cambian sin recalcular la caja que la envuelve.
  ribbon.frustumCulled = false;
  return ribbon;
}

/** Lo que se ve el velo de un bending, sobre la opacidad de su nota. */
const CURTAIN_OPACITY = 0.45;

/** Como el de la cinta, pero deja ver las cuerdas y las notas de detrás. */
export function createCurtainMaterial(color: string, opacity: number): MeshBasicMaterial {
  const material = createRibbonMaterial(color, CURTAIN_OPACITY * opacity);
  material.depthWrite = false;
  return material;
}

/** Pasa la cinta por los puntos, a la altura `y` de su cuerda. `zOf` da la distancia a la que se ve un instante. */
export function shapeRibbon(
  ribbon: Ribbon,
  points: TailPoint[],
  y: number,
  width: number,
  zOf: (time: number) => number,
): void {
  writeStrip(ribbon, points, zOf, ({ x, rise }) => [
    [x - width / 2, y + rise],
    [x + width / 2, y + rise],
  ]);
}

/** El velo de un bending: de pie, desde su cuerda hasta la cinta. */
export function shapeCurtain(curtain: Ribbon, points: TailPoint[], y: number, zOf: (time: number) => number): void {
  writeStrip(curtain, points, zOf, ({ x, rise }) => [
    [x, y],
    [x, y + rise],
  ]);
}

type Side = [x: number, y: number];

/** Dos vértices por punto, a la distancia de su instante. */
function writeStrip(
  { geometry }: Ribbon,
  points: TailPoint[],
  zOf: (time: number) => number,
  sidesOf: (point: TailPoint) => [Side, Side],
): void {
  const positions = geometry.getAttribute('position') as BufferAttribute;
  const used = Math.min(points.length, SEGMENTS + 1);
  for (let i = 0; i < used; i++) {
    const z = zOf(points[i]!.time);
    sidesOf(points[i]!).forEach(([x, y], side) => positions.setXYZ(i * 2 + side, x, y, z));
  }
  positions.needsUpdate = true;
  geometry.setDrawRange(0, Math.max(used - 1, 0) * 6);
}
