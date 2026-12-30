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
import { LANES, lanesInUse, type HitShape, type VisibleHit } from './drum-scene';
import { BAR_LINE_ORDER, FLOOR_ORDER, opacityAt } from './fade';
import { createPool } from './pool';
import type { DrumsView } from './highway';
import { distanceTo, ROAD_LENGTH, visibleSeconds } from './spacing';
import { createCanvas, createGlow, createLabel, createTexture } from './stage';

const LANE_WIDTH = 1.3;
const ROAD_WIDTH = LANES.length * LANE_WIDTH;
/** El centro del carril. La carretera está centrada en x = 0. */
const laneX = (lane: number) => (lane + 0.5) * LANE_WIDTH - ROAD_WIDTH / 2;
const WHITE = new Color(0xffffff);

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
  const disc = new CylinderGeometry(0.5, 0.5, 0.14, 32);
  const ring = new TorusGeometry(0.4, 0.085, 12, 36);
  ring.rotateX(Math.PI / 2);

  const lanes = LANES.map(({ name, color, piece }, lane) => {
    const x = laneX(lane);
    const floor = new Mesh(plane, new MeshBasicMaterial({ color, transparent: true, depthWrite: false }));
    floor.renderOrder = FLOOR_ORDER;
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(x, -0.02, -ROAD_LENGTH / 2);
    floor.scale.set(LANE_WIDTH, ROAD_LENGTH, 1);

    const isCymbal = piece === 'hiHat' || piece === 'crash' || piece === 'ride';
    const target = new Mesh(
      plane,
      new MeshBasicMaterial({ map: drawTarget(isCymbal), color, transparent: true, depthWrite: false, fog: false }),
    );
    target.rotation.x = -Math.PI / 2;
    target.position.set(x, 0.02, 0);
    target.scale.set(1.14, isCymbal ? 1.14 : 0.62, 1);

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
  const hitPools = [drums, cymbals, openCymbals, kicks, pedalMarks, glows];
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

  function drawHit({ timeLeft, lane, color, shape }: VisibleHit, separation: number): void {
    const visible = visibleSeconds(separation);
    const x = lane === null ? 0 : laneX(lane);
    const z = -distanceTo(Math.max(timeLeft, 0), separation);
    const proximity = 1 - Math.max(timeLeft, 0) / visible;

    const body = poolFor[shape].nextItem();
    body.material.color.set(color);
    body.material.opacity = opacityAt(timeLeft, visible);
    body.renderOrder = z;
    // El bombo va por debajo, para que se vean los golpes que caen a la vez.
    body.position.set(x, shape === 'bar' ? 0.05 : 0.17, z);
    if (shape === 'bar') body.scale.set(ROAD_WIDTH, 0.08, 0.24);
    if (shape === 'drum') body.scale.set(1.08, 0.2, 0.5);

    const glow = glows.nextItem();
    glow.material.color.set(color).multiplyScalar(0.55 * proximity);
    glow.rotation.x = -Math.PI / 2;
    glow.position.set(x, 0.03, z);
    glow.scale.set(shape === 'bar' ? ROAD_WIDTH * 1.1 : 2, shape === 'bar' ? 0.9 : 1.7, 1);

    if (shape === 'pedal') {
      const mark = pedalMarks.nextItem();
      mark.material.opacity = opacityAt(timeLeft, visible);
      mark.renderOrder = z + 0.001;
      mark.rotation.x = -Math.PI / 2;
      mark.position.set(x, 0.26, z);
      mark.scale.set(0.85, 1.05, 1);
    }
  }

  return {
    object,
    draw({ hits, barBoundaries, separation }, progress) {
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
      for (const geometry of [box, plane, disc, ring]) geometry.dispose();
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
