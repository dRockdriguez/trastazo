import type { Mesh, MeshBasicMaterial, Scene } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { createHighway } from '../src/highway';
import { createScene } from '../src/scene';

/** La última escena que se ha mandado pintar. jsdom no tiene WebGL, así que se mira dónde queda cada cosa. */
const rendered = vi.hoisted(() => ({ scene: null as unknown }));

vi.mock('three', async (importOriginal) => ({
  ...(await importOriginal<typeof import('three')>()),
  WebGLRenderer: class {
    setPixelRatio() {}
    setSize() {}
    render(scene: unknown) {
      rendered.scene = scene;
    }
  },
}));

const writtenOn = new WeakMap<object, string>();

function stubCanvas(): void {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    const brush = {
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
      fillText: (text: string) => writtenOn.set(this, text),
    };
    return new Proxy(brush, { get: (target, key) => Reflect.get(target, key) ?? (() => {}), set: () => true }) as never;
  });
}

function visibleMeshes(): Mesh[] {
  const meshes: Mesh[] = [];
  (rendered.scene as Scene).traverseVisible((object) => {
    if ('isMesh' in object) meshes.push(object as Mesh);
  });
  return meshes;
}

const textOf = (mesh: Mesh) => writtenOn.get((mesh.material as MeshBasicMaterial).map?.image as object);
const front = (mesh: Mesh) => mesh.position.z + mesh.scale.z / 2;

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('Hueco tras una nota al aire: su número queda por delante de la cuerda que aún suena', () => {
  stubCanvas();
  const events = [
    { start: 1, duration: 1, string: 3, fret: 0, dead: false },
    { start: 2, duration: 0.25, string: 3, fret: 5, dead: false },
  ];
  const notes = createScene(events, 6).at(1.5, false);
  createHighway(document.createElement('div')).draw({
    kind: 'strings',
    notes,
    barBoundaries: [],
    stringCount: 6,
    lowOnTop: false,
  });

  const onString = visibleMeshes().filter(({ position }) => position.z > -1);
  const openString = onString.find(({ scale }) => scale.x === 40 && scale.z === 0.16)!;
  const slotText = onString.find((mesh) => textOf(mesh) === '5' && mesh.position.y > 0.2 && mesh.position.y === openString.position.y)!;
  expect(slotText.position.z).toBeGreaterThan(front(openString));
});
