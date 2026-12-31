import {
  AmbientLight,
  BoxGeometry,
  type BufferGeometry,
  type CanvasTexture,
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
import { createBorderMaterial, createDiamondBody, createDiamondBorder, createNoteBorder } from './border';
import type { DrumFlash, VisibleHit } from './drum-scene';
import { createDrumStage } from './drum-stage';
import { FLASH_SECONDS } from './marks';
import { createPool } from './pool';
import { createCurtainMaterial, createRibbon, createRibbonMaterial, shapeCurtain, shapeRibbon } from './ribbon';
import {
  stringLevel,
  stringColor,
  stringsInUse,
  FRETS,
  handZone,
  type VisibleFlash,
  type VisibleNote,
} from './scene';
import { BAR_LINE_ORDER, glowAt, opacityAt } from './fade';
import { distanceTo, ROAD_LENGTH, visibleSeconds } from './spacing';
import {
  HORIZON_COLOR,
  createBackdrop,
  createGlow,
  createFretboard,
  createPlate,
  createDiamondPlate,
  createLabel,
  fitBackdrop,
  drawStringGlow,
  drawNoteGlow,
  drawSlot,
} from './stage';
import { headShape, labelSize, slideStrokes, tailLabels, tailPoints } from './technique-shapes';

export type View = StringsView | DrumsView;

export interface StringsView {
  kind: 'strings';
  notes: VisibleNote[];
  /** Las notas de los próximos `HAND_SECONDS`, se vean o no. De ellas salen los trastes de la mano y la cámara. */
  upcoming: VisibleNote[];
  /** Los destellos de los cuadrados acertados, sobre la línea. */
  flashes: VisibleFlash[];
  /** Segundos que faltan para cada inicio o final de compás a la vista. */
  barBoundaries: number[];
  /** Cuánto se separan las notas: 1 es el 100 %. */
  separation: number;
  stringCount: number;
  lowOnTop: boolean;
}

export interface DrumsView {
  kind: 'drums';
  hits: VisibleHit[];
  /** Los destellos de los golpes acertados, sobre la línea. */
  flashes: DrumFlash[];
  /** Segundos que faltan para cada inicio o final de compás a la vista. */
  barBoundaries: number[];
  /** Cuánto se separan las notas: 1 es el 100 %. */
  separation: number;
}

export interface Highway {
  /** Donde se pinta. Su dibujo solo se puede copiar justo después de `draw`. */
  canvas: HTMLCanvasElement;
  draw(view: View): void;
  destroy(): void;
}

/** El navegador no puede dibujar en 3D. */
export class No3DError extends Error {
  override name = 'No3DError';
}

// Medidas de la escena. Un traste mide 1 de ancho; la línea está en z = 0 y el fondo, en z negativa.
const VISIBLE_FRETS = 12;
/** Más ancho que la ventana: una cuerda al aire se toca sin pisar ningún traste. */
const OPEN_STRING_WIDTH = 40;
const OPEN_STRING_HEIGHT = 0.16;
const NOTE_WIDTH = 0.86;
const NOTE_HEIGHT = 0.46;
/** El rombo de un armónico, sobre el tamaño de una nota. */
const DIAMOND_WIDTH = NOTE_WIDTH * 1.3;
const DIAMOND_HEIGHT = NOTE_HEIGHT * 1.6;
const TAIL_WIDTH = 0.3;
/** La cuerda sin estirar bajo un bending: algo asoma por los lados de la estela, que mide 0,3. */
const GUIDE_WIDTH = 0.42;
const GUIDE_OPACITY = 0.7;
/** Cuánto se aclara, para que se distinga de la estela, que es de su mismo color. */
const GUIDE_WHITENESS = 0.65;
const MARK_SIZE = 0.46;
const WHITE = new Color(0xffffff);
const STRING_SPACING = 0.62;
const FIRST_STRING_Y = 0.55;
/** Con cuánta antelación se marca en la cuerda el hueco donde caerá una nota. */
const SLOT_LEAD_TIME = 1;
// Las notas se pintan de lejos a cerca, y en cada una, el frente y el borde y después el número.
const FACE_ORDER = 0.001;
const TEXT_ORDER = 0.002;
/** El destello va encima de todo lo que llega a la línea. */
const FLASH_ORDER = 1;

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
  scene.fog = new Fog(HORIZON_COLOR, 16, 8 + ROAD_LENGTH);
  scene.add(new AmbientLight(0xffffff, 2));
  const light = new DirectionalLight(0xffffff, 2);
  light.position.set(-2, 6, 5);
  const fretboard = createFretboard(-ROAD_LENGTH);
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
  const ribbonMaterials = new Map<string, MeshBasicMaterial>();
  const labels = new Map<string, MeshBasicMaterial>();
  const groupMaterials = new Map<number, LineBasicMaterial>();
  const plates = new Map<string, MeshBasicMaterial>();
  const noteGlow = drawNoteGlow();
  const stringGlow = drawStringGlow();
  const slot = drawSlot();
  const borderMaterial = createBorderMaterial();
  const noteBorder = createNoteBorder(NOTE_WIDTH, NOTE_HEIGHT);
  const openStringBorder = createNoteBorder(OPEN_STRING_WIDTH, OPEN_STRING_HEIGHT);
  const diamondBody = createDiamondBody();
  const diamondBorder = createDiamondBorder(DIAMOND_WIDTH, DIAMOND_HEIGHT);
  const diamondPlates = new Map<string, MeshBasicMaterial>();
  const guideColors = new Map<string, string>();

  const strings = createPool(() => new Mesh(box, new MeshBasicMaterial({ transparent: true, fog: false })), stringStage);
  const stringGlows = createPool(() => new Mesh(plane, createGlow(stringGlow)), stringStage);
  const noteGlows = createPool(() => new Mesh(plane, createGlow(noteGlow)), stringStage);
  const slots = createPool(() => new Mesh(plane, createGlow(slot)), stringStage);
  const faces = createPool(() => new Mesh(plane), stringStage);
  const borders = createPool(() => new Mesh(noteBorder, borderMaterial), stringStage);
  const barMaterial = new MeshBasicMaterial({ color: 0xe6f7ff, transparent: true, opacity: 0.85 });
  const barLines = createPool(() => new Mesh(box, barMaterial), stringStage);
  const heads = createPool(() => new Mesh<BufferGeometry>(box), stringStage);
  const tails = createPool(() => new Mesh(box), stringStage);
  const ribbons = createPool(createRibbon, stringStage);
  const strokes = createPool(() => new Mesh(box), stringStage);
  const feet = createPool(() => new Mesh(box), stringStage);
  const texts = createPool(() => new Mesh(plane), stringStage);
  const groups = createPool(() => new LineSegments(edges), stringStage);
  const createFlash = (texture: CanvasTexture) => {
    const mesh = new Mesh(plane, createGlow(texture));
    // Se ve aunque lo tape la siguiente nota.
    mesh.material.depthTest = false;
    mesh.renderOrder = FLASH_ORDER;
    return mesh;
  };
  const flashHalos = createPool(() => createFlash(noteGlow), stringStage);
  const flashOutlines = createPool(() => createFlash(slot), stringStage);

  const notePools = [heads, faces, borders, noteGlows, slots, tails, ribbons, strokes, feet, texts, groups];

  const drumStage = createDrumStage(noteGlow);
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

  function ribbonMaterialFor(color: string, opacity: number, create = createRibbonMaterial): MeshBasicMaterial {
    const cacheKey = `${color} ${opacity} ${create.name}`;
    let material = ribbonMaterials.get(cacheKey);
    if (!material) {
      material = create(color, opacity);
      ribbonMaterials.set(cacheKey, material);
    }
    return material;
  }

  function guideColorOf(color: string): string {
    let guide = guideColors.get(color);
    if (!guide) {
      guide = `#${new Color(color).lerp(WHITE, GUIDE_WHITENESS).getHexString()}`;
      guideColors.set(color, guide);
    }
    return guide;
  }

  function faintMaterial(color: string, opacity: number): MeshLambertMaterial {
    const cacheKey = `${color} ${opacity} faint`;
    let material = materials.get(cacheKey);
    if (!material) {
      material = new MeshLambertMaterial({ color, transparent: true, opacity: 0.22 * opacity, depthWrite: false });
      materials.set(cacheKey, material);
    }
    return material;
  }

  const plateFor = (color: string, opacity: number) => fadedMaterial(plates, color, opacity, () => createPlate(color));
  const diamondPlateFor = (color: string, opacity: number) =>
    fadedMaterial(diamondPlates, color, opacity, () => createDiamondPlate(color));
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
      drumStage.draw(view, progress);
    } else {
      drawStringView(view, elapsed, progress);
    }
    renderer.render(scene, camera);
  }

  /**
   * Para que no se confunda con el halo de cualquier nota en la línea: un halo que empieza al doble de grande
   * y un contorno con la forma de la nota que se abre.
   */
  function drawFlashes(flashes: VisibleFlash[], sceneY: (level: number) => number): void {
    flashHalos.begin();
    flashOutlines.begin();
    for (const { level, color, fret, open, age } of flashes) {
      const x = open ? center : fret - 0.5;
      const y = sceneY(level);
      const width = open ? OPEN_STRING_WIDTH : NOTE_WIDTH;
      const height = open ? OPEN_STRING_HEIGHT : NOTE_HEIGHT;
      const progress = age / FLASH_SECONDS;
      const strength = 1 - progress;

      const halo = flashHalos.nextItem();
      // Sumado sin rebajar, satura: la barra naranja se vuelve amarilla y los cuadrados de un acorde, blancos.
      halo.material.color.set(color).multiplyScalar(strength * (open ? 0.35 : 0.7));
      halo.position.set(x, y, 0.2);
      halo.scale.set(width * 4.2, height * 6, 1);

      const outline = flashOutlines.nextItem();
      outline.material.color.set(color).lerp(WHITE, open ? 0 : 0.3).multiplyScalar(strength);
      outline.position.set(x, y, 0.2);
      // La barra de una cuerda al aire ya cruza la pantalla: solo puede abrirse a lo alto.
      outline.scale.set(
        open ? width : width * (1.35 + 0.9 * progress),
        height * (open ? 3 + 3 * progress : 1.6 + 1.2 * progress),
        1,
      );
    }
    flashHalos.finish();
    flashOutlines.finish();
  }

  /** `order` es la distancia con la que se ordena al pintar: la suya, o la de la nota a la que acompaña. */
  function writeLabel(text: string, x: number, y: number, z: number, size: number, opacity: number, order = z - 0.1): void {
    const label = texts.nextItem();
    label.material = labelFor(text, opacity);
    label.position.set(x, y, z);
    label.scale.set(size, size, 1);
    // Las notas cercanas se pintan encima de las lejanas; sin esto el número de detrás asoma.
    label.renderOrder = order + TEXT_ORDER;
  }

  /** La estela, con su forma si la nota se estira, ondula o desliza, y los trazos de los slides sin destino. */
  function drawTail(note: VisibleNote, y: number, opacity: number, tailOpacity: number, separation: number): void {
    if (note.tail <= 0) return;
    const visible = visibleSeconds(separation);
    const zOf = (time: number) => -distanceTo(time, separation);
    const x = note.open ? center : note.fret - 0.5;
    const z = zOf(Math.max(note.timeLeft, 0));
    const length = distanceTo(note.tail, separation);
    const { bend, vibrato, slideTo } = note.techniques ?? {};
    const strength = opacity * tailOpacity;

    if (bend || vibrato || slideTo) {
      const ribbon = ribbons.nextItem();
      ribbon.material = ribbonMaterialFor(note.color, strength);
      ribbon.renderOrder = z;
      const points = tailPoints(note, center, visible);
      shapeRibbon(ribbon, points, y, TAIL_WIDTH, zOf);
      if (bend) {
        const curtain = ribbons.nextItem();
        curtain.material = ribbonMaterialFor(note.color, strength, createCurtainMaterial);
        curtain.renderOrder = z;
        shapeCurtain(curtain, points, y, zOf);
      }
    } else {
      const tail = tails.nextItem();
      // La de una cuerda al aire es tan ancha que, opaca, taparía las notas que vienen detrás.
      tail.material = note.open ? faintMaterial(note.color, strength) : materialFor(note.color, strength);
      tail.renderOrder = z;
      tail.position.set(x, y, z - length / 2);
      tail.scale.set(note.open ? OPEN_STRING_WIDTH : TAIL_WIDTH, note.open ? 0.01 : 0.06, length);
    }
    // La cuerda por donde iría sin estirar, para ver cuánto sube.
    if (bend) {
      const guide = tails.nextItem();
      guide.material = ribbonMaterialFor(guideColorOf(note.color), GUIDE_OPACITY * opacity);
      guide.renderOrder = z;
      // Justo debajo de la cinta, para que no se peleen donde la cuerda aún no se ha estirado.
      guide.position.set(x, y - 0.02, z - length / 2);
      guide.scale.set(GUIDE_WIDTH, 0.02, length);
    }
    for (const label of tailLabels(note, center)) {
      if (label.time > visible) continue;
      const size = labelSize(distanceTo(label.time, separation));
      // Se pinta después que la estela de su nota, que si no le pasa por encima.
      writeLabel(label.text, label.x, y + label.rise + size * 0.6, zOf(label.time) + 0.1, size, opacity, z);
    }
    for (const { time, from, to } of slideStrokes(note, center)) {
      if (time > visible) continue;
      const stroke = strokes.nextItem();
      stroke.material = materialFor(note.color, opacity);
      stroke.renderOrder = zOf(time) + FACE_ORDER;
      stroke.position.set((from.x + to.x) / 2, y + (from.y + to.y) / 2, zOf(time) + 0.09);
      stroke.rotation.z = Math.atan2(to.y - from.y, to.x - from.x);
      stroke.scale.set(Math.hypot(to.x - from.x, to.y - from.y), 0.08, 0.05);
    }
  }

  function drawStringView(
    { notes, upcoming, flashes, barBoundaries, separation, stringCount, lowOnTop }: StringsView,
    elapsed: number,
    progress: number,
  ): void {
    const visible = visibleSeconds(separation);
    moveCamera(upcoming, elapsed);
    const sceneY = (level: number) => FIRST_STRING_Y + level * STRING_SPACING;
    fretboard.light(handZone(upcoming), progress);
    fretboard.setHeight(sceneY(0) - 0.3, sceneY(stringCount - 1) + 0.3);
    drawStrings(notes, stringCount, lowOnTop, sceneY, progress);

    barLines.begin();
    for (const timeLeft of barBoundaries) {
      const barLine = barLines.nextItem();
      barLine.renderOrder = BAR_LINE_ORDER;
      barLine.position.set(FRETS / 2, 0.01, -distanceTo(timeLeft, separation));
      barLine.scale.set(FRETS, 0.02, 0.3);
    }
    barLines.finish();

    for (const pool of notePools) pool.begin();
    const chords = new Map<number, Bounds>();
    for (const note of notes) {
      const x = note.open ? center : note.fret - 0.5;
      const y = sceneY(note.level);
      const z = -distanceTo(Math.max(note.timeLeft, 0), separation);
      const { shape, scale, marks, tailOpacity } = headShape(note);
      // La barra de una cuerda al aire es igual aunque sea un armónico, y solo se encoge a lo alto.
      const diamond = shape === 'diamond' && !note.open;
      const width = note.open ? OPEN_STRING_WIDTH : (diamond ? DIAMOND_WIDTH : NOTE_WIDTH) * scale;
      const height = (note.open ? OPEN_STRING_HEIGHT : diamond ? DIAMOND_HEIGHT : NOTE_HEIGHT) * scale;

      const opacity = opacityAt(note, visible);

      const head = heads.nextItem();
      head.geometry = diamond ? diamondBody : box;
      head.material = materialFor(note.color, opacity);
      head.renderOrder = z;
      head.position.set(x, y, z);
      head.scale.set(width, height, 0.16);

      if (note.next) {
        const border = borders.nextItem();
        border.geometry = note.open ? openStringBorder : diamond ? diamondBorder : noteBorder;
        border.renderOrder = z + FACE_ORDER;
        border.position.set(x, y, z + 0.085);
        border.scale.set(note.open ? 1 : scale, scale, 1);
      }

      const glowMesh = noteGlows.nextItem();
      glowMesh.material.color.set(note.color).multiplyScalar(glowAt(note, visible));
      glowMesh.position.set(x, y, z - 0.1);
      glowMesh.scale.set(width * 2.1, height * 3, 1);

      if (!note.open) {
        const face = faces.nextItem();
        face.material = diamond ? diamondPlateFor(note.color, opacity) : plateFor(note.color, opacity);
        face.renderOrder = z + FACE_ORDER;
        face.position.set(x, y, z + 0.085);
        face.scale.set(width, height, 1);
        if (note.timeLeft > 0 && note.timeLeft < SLOT_LEAD_TIME) {
          const marker = slots.nextItem();
          marker.material.color.set(note.color).multiplyScalar(1 - note.timeLeft / SLOT_LEAD_TIME);
          marker.position.set(x, y, 0.05);
          marker.scale.set(width, height, 1);
        }
      }

      writeLabel(note.text, x, y, z + 0.1, 0.5 * scale, opacity);
      // La flecha va al lado de la nota y las demás marcas, encima.
      const above = marks.filter((mark) => mark !== '↑');
      above.forEach((mark, index) => {
        const offset = (index - (above.length - 1) / 2) * MARK_SIZE;
        writeLabel(mark, x + offset, y + height / 2 + MARK_SIZE * 0.65, z + 0.1, MARK_SIZE, opacity);
      });
      if (marks.includes('↑')) {
        const side = note.open ? 0.75 : width / 2 + 0.25;
        writeLabel('↑', x - side, y + 0.1, z + 0.1, 0.8, opacity);
      }

      drawTail(note, y, opacity, tailOpacity, separation);
      if (!note.open) {
        const foot = feet.nextItem();
        foot.material = faintMaterial(note.color, opacity);
        foot.renderOrder = z;
        foot.position.set(x, y / 2, z);
        foot.scale.set(0.03, y, 0.03);
      }
      // El marco se ciñe a las notas pisadas y solo crece en altura con las cuerdas al aire.
      if (note.group !== null) expand(chords, note.group, x, y, width, z, note.open, opacity);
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
    drawFlashes(flashes, sceneY);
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
    for (const geometry of [noteBorder, openStringBorder, diamondBody, diamondBorder]) geometry.dispose();
    const cached = [...materials.values(), ...ribbonMaterials.values(), ...groupMaterials.values()];
    for (const material of [borderMaterial, ...cached]) material.dispose();
    for (const texture of [backdrop, noteGlow, stringGlow, slot]) texture.dispose();
    for (const material of [...labels.values(), ...plates.values(), ...diamondPlates.values()]) {
      material.map?.dispose();
      material.dispose();
    }
    renderer.dispose();
    // Los navegadores solo permiten unos pocos contextos a la vez: hay que devolverlo ya.
    renderer.forceContextLoss();
    canvas.remove();
  }

  return { canvas, draw, destroy };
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
