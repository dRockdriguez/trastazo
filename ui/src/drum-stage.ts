import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  TorusGeometry,
  type BufferGeometry,
  type CanvasTexture,
  type PerspectiveCamera,
} from 'three';
import { createBorderMaterial, createRectangularRim, createRoundRim } from './border';
import { LANES, lanesInUse, type DrumFlash, type HitShape, type VisibleHit } from './drum-scene';
import { BAR_LINE_ORDER, FLOOR_ORDER, glowAt, opacityAt } from './fade';
import { createPool } from './pool';
import type { DrumsView } from './highway';
import { FLASH_SECONDS } from './marks';
import { distanceTo, ROAD_LENGTH, visibleSeconds } from './spacing';
import { createCanvas, createGlow, createLabel, createTexture } from './stage';

const LANE_WIDTH = 1.3;
const ROAD_WIDTH = LANES.length * LANE_WIDTH;
/** El centro del carril. La carretera está centrada en x = 0. */
const laneX = (lane: number) => (lane + 0.5) * LANE_WIDTH - ROAD_WIDTH / 2;
/** Los golpes redondos se crean ya con su tamaño; los demás estiran una caja. */
const CYMBAL = { radius: 0.5, height: 0.14 };
const OPEN_CYMBAL = { radius: 0.4, tube: 0.085 };
const DRUM = { width: 1.08, height: 0.2, depth: 0.5 };
const KICK = { width: ROAD_WIDTH, height: 0.08, depth: 0.24 };
// Cada golpe se pinta entero antes que el siguiente: el cuerpo, el borde y la «P».
const BORDER_ORDER = 0.0005;
const MARK_ORDER = 0.001;
const WHITE = new Color(0xffffff);
/** El destello va encima de todo lo que llega a la línea. */
const FLASH_ORDER = 1;
const isCymbal = (piece: string) => piece === 'hiHat' || piece === 'crash' || piece === 'ride';

export interface DrumStage {
  object: Group;
  /** `progress` va de 0 a 1: cuánto se acercan las luces a su destino en este fotograma. */
  draw(view: DrumsView, progress: number): void;
  placeCamera(camera: PerspectiveCamera): void;
  destroy(): void;
}

