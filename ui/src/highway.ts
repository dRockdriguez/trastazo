import {
  AmbientLight,
  BoxGeometry,
  Color,
  DirectionalLight,
  EdgesGeometry,
  Fog,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  WebGLRenderer,
} from 'three';
import type { VisibleHit } from './drum-scene';
import { createDrumStage } from './drum-stage';
import { createPool } from './pool';
import {
  stringLevel,
  stringColor,
  stringsInUse,
  VISIBLE_SECONDS,
  FRETS,
  handZone,
  slotsIn,
  showsOwnText,
  type VisibleNote,
} from './scene';
import { BAR_LINE_ORDER, opacityAt, toStep } from './fade';
import {
  HORIZON_COLOR,
  createBackdrop,
  createGlow,
  createFretboard,
  createPlate,
  createLabel,
  fitBackdrop,
  drawStringGlow,
  drawNoteGlow,
  drawSlot,
} from './stage';

export type View = StringsView | DrumsView;

export interface StringsView {
  kind: 'strings';
  notes: VisibleNote[];
  /** Segundos que faltan para cada inicio o final de compás a la vista. */
  barBoundaries: number[];
  stringCount: number;
  lowOnTop: boolean;
}

export interface DrumsView {
  kind: 'drums';
  hits: VisibleHit[];
  /** Segundos que faltan para cada inicio o final de compás a la vista. */
  barBoundaries: number[];
}

export interface Highway {
  draw(view: View): void;
  destroy(): void;
}

/** El navegador no puede dibujar en 3D. */
export class No3DError extends Error {
  override name = 'No3DError';
}

// Medidas de la escena. Un traste mide 1 de ancho; la línea está en z = 0 y el fondo, en z negativa.
const VISIBLE_FRETS = 12;
const NOTE_WIDTH = 0.86;
const NOTE_HEIGHT = 0.46;
const TEXT_SIZE = 0.5;
/** Por delante de las notas que están en la línea: una cuerda al aire que aún suena taparía el hueco. */
const SLOT_Z = 0.11;
/** Más ancho que la ventana: una cuerda al aire se toca sin pisar ningún traste. */
const OPEN_STRING_WIDTH = 40;
const WHITE = new Color(0xffffff);
/** Cuánto se separan en la carretera dos notas seguidas. */
const UNITS_PER_SECOND = 15;
const STRING_SPACING = 0.62;
const FIRST_STRING_Y = 0.55;
const FAR_Z = -VISIBLE_SECONDS * UNITS_PER_SECOND;
// Las notas se pintan de lejos a cerca, y en cada una, el frente y después el número.
const FACE_ORDER = 0.001;
const TEXT_ORDER = 0.002;

