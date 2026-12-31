import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from 'three';
import { FLOOR_ORDER } from './fade';
import { FRETS, type HandZone } from './scene';

/** El color al que se funden el suelo y las notas a lo lejos. */
export const HORIZON_COLOR = 0x0f2635;

const MARKED_FRETS = [3, 5, 7, 9, 12, 15, 17, 19, 21, 24];
const OFF = 0;
const ON = 1;

export interface Fretboard {
  object: Group;
  /** `progress` va de 0 a 1: cuánto se acercan las luces a su destino en este fotograma. */
  light(zone: HandZone | null, progress: number): void;
  /** Estira los trastes para que crucen todas las cuerdas. */
  setHeight(bottom: number, top: number): void;
}

/** Los trastes, sus números y el carril del suelo, que se encienden en la zona de la mano. */
export function createFretboard(farZ: number): Fretboard {
  const object = new Group();
  const box = new BoxGeometry(1, 1, 1);
  const plane = new PlaneGeometry(1, 1);

  // La raya 0 es la cejuela; la raya n cierra el traste n.
  const dividers = Array.from({ length: FRETS + 1 }, (_, divider) => {
    const onFloor = new Mesh(box, new MeshBasicMaterial({ transparent: true, depthWrite: false }));
    onFloor.renderOrder = FLOOR_ORDER;
    onFloor.position.set(divider, 0, farZ / 2);
    onFloor.scale.set(0.035, 0.01, -farZ);
    const post = new Mesh(box, new MeshBasicMaterial({ transparent: true }));
    post.position.set(divider, 0, -0.04);
    object.add(onFloor, post);
    return { onFloor, post, lightLevel: OFF };
  });

  const fretCells = Array.from({ length: FRETS }, (_, index) => {
    const fret = index + 1;
    const marked = MARKED_FRETS.includes(fret);
    const lane = new Mesh(
      plane,
      new MeshBasicMaterial({ color: marked ? 0x2a7fd0 : 0x1c5aa6, transparent: true, depthWrite: false }),
    );
    lane.renderOrder = FLOOR_ORDER;
    lane.rotation.x = -Math.PI / 2;
    lane.position.set(fret - 0.5, -0.02, farZ / 2);
    lane.scale.set(1, -farZ, 1);
    const number = new Mesh(plane, createLabel(String(fret), '#ffffff'));
    number.position.set(fret - 0.5, 0.02, 0.75);
    number.rotation.x = -Math.PI / 3;
    number.scale.setScalar(marked ? 0.8 : 0.64);
    object.add(lane, number);
    return { fret, marked, lane, number, lightLevel: OFF };
  });

  const dimColor = new Color(0x3a5670);
  const litColor = new Color(0x8fe6ff);
  const dimNumber = new Color(0x5f7f99);
  const litNumber = new Color(0xffc94d);

  return {
    object,
    light(zone, progress) {
      const target = (previousLevel: number, inside: (zone: HandZone) => boolean) =>
        previousLevel + ((zone && inside(zone) ? ON : OFF) - previousLevel) * progress;

      dividers.forEach((divider, index) => {
        divider.lightLevel = target(divider.lightLevel, ({ from, to }) => index >= from - 1 && index <= to);
        divider.onFloor.material.color.lerpColors(dimColor, litColor, divider.lightLevel);
        divider.onFloor.material.opacity = 0.35 + 0.6 * divider.lightLevel;
        divider.post.material.color.lerpColors(dimColor, litColor, divider.lightLevel);
        divider.post.material.opacity = 0.45 + 0.45 * divider.lightLevel;
      });
      for (const fretCell of fretCells) {
        fretCell.lightLevel = target(fretCell.lightLevel, ({ from, to }) => fretCell.fret >= from && fretCell.fret <= to);
        fretCell.lane.material.opacity = 0.05 + 0.4 * fretCell.lightLevel;
        fretCell.number.material.color.lerpColors(dimNumber, litNumber, fretCell.lightLevel);
        fretCell.number.material.opacity = (fretCell.marked ? 0.9 : 0.6) + 0.4 * fretCell.lightLevel;
      }
    },
    setHeight(bottom, top) {
      for (const { post } of dividers) {
        post.position.y = (bottom + top) / 2;
        post.scale.set(0.05, top - bottom, 0.05);
      }
    },
  };
}

