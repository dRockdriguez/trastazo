import { ExtrudeGeometry, MeshBasicMaterial, Path, Shape, ShapeGeometry, type BufferGeometry } from 'three';

/** Lo que sobresale de una nota el borde que la resalta. No se toca con el de la cuerda de al lado. */
const THICKNESS = 0.07;
/** El de los golpes es un aro con cuerpo: tumbado y plano, de lejos no se vería. */
const RIM_THICKNESS = 0.1;
const RIM_HEIGHT = 0.06;

/** El borde blanco de lo próximo que hay que tocar. Sin niebla, para que se vea también al fondo. */
export function createBorderMaterial(): MeshBasicMaterial {
  return new MeshBasicMaterial({ color: 0xffffff, transparent: true, fog: false });
}

/** Un marco de pie que rodea una nota de ese tamaño sin taparla. */
export function createNoteBorder(width: number, height: number): BufferGeometry {
  return new ShapeGeometry(rectangularFrame(width, height, THICKNESS));
}

/** El cuerpo de un armónico: un rombo de ancho, alto y fondo 1, para escalarlo como una caja. */
export function createDiamondBody(): BufferGeometry {
  return new ExtrudeGeometry(diamond(new Shape(), 1, 1), { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5);
}

/** Como `createNoteBorder`, alrededor de un rombo de ese tamaño. */
export function createDiamondBorder(width: number, height: number): BufferGeometry {
  // Para que el marco tenga el mismo grosor en sus lados inclinados, el rombo de fuera crece en proporción.
  const growth = 1 + (2 * THICKNESS * Math.hypot(width, height)) / (width * height);
  const frame = diamond(new Shape(), width * growth, height * growth);
  frame.holes.push(diamond(new Path(), width, height));
  return new ShapeGeometry(frame);
}

function diamond<P extends Path>(path: P, width: number, height: number): P {
  const x = width / 2;
  const y = height / 2;
  path.moveTo(-x, 0).lineTo(0, -y).lineTo(x, 0).lineTo(0, y).closePath();
  return path;
}

/** Un aro tumbado que rodea un golpe rectangular. Su cara de arriba queda en y = 0. */
export function createRectangularRim(width: number, depth: number): BufferGeometry {
  return createRim(rectangularFrame(width, depth, RIM_THICKNESS));
}

/** Como `createRectangularRim`, para un golpe redondo. */
export function createRoundRim(radius: number): BufferGeometry {
  const frame = new Shape().absarc(0, 0, radius + RIM_THICKNESS, 0, Math.PI * 2);
  frame.holes.push(new Path().absarc(0, 0, radius, 0, Math.PI * 2));
  return createRim(frame);
}

function createRim(frame: Shape): BufferGeometry {
  const rim = new ExtrudeGeometry(frame, { depth: RIM_HEIGHT, bevelEnabled: false, curveSegments: 32 });
  return rim.rotateX(-Math.PI / 2).translate(0, -RIM_HEIGHT, 0);
}

function rectangularFrame(width: number, height: number, thickness: number): Shape {
  const frame = rectangle(new Shape(), width + 2 * thickness, height + 2 * thickness);
  frame.holes.push(rectangle(new Path(), width, height));
  return frame;
}

function rectangle<P extends Path>(path: P, width: number, height: number): P {
  const x = width / 2;
  const y = height / 2;
  path.moveTo(-x, -y).lineTo(x, -y).lineTo(x, y).lineTo(-x, y).closePath();
  return path;
}