/** Solo pinta lo que dice la escena: no decide qué notas se ven ni dónde. */
export function createHighway(container: HTMLElement): Highway {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { antialias: true });
  if (!gl) throw new No3DError('El navegador no ofrece WebGL 2');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'Autopista de notas');
  container.append(canvas);

  const renderer = new WebGLRenderer({ canvas: canvas, context: gl, antialias: true });
  const scene = new Scene();
  const backdrop = createBackdrop();
  scene.background = backdrop;
  scene.fog = new Fog(HORIZON_COLOR, 16, 8 - FAR_Z);
  scene.add(new AmbientLight(0xffffff, 2));
  const light = new DirectionalLight(0xffffff, 2);
  light.position.set(-2, 6, 5);
  const fretboard = createFretboard(FAR_Z);
  /** Todo lo de guitarra y bajo. Se oculta entero al ver la batería. */
  const stringStage = new Group();
  stringStage.add(fretboard.object);
  scene.add(light, stringStage);

  const camera = new PerspectiveCamera(50, 16 / 9, 0.1, 100);
  let center = 5;
  let lastTime = performance.now();
  /** Cuánto brilla cada cuerda, de 0 a 1. Cambia poco a poco para que no parpadeen. */
  const glows = new Map<number, number>();

  const box = new BoxGeometry(1, 1, 1);
  const edges = new EdgesGeometry(box);
  const plane = new PlaneGeometry(1, 1);
  const materials = new Map<string, MeshLambertMaterial>();
  const labels = new Map<string, MeshBasicMaterial>();
  const groupMaterials = new Map<number, LineBasicMaterial>();
  const plates = new Map<string, MeshBasicMaterial>();
  const noteGlow = drawNoteGlow();
  const stringGlow = drawStringGlow();
  const slot = drawSlot();

  const strings = createPool(() => new Mesh(box, new MeshBasicMaterial({ transparent: true, fog: false })), stringStage);
  const stringGlows = createPool(() => new Mesh(plane, createGlow(stringGlow)), stringStage);
  const noteGlows = createPool(() => new Mesh(plane, createGlow(noteGlow)), stringStage);
  const slots = createPool(() => new Mesh(plane, createGlow(slot)), stringStage);
  const faces = createPool(() => new Mesh(plane), stringStage);
  const barMaterial = new MeshBasicMaterial({ color: 0xe6f7ff, transparent: true, opacity: 0.85 });
  const barLines = createPool(() => new Mesh(box, barMaterial), stringStage);
  const heads = createPool(() => new Mesh(box), stringStage);
  const tails = createPool(() => new Mesh(box), stringStage);
  const feet = createPool(() => new Mesh(box), stringStage);
  const texts = createPool(() => new Mesh(plane), stringStage);
  const groups = createPool(() => new LineSegments(edges), stringStage);

  const notePools = [heads, faces, noteGlows, slots, tails, feet, texts, groups];

  const drumStage = createDrumStage(UNITS_PER_SECOND, noteGlow);
  scene.add(drumStage.object);

  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();

  function resize(): void {
    const { clientWidth: width, clientHeight: height } = container;
    if (width === 0 || height === 0) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    fitBackdrop(backdrop, camera.aspect);
  }

  function materialFor(color: string, opacity: number): MeshLambertMaterial {
    const cacheKey = `${color} ${opacity}`;
    let material = materials.get(cacheKey);
    if (!material) {
      material = new MeshLambertMaterial({ color, transparent: true, opacity });
      materials.set(cacheKey, material);
    }
    return material;
  }

  function faintMaterial(color: string): MeshLambertMaterial {
    const cacheKey = `${color} faint`;
    let material = materials.get(cacheKey);
    if (!material) {
      material = new MeshLambertMaterial({ color, transparent: true, opacity: 0.22, depthWrite: false });
      materials.set(cacheKey, material);
    }
    return material;
  }

  const plateFor = (color: string, opacity: number) => fadedMaterial(plates, color, opacity, () => createPlate(color));
  const labelFor = (text: string, opacity: number) =>
    fadedMaterial(labels, text, opacity, () => createLabel(text, '#ffffff', '#0b0e17'));

  function groupMaterialFor(opacity: number): LineBasicMaterial {
    let material = groupMaterials.get(opacity);
    if (!material) {
      material = new LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75 * opacity ** 2 });
      groupMaterials.set(opacity, material);
    }
    return material;
  }

  function moveCamera(notes: VisibleNote[], elapsed: number): void {
    const frets = notes.filter(({ open }) => !open).map(({ fret }) => fret);
    if (frets.length > 0) {
      const middle = (Math.min(...frets) + Math.max(...frets)) / 2;
      const target = Math.min(Math.max(middle, VISIBLE_FRETS / 2 - 1), FRETS - VISIBLE_FRETS / 2 + 1);
      center += (target - center) * (1 - Math.exp(-elapsed * 2.5));
    }
    // En ventanas estrechas la cámara se aleja para que quepan los mismos trastes.
    const distance = 6.3 * Math.max(1, 1.6 / camera.aspect);
    // Un poco de lado, para que el mástil no se vea plano.
    camera.position.set(center + 1.4, 2.4 + distance * 0.62, distance);
    camera.lookAt(center + 0.2, 0.3, -5.5);
  }

  function drawStrings(
    notes: VisibleNote[],
    stringCount: number,
    lowOnTop: boolean,
    sceneY: (level: number) => number,
    progress: number,
  ): void {
    const inUse = stringsInUse(notes);
    strings.begin();
    stringGlows.begin();
    for (let string = 1; string <= stringCount; string++) {
      const previous = glows.get(string) ?? 0;
      const glow = previous + ((inUse.has(string) ? 1 : 0) - previous) * progress;
      glows.set(string, glow);
      const color = stringColor(string, stringCount);
      const y = sceneY(stringLevel(string, stringCount, lowOnTop));

      const line = strings.nextItem();
      line.material.color.set(color).lerp(WHITE, 0.35 * glow);
      line.material.opacity = 0.2 + 0.8 * glow;
      line.position.set(FRETS / 2, y, 0);
      const thickness = 0.035 + 0.025 * glow;
      line.scale.set(FRETS + 20, thickness, thickness);

      const glowMesh = stringGlows.nextItem();
      glowMesh.material.color.set(color).multiplyScalar(0.8 * glow);
      glowMesh.position.set(FRETS / 2, y, 0.01);
      glowMesh.scale.set(FRETS + 20, 0.42, 1);
    }
    strings.finish();
    stringGlows.finish();
  }

  function draw(view: View): void {
    const now = performance.now();
    const elapsed = Math.min((now - lastTime) / 1000, 0.1);
    lastTime = now;
    const progress = 1 - Math.exp(-elapsed * 8);

    stringStage.visible = view.kind === 'strings';
    drumStage.object.visible = view.kind === 'drums';
    if (view.kind === 'drums') {
      drumStage.placeCamera(camera);
      drumStage.draw(view.hits, view.barBoundaries, progress);
    } else {
      drawStringView(view, elapsed, progress);
    }
    renderer.render(scene, camera);
  }

  function drawStringView(
    { notes, barBoundaries, stringCount, lowOnTop }: StringsView,
    elapsed: number,
    progress: number,
  ): void {
    moveCamera(notes, elapsed);
    const sceneY = (level: number) => FIRST_STRING_Y + level * STRING_SPACING;
    fretboard.light(handZone(notes), progress);
    fretboard.setHeight(sceneY(0) - 0.3, sceneY(stringCount - 1) + 0.3);
    drawStrings(notes, stringCount, lowOnTop, sceneY, progress);

    barLines.begin();
    for (const timeLeft of barBoundaries) {
      const barLine = barLines.nextItem();
      barLine.renderOrder = BAR_LINE_ORDER;
      barLine.position.set(FRETS / 2, 0.01, -timeLeft * UNITS_PER_SECOND);
      barLine.scale.set(FRETS, 0.02, 0.3);
    }
    barLines.finish();

    for (const pool of notePools) pool.begin();
    const chords = new Map<number, Bounds>();
    for (const note of notes) {
      const x = note.open ? center : note.fret - 0.5;
      const y = sceneY(note.level);
      const z = -Math.max(note.timeLeft, 0) * UNITS_PER_SECOND;
      const width = note.open ? OPEN_STRING_WIDTH : NOTE_WIDTH;
      const height = note.open ? 0.16 : NOTE_HEIGHT;

      const opacity = opacityAt(note.timeLeft);

      const head = heads.nextItem();
      head.material = materialFor(note.color, opacity);
      head.renderOrder = z;
      head.position.set(x, y, z);
      head.scale.set(width, height, 0.16);

      // Se apaga a lo lejos y brilla más al llegar a la línea.
      const proximity = 1 - Math.max(note.timeLeft, 0) / VISIBLE_SECONDS;
      const glowMesh = noteGlows.nextItem();
      glowMesh.material.color.set(note.color).multiplyScalar(note.timeLeft <= 0 ? 1 : 0.5 * proximity * opacity);
      glowMesh.position.set(x, y, z - 0.1);
      glowMesh.scale.set(width * 2.1, height * 3, 1);

      if (!note.open) {
        const face = faces.nextItem();
        face.material = plateFor(note.color, opacity);
        face.renderOrder = z + FACE_ORDER;
        face.position.set(x, y, z + 0.085);
        face.scale.set(width, height, 1);
      }

      // Las notas cercanas se pintan encima de las lejanas; sin esto el número de detrás asoma.
      if (showsOwnText(note)) drawText(note.text, opacity, x, y, z + 0.1, z + TEXT_ORDER);

      if (note.tail > 0) {
        const length = note.tail * UNITS_PER_SECOND;
        const tail = tails.nextItem();
        // La de una cuerda al aire es tan ancha que, opaca, taparía las notas que vienen detrás.
        tail.material = note.open ? faintMaterial(note.color) : materialFor(note.color, opacity);
        tail.renderOrder = z;
        tail.position.set(x, y, z - length / 2);
        tail.scale.set(note.open ? OPEN_STRING_WIDTH : 0.3, note.open ? 0.01 : 0.06, length);
      }
      if (!note.open) {
        const foot = feet.nextItem();
        foot.material = faintMaterial(note.color);
        foot.renderOrder = z;
        foot.position.set(x, y / 2, z);
        foot.scale.set(0.03, y, 0.03);
      }
      // El marco se ciñe a las notas pisadas y solo crece en altura con las cuerdas al aire.
      if (note.group !== null) expand(chords, note.group, x, y, width, z, note.open, opacity);
    }
    for (const { fret, level, color, text, intensity } of slotsIn(notes)) {
      const x = fret - 0.5;
      const y = sceneY(level);
      const marker = slots.nextItem();
      marker.material.color.set(color).multiplyScalar(intensity);
      marker.position.set(x, y, SLOT_Z);
      marker.scale.set(NOTE_WIDTH, NOTE_HEIGHT, 1);
      drawText(text, toStep(intensity), x, y, SLOT_Z + 0.01, TEXT_ORDER);
    }
    for (const bounds of chords.values()) {
      const { bottom, top, z, opacity } = bounds;
      // Un acorde solo con cuerdas al aire no tiene trastes a los que ceñirse.
      const openOnly = bounds.left > bounds.right;
      const left = openOnly ? center - 1 : bounds.left;
      const right = openOnly ? center + 1 : bounds.right;
      const border = groups.nextItem();
      border.material = groupMaterialFor(opacity);
      border.renderOrder = z;
      border.position.set((left + right) / 2, (bottom + top) / 2, z);
      border.scale.set(right - left + 0.3, top - bottom + 0.75, 0.05);
    }
    for (const pool of notePools) pool.finish();
  }

  function drawText(content: string, opacity: number, x: number, y: number, z: number, order: number): void {
    const text = texts.nextItem();
    text.material = labelFor(content, opacity);
    text.position.set(x, y, z);
    text.scale.set(TEXT_SIZE, TEXT_SIZE, 1);
    text.renderOrder = order;
  }

  function destroy(): void {
    observer.disconnect();
    scene.traverse((object) => {
      if (object instanceof Mesh || object instanceof LineSegments) {
        object.geometry.dispose();
        for (const material of [object.material].flat()) {
          if (material instanceof MeshBasicMaterial) material.map?.dispose();
          material.dispose();
        }
      }
    });
    drumStage.destroy();
    for (const material of [...materials.values(), ...groupMaterials.values()]) material.dispose();
    for (const texture of [backdrop, noteGlow, stringGlow, slot]) texture.dispose();
    for (const material of [...labels.values(), ...plates.values()]) {
      material.map?.dispose();
      material.dispose();
    }
    renderer.dispose();
    // Los navegadores solo permiten unos pocos contextos a la vez: hay que devolverlo ya.
    renderer.forceContextLoss();
    canvas.remove();
  }

  return { draw, destroy };
}