const BACKDROP_RATIO = 16 / 9;

/** Un escenario en penumbra, con focos y dos ondas a los lados. Es un dibujo propio y no se mueve. */
export function createBackdrop(): CanvasTexture {
  const width = 1600;
  const height = width / BACKDROP_RATIO;
  const { canvas, brush } = createCanvas(width, height);

  const sky = brush.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, '#07111b');
  sky.addColorStop(0.36, '#102b3c');
  sky.addColorStop(0.55, '#0b1d2a');
  sky.addColorStop(1, '#05080e');
  brush.fillStyle = sky;
  brush.fillRect(0, 0, width, height);

  brush.globalCompositeOperation = 'lighter';
  // Los adornos se quedan atrás: lo que tiene que llamar la atención son las notas.
  brush.globalAlpha = 0.3;
  const SPOTLIGHTS = [
    { x: 0.05, y: 0.16, radius: 60, color: '80, 200, 255' },
    { x: 0.14, y: 0.24, radius: 46, color: '80, 200, 255' },
    { x: 0.22, y: 0.3, radius: 34, color: '255, 110, 110' },
    { x: 0.29, y: 0.14, radius: 40, color: '80, 200, 255' },
    { x: 0.35, y: 0.22, radius: 28, color: '255, 110, 110' },
  ];
  for (const { x, y, radius, color } of SPOTLIGHTS) {
    for (const side of [x, 1 - x]) {
      const cx = side * width;
      const cy = y * height;
      const foot = width / 2 + (cx - width / 2) * 0.55;
      const beam = brush.createLinearGradient(cx, cy, foot, height * 0.6);
      beam.addColorStop(0, `rgba(${color}, 0.13)`);
      beam.addColorStop(1, `rgba(${color}, 0)`);
      brush.fillStyle = beam;
      brush.beginPath();
      brush.moveTo(cx, cy);
      brush.lineTo(foot - 90, height * 0.6);
      brush.lineTo(foot + 90, height * 0.6);
      brush.fill();

      const glow = brush.createRadialGradient(cx, cy, 0, cx, cy, radius);
      glow.addColorStop(0, `rgba(${color}, 1)`);
      glow.addColorStop(0.25, `rgba(${color}, 0.65)`);
      glow.addColorStop(1, `rgba(${color}, 0)`);
      brush.fillStyle = glow;
      brush.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
    }
  }

  for (const { thickness, opacity } of [
    { thickness: 9, opacity: 0.1 },
    { thickness: 2.5, opacity: 0.35 },
  ]) {
    brush.lineWidth = thickness;
    brush.strokeStyle = `rgba(110, 205, 255, ${opacity})`;
    for (const direction of [-1, 1]) {
      brush.beginPath();
      for (let step = 0; step <= 300; step++) {
        const farness = step / 300;
        const amplitude = 8 + 70 * farness;
        const wave = Math.sin(step * 0.42) * 0.6 + Math.sin(step * 0.17 + 1) * 0.4;
        brush.lineTo(width / 2 + direction * (150 + 650 * farness), height * (0.4 + 0.17 * farness) + wave * amplitude);
      }
      brush.stroke();
    }
  }
  return createTexture(canvas);
}

/** Recorta el fondo para que llene la vista sin deformarse. Por arriba recorta poco, porque ahí están los focos. */
export function fitBackdrop(backdrop: CanvasTexture, ratio: number): void {
  const width = Math.min(1, ratio / BACKDROP_RATIO);
  const height = Math.min(1, BACKDROP_RATIO / ratio);
  backdrop.repeat.set(width, height);
  backdrop.offset.set((1 - width) / 2, (1 - height) * 0.8);
}

