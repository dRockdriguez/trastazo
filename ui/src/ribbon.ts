import { BufferAttribute, BufferGeometry, Mesh, type MeshLambertMaterial } from 'three';
import type { TailPoint } from './technique-shapes';

/** Los tramos que caben en una cinta. Una carretera entera ondulando no llega a tantos. */
const SEGMENTS = 256;
/** Cada punto son dos vértices, uno a cada lado. */
const VERTICES = (SEGMENTS + 1) * 2;

/** Una estela con forma: una cinta tumbada cuya geometría se reescribe en cada fotograma, sin crear otra. */
export type Ribbon = Mesh<BufferGeometry, MeshLambertMaterial>;

export function createRibbon(): Ribbon {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(VERTICES * 3), 3));
  // Todas miran hacia arriba, como la cara de una estela recta, y reciben la misma luz.
  const normals = new Float32Array(VERTICES * 3);
  for (let vertex = 0; vertex < VERTICES; vertex++) normals[vertex * 3 + 1] = 1;
  geometry.setAttribute('normal', new BufferAttribute(normals, 3));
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

/** Pasa la cinta por los puntos, a la altura `y` de su cuerda. `zOf` da la distancia a la que se ve un instante. */
export function shapeRibbon(
  { geometry }: Ribbon,
  points: TailPoint[],
  y: number,
  width: number,
  zOf: (time: number) => number,
): void {
  const positions = geometry.getAttribute('position') as BufferAttribute;
  const used = Math.min(points.length, SEGMENTS + 1);
  for (let i = 0; i < used; i++) {
    const { time, x, rise } = points[i]!;
    const z = zOf(time);
    positions.setXYZ(i * 2, x - width / 2, y + rise, z);
    positions.setXYZ(i * 2 + 1, x + width / 2, y + rise, z);
  }
  positions.needsUpdate = true;
  geometry.setDrawRange(0, Math.max(used - 1, 0) * 6);
}