/** Guarda un material por opacidad. Los de un mismo dibujo comparten la textura. */
function fadedMaterial(
  cache: Map<string, MeshBasicMaterial>,
  name: string,
  opacity: number,
  create: () => MeshBasicMaterial,
): MeshBasicMaterial {
  const cacheKey = `${name} ${opacity}`;
  let material = cache.get(cacheKey);
  if (!material) {
    const original = cache.get(name) ?? create();
    cache.set(name, original);
    material = original.clone();
    material.transparent = true;
    material.opacity = opacity;
    cache.set(cacheKey, material);
  }
  return material;
}

interface Bounds {
  left: number;
  right: number;
  bottom: number;
  top: number;
  z: number;
  opacity: number;
}

function expand(
  chords: Map<number, Bounds>,
  group: number,
  x: number,
  y: number,
  width: number,
  z: number,
  open: boolean,
  opacity: number,
): void {
  const previous = chords.get(group) ?? { left: Infinity, right: -Infinity, bottom: Infinity, top: -Infinity, z, opacity };
  chords.set(group, {
    left: open ? previous.left : Math.min(previous.left, x - width / 2),
    right: open ? previous.right : Math.max(previous.right, x + width / 2),
    bottom: Math.min(previous.bottom, y),
    top: Math.max(previous.top, y),
    z,
    opacity,
  });
}