/** La carretera de la batería: siete carriles y los golpes que se acercan tumbados sobre ella. */
export function createDrumStage(noteGlow: CanvasTexture): DrumStage {
  const object = new Group();
  const box = new BoxGeometry(1, 1, 1);
  const plane = new PlaneGeometry(1, 1);
  const disc = new CylinderGeometry(CYMBAL.radius, CYMBAL.radius, CYMBAL.height, 32);
  const ring = new TorusGeometry(OPEN_CYMBAL.radius, OPEN_CYMBAL.tube, 12, 36);
  ring.rotateX(Math.PI / 2);

  const lanes = LANES.map(({ name, color, piece }, lane) => {
    const x = laneX(lane);
    const floor = new Mesh(plane, new MeshBasicMaterial({ color, transparent: true, depthWrite: false }));
    floor.renderOrder = FLOOR_ORDER;
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(x, -0.02, -ROAD_LENGTH / 2);
    floor.scale.set(LANE_WIDTH, ROAD_LENGTH, 1);

    const round = isCymbal(piece);
    const target = new Mesh(
      plane,
      new MeshBasicMaterial({ map: drawTarget(round), color, transparent: true, depthWrite: false, fog: false }),
    );
    target.rotation.x = -Math.PI / 2;
    target.position.set(x, 0.02, 0);
    target.scale.set(1.14, round ? 1.14 : 0.62, 1);

    const label = new Mesh(plane, createNameLabel(name));
    label.rotation.x = -Math.PI / 3;
    label.position.set(x, 0.05, 1.15);
    label.scale.set(LANE_WIDTH, LANE_WIDTH * 0.6, 1);

    object.add(floor, target, label);
    return { floor, target, label, color: new Color(color), glow: 0 };
  });

  const dividerMaterial = new MeshBasicMaterial({ color: 0x3a5670, transparent: true, opacity: 0.6, depthWrite: false });
  for (let divider = 0; divider <= LANES.length; divider++) {
    const line = new Mesh(box, dividerMaterial);
    line.renderOrder = FLOOR_ORDER;
    line.position.set(divider * LANE_WIDTH - ROAD_WIDTH / 2, 0, -ROAD_LENGTH / 2);
    line.scale.set(0.035, 0.01, ROAD_LENGTH);
    object.add(line);
  }
  const strikeLine = new Mesh(box, new MeshBasicMaterial({ color: 0xe6f7ff, transparent: true, opacity: 0.8, fog: false }));
  strikeLine.position.set(0, 0, 0);
  strikeLine.scale.set(ROAD_WIDTH, 0.02, 0.06);
  object.add(strikeLine);

  const barMaterial = new MeshBasicMaterial({ color: 0xe6f7ff, transparent: true, opacity: 0.85 });
  const barLines = createPool(() => new Mesh(box, barMaterial), object);
  const solidPool = (geometry: BufferGeometry) => createPool(() => new Mesh(geometry, new MeshLambertMaterial({ transparent: true })), object);
  const drums = solidPool(box);
  const cymbals = solidPool(disc);
  const openCymbals = solidPool(ring);
  const kicks = solidPool(box);
  const pedalLabel = createLabel('P', '#ffffff', '#0b0e17');
  const pedalMarks = createPool(() => new Mesh(plane, pedalLabel.clone()), object);
  const glows = createPool(() => new Mesh(plane, createGlow(noteGlow)), object);
  const cymbalBorder = { geometry: createRoundRim(CYMBAL.radius), bodyHeight: CYMBAL.height };
  const borderFor: Record<HitShape, { geometry: BufferGeometry; bodyHeight: number }> = {
    bar: { geometry: createRectangularRim(KICK.width, KICK.depth), bodyHeight: KICK.height },
    drum: { geometry: createRectangularRim(DRUM.width, DRUM.depth), bodyHeight: DRUM.height },
    cymbal: cymbalBorder,
    openCymbal: { geometry: createRoundRim(OPEN_CYMBAL.radius + OPEN_CYMBAL.tube), bodyHeight: 2 * OPEN_CYMBAL.tube },
    pedal: cymbalBorder,
  };
  const borderMaterial = createBorderMaterial();
  const borders = createPool(() => new Mesh(cymbalBorder.geometry, borderMaterial), object);
  const createFlash = (texture: CanvasTexture) => {
    const mesh = new Mesh(plane, createGlow(texture));
    // Se ve aunque lo tape el siguiente golpe.
    mesh.material.depthTest = false;
    mesh.renderOrder = FLASH_ORDER;
    mesh.rotation.x = -Math.PI / 2;
    return mesh;
  };
  const drumOutline = drawTarget(false);
  const cymbalOutline = drawTarget(true);
  const flashHalos = createPool(() => createFlash(noteGlow), object);
  const drumFlashes = createPool(() => createFlash(drumOutline), object);
  const cymbalFlashes = createPool(() => createFlash(cymbalOutline), object);
  const flashPools = [flashHalos, drumFlashes, cymbalFlashes];
  const hitPools = [drums, cymbals, openCymbals, kicks, pedalMarks, glows, borders];
  const poolFor: Record<HitShape, typeof drums> = {
    bar: kicks,
    drum: drums,
    cymbal: cymbals,
    openCymbal: openCymbals,
    pedal: cymbals,
  };

  function lightLanes(hits: VisibleHit[], progress: number): void {
    const inUse = lanesInUse(hits);
    lanes.forEach((lane, index) => {
      lane.glow += ((inUse.has(index) ? 1 : 0) - lane.glow) * progress;
      lane.floor.material.opacity = 0.03 + 0.17 * lane.glow;
      lane.target.material.color.copy(lane.color).lerp(WHITE, 0.35 * lane.glow);
      lane.target.material.opacity = 0.25 + 0.75 * lane.glow;
      lane.label.material.opacity = 0.55 + 0.45 * lane.glow;
    });
  }

  function drawHit(hit: VisibleHit, separation: number): void {
    const { timeLeft, lane, color, shape, next } = hit;
    const visible = visibleSeconds(separation);
    const x = lane === null ? 0 : laneX(lane);
    const z = -distanceTo(Math.max(timeLeft, 0), separation);
    // El bombo va por debajo, para que se vean los golpes que caen a la vez.
    const y = shape === 'bar' ? 0.05 : 0.17;
    const opacity = opacityAt(hit, visible);

    const body = poolFor[shape].nextItem();
    body.material.color.set(color);
    body.material.opacity = opacity;
    body.renderOrder = z;
    body.position.set(x, y, z);
    if (shape === 'bar') body.scale.set(KICK.width, KICK.height, KICK.depth);
    if (shape === 'drum') body.scale.set(DRUM.width, DRUM.height, DRUM.depth);

    if (next) {
      const { geometry, bodyHeight } = borderFor[shape];
      const border = borders.nextItem();
      border.geometry = geometry;
      border.renderOrder = z + BORDER_ORDER;
      // A ras de la cara de arriba: más abajo, el propio golpe taparía el lado de atrás.
      border.position.set(x, y + bodyHeight / 2, z);
    }

    const glow = glows.nextItem();
    glow.material.color.set(color).multiplyScalar(glowAt(hit, visible));
    glow.rotation.x = -Math.PI / 2;
    glow.position.set(x, 0.03, z);
    glow.scale.set(shape === 'bar' ? ROAD_WIDTH * 1.1 : 2, shape === 'bar' ? 0.9 : 1.7, 1);

    if (shape === 'pedal') {
      const mark = pedalMarks.nextItem();
      mark.material.opacity = opacity;
      mark.renderOrder = z + MARK_ORDER;
      mark.rotation.x = -Math.PI / 2;
      mark.position.set(x, 0.26, z);
      mark.scale.set(0.85, 1.05, 1);
    }
  }

  /** Como el de guitarra: un halo y un contorno con la forma del sitio que se abre. El del bombo cruza la línea. */
  function drawFlash({ lane, color, age }: DrumFlash): void {
    const progress = age / FLASH_SECONDS;
    const strength = 1 - progress;
    const x = lane === null ? 0 : laneX(lane);

    const halo = flashHalos.nextItem();
    halo.material.color.set(color).multiplyScalar(strength * (lane === null ? 0.5 : 0.8));
    halo.position.set(x, 0.2, 0);
    halo.scale.set(lane === null ? ROAD_WIDTH * 1.2 : LANE_WIDTH * 3, lane === null ? 1.8 : 3, 1);

    const round = lane !== null && isCymbal(LANES[lane]!.piece);
    const outline = (round ? cymbalFlashes : drumFlashes).nextItem();
    outline.material.color.set(color).lerp(WHITE, 0.3).multiplyScalar(strength);
    outline.position.set(x, 0.2, 0);
    const growth = 1 + 0.6 * progress;
    // La barra del bombo ya cruza la carretera: solo puede abrirse a lo alto.
    if (lane === null) outline.scale.set(ROAD_WIDTH, 0.5 + progress, 1);
    else outline.scale.set(1.3 * growth, (round ? 1.3 : 0.75) * growth, 1);
  }

  return {
    object,
    draw({ hits, flashes, barBoundaries, separation }, progress) {
      lightLanes(hits, progress);
      barLines.begin();
      for (const timeLeft of barBoundaries) {
        const barLine = barLines.nextItem();
        barLine.renderOrder = BAR_LINE_ORDER;
        barLine.position.set(0, 0.01, -distanceTo(timeLeft, separation));
        barLine.scale.set(ROAD_WIDTH, 0.02, 0.3);
      }
      barLines.finish();
      for (const pool of hitPools) pool.begin();
      for (const hit of hits) drawHit(hit, separation);
      for (const pool of hitPools) pool.finish();
      for (const pool of flashPools) pool.begin();
      for (const flash of flashes) drawFlash(flash);
      for (const pool of flashPools) pool.finish();
    },
    placeCamera(camera) {
      // En ventanas estrechas la cámara se aleja para que quepan los siete carriles.
      const distance = 5.4 * Math.max(1, 1.75 / camera.aspect);
      camera.position.set(0, 0.6 + distance * 0.72, distance);
      camera.lookAt(0, 0, -3.6);
    },
    destroy() {
      pedalLabel.map?.dispose();
      pedalLabel.dispose();
      borderMaterial.dispose();
      drumOutline.dispose();
      cymbalOutline.dispose();
      for (const geometry of [box, plane, disc, ring]) geometry.dispose();
      for (const { geometry } of Object.values(borderFor)) geometry.dispose();
    },
  };
}