/** Un halo que se suma a lo que hay detrás. Su fuerza se cambia con el color: el negro lo apaga. */
export function createGlow(texture: CanvasTexture): MeshBasicMaterial {
  return new MeshBasicMaterial({
    map: texture,
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
}

export function drawNoteGlow(): CanvasTexture {
  const { canvas, brush } = createCanvas(128, 128);
  const gradient = brush.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255, 255, 255, 1)');
  gradient.addColorStop(0.45, 'rgba(255, 255, 255, 0.4)');
  gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
  brush.fillStyle = gradient;
  brush.fillRect(0, 0, 128, 128);
  return createTexture(canvas);
}

export function drawStringGlow(): CanvasTexture {
  const { canvas, brush } = createCanvas(4, 64);
  const gradient = brush.createLinearGradient(0, 0, 0, 64);
  gradient.addColorStop(0, 'rgba(255, 255, 255, 0)');
  gradient.addColorStop(0.5, 'rgba(255, 255, 255, 0.8)');
  gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
  brush.fillStyle = gradient;
  brush.fillRect(0, 0, 4, 64);
  return createTexture(canvas);
}

/** El frente de una nota: borde luminoso y centro oscuro, para que se lea el número. */
export function createPlate(color: string): MeshBasicMaterial {
  const { canvas, brush } = createCanvas(192, 104);
  const base = new Color(color);
  brush.fillStyle = `#${base.clone().multiplyScalar(0.3).getHexString()}`;
  brush.fillRect(0, 0, 192, 104);
  brush.strokeStyle = color;
  brush.lineWidth = 34;
  brush.strokeRect(0, 0, 192, 104);
  brush.strokeStyle = `#${base.clone().lerp(new Color(0xffffff), 0.65).getHexString()}`;
  brush.lineWidth = 5;
  brush.strokeRect(9, 9, 174, 86);
  return new MeshBasicMaterial({ map: createTexture(canvas) });
}

/** El frente de un armónico: el mismo dibujo que el de una nota, en rombo. */
export function createDiamondPlate(color: string): MeshBasicMaterial {
  const { canvas, brush } = createCanvas(192, 104);
  const base = new Color(color);
  const rhombus = (inset: number) => {
    brush.beginPath();
    brush.moveTo(inset * 1.85, 52);
    brush.lineTo(96, inset);
    brush.lineTo(192 - inset * 1.85, 52);
    brush.lineTo(96, 104 - inset);
    brush.closePath();
  };
  rhombus(0);
  brush.fillStyle = `#${base.clone().multiplyScalar(0.3).getHexString()}`;
  brush.fill();
  // Recortado a la forma, el trazo grueso solo queda por dentro.
  brush.clip();
  brush.strokeStyle = color;
  brush.lineWidth = 24;
  brush.stroke();
  brush.strokeStyle = `#${base.clone().lerp(new Color(0xffffff), 0.65).getHexString()}`;
  brush.lineWidth = 5;
  rhombus(9);
  brush.stroke();
  const material = new MeshBasicMaterial({ map: createTexture(canvas) });
  material.transparent = true;
  material.depthWrite = false;
  return material;
}

/** El hueco de la cuerda en el que va a caer una nota. */
export function drawSlot(): CanvasTexture {
  const { canvas, brush } = createCanvas(192, 104);
  brush.strokeStyle = '#ffffff';
  brush.lineWidth = 9;
  brush.strokeRect(8, 8, 176, 88);
  return createTexture(canvas);
}

export function createLabel(text: string, color: string, outline?: string): MeshBasicMaterial {
  const { canvas, brush } = createCanvas(128, 128);
  brush.font = '700 84px system-ui, sans-serif';
  brush.textAlign = 'center';
  brush.textBaseline = 'middle';
  if (outline) {
    brush.strokeStyle = outline;
    brush.lineWidth = 16;
    brush.lineJoin = 'round';
    brush.strokeText(text, 64, 68);
  }
  brush.fillStyle = color;
  brush.fillText(text, 64, 68);
  const texture = createTexture(canvas);
  // Los números del suelo se ven muy inclinados.
  texture.anisotropy = 4;
  return new MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false });
}

export function createCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return { canvas, brush: canvas.getContext('2d')! };
}

export function createTexture(canvas: HTMLCanvasElement): CanvasTexture {
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}
