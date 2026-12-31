import { PerspectiveCamera, Raycaster, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createCurtainMaterial, createRibbon, createRibbonMaterial, shapeCurtain, shapeRibbon } from '../src/ribbon';
import { createScene, stringLevel } from '../src/scene';
import { tailPoints } from '../src/technique-shapes';
import type { NoteEvent } from '../src/timeline';

type Techniques = NonNullable<NoteEvent['techniques']>;

const CENTER = 6;

/** Los tramos de la cinta de una nota que la cámara de la autopista no llega a ver, de `total`. */
function hiddenSegments(string: number, techniques: Techniques, secondsAway: number, duration = 1) {
  const event: NoteEvent = { start: 4, duration, string, fret: 7, dead: false, key: 57, unpicked: false, techniques };
  const note = createScene([event], 6).at(4 - secondsAway, false, 4)[0]!;
  const points = tailPoints(note, CENTER);
  const ribbon = createRibbon();
  ribbon.material = createRibbonMaterial('#ff9230', 1);
  const y = 0.55 + stringLevel(string, 6, false) * 0.62;
  shapeRibbon(ribbon, points, y, 0.3, (time) => -time * 22.5);
  ribbon.geometry.computeBoundingSphere();

  const camera = new PerspectiveCamera();
  camera.position.set(CENTER + 1.4, 2.4 + 6.3 * 0.62, 6.3);
  const positions = ribbon.geometry.getAttribute('position');
  const vertex = (index: number) => new Vector3().fromBufferAttribute(positions, index);
  let hidden = 0;
  for (let segment = 0; segment < points.length - 1; segment++) {
    const first = segment * 2;
    // El centro de uno de los dos triángulos del tramo.
    const target = vertex(first).add(vertex(first + 1)).add(vertex(first + 3)).divideScalar(3);
    const ray = new Raycaster(camera.position, target.clone().sub(camera.position).normalize());
    const distance = camera.position.distanceTo(target);
    if (!ray.intersectObject(ribbon).some((hit) => Math.abs(hit.distance - distance) < 0.001)) hidden++;
  }
  return { hidden, total: points.length - 1 };
}

describe('La cinta de la estela se ve entera, suba o baje', () => {
  const bendAndRelease = { bend: [{ at: 0, value: 0 }, { at: 0.5, value: 4 }, { at: 1, value: 0 }] };
  const vibrato = (wide: boolean) => ({ vibrato: [{ from: 0, to: 1, wide }] });
  const release = { bend: [{ at: 0, value: 8 }, { at: 0.125, value: 0 }] };

  it.each([
    { testCase: 'bending y vuelta en la 6.ª a 1 s', string: 6, techniques: bendAndRelease, secondsAway: 1 },
    { testCase: 'vibrato a 2 s', string: 3, techniques: vibrato(false), secondsAway: 2 },
    { testCase: 'vibrato amplio en la 2.ª cuerda, en la línea', string: 2, techniques: vibrato(true), secondsAway: 0 },
    { testCase: 'suelta de dos tonos en 0,125 s', string: 4, techniques: release, secondsAway: 0 },
  ])('$testCase', ({ string, techniques, secondsAway }) => {
    const { hidden, total } = hiddenSegments(string, techniques, secondsAway);

    expect(total).toBeGreaterThan(1);
    expect(hidden).toBe(0);
  });
});

describe('El velo bajo un bending, que enseña cuánto sube', () => {
  const points = [
    { time: 0, x: 6.5, rise: 0 },
    { time: 1, x: 6.5, rise: 0.8 },
  ];

  it('va de la cuerda a la cinta en cada punto', () => {
    const curtain = createRibbon();
    shapeCurtain(curtain, points, 1, (time) => -time * 10);
    const positions = curtain.geometry.getAttribute('position');
    const vertices = [0, 1, 2, 3].map((i) => [positions.getX(i), positions.getY(i), positions.getZ(i)]);

    expect(vertices.flat()).toEqual([6.5, 1, -0, 6.5, 1, 0, 6.5, 1, -10, 6.5, 1.8, -10].map((value) => expect.closeTo(value, 6)));
    expect(curtain.geometry.drawRange.count).toBe(6);
  });

  it('es translúcido y no tapa lo que hay detrás', () => {
    const material = createCurtainMaterial('#ff9230', 1);

    expect(material.opacity).toBeLessThan(0.5);
    expect(material.depthWrite).toBe(false);
    expect(material.side).toBe(createRibbonMaterial('#ff9230', 1).side);
  });
});