/** El sitio de la línea donde cae cada golpe: redondo en los platos y rectangular en los tambores. */
function drawTarget(isCymbal: boolean): CanvasTexture {
  const height = isCymbal ? 192 : 104;
  const { canvas, brush } = createCanvas(192, height);
  brush.strokeStyle = '#ffffff';
  brush.lineWidth = 9;
  if (isCymbal) {
    brush.beginPath();
    brush.arc(96, 96, 86, 0, Math.PI * 2);
    brush.stroke();
  } else {
    brush.strokeRect(8, 8, 176, height - 16);
  }
  return createTexture(canvas);
}

/** El nombre de un carril. Los de varias palabras van en dos líneas, para que la letra no quede pequeña. */
function createNameLabel(name: string): MeshBasicMaterial {
  const { canvas, brush } = createCanvas(320, 192);
  brush.font = '700 72px system-ui, sans-serif';
  brush.textAlign = 'center';
  brush.textBaseline = 'middle';
  brush.fillStyle = '#ffffff';
  const lastSpace = name.lastIndexOf(' ');
  const lines = lastSpace === -1 ? [name] : [name.slice(0, lastSpace), name.slice(lastSpace + 1)];
  lines.forEach((line, index) => brush.fillText(line, 160, 52 + index * 80, 312));
  const texture = createTexture(canvas);
  texture.anisotropy = 4;
  return new MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, fog: false });
}
