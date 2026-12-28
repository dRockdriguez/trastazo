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
import { TRASTES, type ZonaDeLaMano } from './escena';

/** El color al que se funden el suelo y las notas a lo lejos. */
export const COLOR_DEL_HORIZONTE = 0x0f2635;

const TRASTES_MARCADOS = [3, 5, 7, 9, 12, 15, 17, 19, 21, 24];
const APAGADO = 0;
const ENCENDIDO = 1;

export interface Mastil {
  objeto: Group;
  /** `avance` va de 0 a 1: cuánto se acercan las luces a su destino en este fotograma. */
  iluminar(zona: ZonaDeLaMano | null, avance: number): void;
  /** Estira los trastes para que crucen todas las cuerdas. */
  ajustarAltura(abajo: number, arriba: number): void;
}

/** Los trastes, sus números y el carril del suelo, que se encienden en la zona de la mano. */
export function crearMastil(fondo: number): Mastil {
  const objeto = new Group();
  const caja = new BoxGeometry(1, 1, 1);
  const plano = new PlaneGeometry(1, 1);

  // La raya 0 es la cejuela; la raya n cierra el traste n.
  const rayas = Array.from({ length: TRASTES + 1 }, (_, raya) => {
    const enElSuelo = new Mesh(caja, new MeshBasicMaterial({ transparent: true, depthWrite: false }));
    enElSuelo.position.set(raya, 0, fondo / 2);
    enElSuelo.scale.set(0.035, 0.01, -fondo);
    const barra = new Mesh(caja, new MeshBasicMaterial({ transparent: true }));
    barra.position.set(raya, 0, -0.04);
    objeto.add(enElSuelo, barra);
    return { enElSuelo, barra, luz: APAGADO };
  });

  const casillas = Array.from({ length: TRASTES }, (_, indice) => {
    const traste = indice + 1;
    const marcado = TRASTES_MARCADOS.includes(traste);
    const carril = new Mesh(
      plano,
      new MeshBasicMaterial({ color: marcado ? 0x2a7fd0 : 0x1c5aa6, transparent: true, depthWrite: false }),
    );
    carril.rotation.x = -Math.PI / 2;
    carril.position.set(traste - 0.5, -0.02, fondo / 2);
    carril.scale.set(1, -fondo, 1);
    const numero = new Mesh(plano, crearRotulo(String(traste), '#ffffff'));
    numero.position.set(traste - 0.5, 0.02, 0.75);
    numero.rotation.x = -Math.PI / 3;
    numero.scale.setScalar(marcado ? 0.8 : 0.64);
    objeto.add(carril, numero);
    return { traste, marcado, carril, numero, luz: APAGADO };
  });

  const apagada = new Color(0x3a5670);
  const encendida = new Color(0x8fe6ff);
  const numeroApagado = new Color(0x5f7f99);
  const numeroEncendido = new Color(0xffc94d);

  return {
    objeto,
    iluminar(zona, avance) {
      const destino = (previa: number, dentro: (zona: ZonaDeLaMano) => boolean) =>
        previa + ((zona && dentro(zona) ? ENCENDIDO : APAGADO) - previa) * avance;

      rayas.forEach((raya, indice) => {
        raya.luz = destino(raya.luz, ({ desde, hasta }) => indice >= desde - 1 && indice <= hasta);
        raya.enElSuelo.material.color.lerpColors(apagada, encendida, raya.luz);
        raya.enElSuelo.material.opacity = 0.35 + 0.6 * raya.luz;
        raya.barra.material.color.lerpColors(apagada, encendida, raya.luz);
        raya.barra.material.opacity = 0.45 + 0.45 * raya.luz;
      });
      for (const casilla of casillas) {
        casilla.luz = destino(casilla.luz, ({ desde, hasta }) => casilla.traste >= desde && casilla.traste <= hasta);
        casilla.carril.material.opacity = 0.05 + 0.4 * casilla.luz;
        casilla.numero.material.color.lerpColors(numeroApagado, numeroEncendido, casilla.luz);
        casilla.numero.material.opacity = (casilla.marcado ? 0.9 : 0.6) + 0.4 * casilla.luz;
      }
    },
    ajustarAltura(abajo, arriba) {
      for (const { barra } of rayas) {
        barra.position.y = (abajo + arriba) / 2;
        barra.scale.set(0.05, arriba - abajo, 0.05);
      }
    },
  };
}

const PROPORCION_DEL_FONDO = 16 / 9;

/** Un escenario en penumbra, con focos y dos ondas a los lados. Es un dibujo propio y no se mueve. */
export function crearFondo(): CanvasTexture {
  const ancho = 1600;
  const alto = ancho / PROPORCION_DEL_FONDO;
  const { lienzo, pincel } = crearLienzo(ancho, alto);

  const cielo = pincel.createLinearGradient(0, 0, 0, alto);
  cielo.addColorStop(0, '#07111b');
  cielo.addColorStop(0.36, '#102b3c');
  cielo.addColorStop(0.55, '#0b1d2a');
  cielo.addColorStop(1, '#05080e');
  pincel.fillStyle = cielo;
  pincel.fillRect(0, 0, ancho, alto);

  pincel.globalCompositeOperation = 'lighter';
  // Los adornos se quedan atrás: lo que tiene que llamar la atención son las notas.
  pincel.globalAlpha = 0.3;
  const FOCOS = [
    { x: 0.05, y: 0.16, radio: 60, color: '80, 200, 255' },
    { x: 0.14, y: 0.24, radio: 46, color: '80, 200, 255' },
    { x: 0.22, y: 0.3, radio: 34, color: '255, 110, 110' },
    { x: 0.29, y: 0.14, radio: 40, color: '80, 200, 255' },
    { x: 0.35, y: 0.22, radio: 28, color: '255, 110, 110' },
  ];
  for (const { x, y, radio, color } of FOCOS) {
    for (const lado of [x, 1 - x]) {
      const cx = lado * ancho;
      const cy = y * alto;
      const pie = ancho / 2 + (cx - ancho / 2) * 0.55;
      const haz = pincel.createLinearGradient(cx, cy, pie, alto * 0.6);
      haz.addColorStop(0, `rgba(${color}, 0.13)`);
      haz.addColorStop(1, `rgba(${color}, 0)`);
      pincel.fillStyle = haz;
      pincel.beginPath();
      pincel.moveTo(cx, cy);
      pincel.lineTo(pie - 90, alto * 0.6);
      pincel.lineTo(pie + 90, alto * 0.6);
      pincel.fill();

      const halo = pincel.createRadialGradient(cx, cy, 0, cx, cy, radio);
      halo.addColorStop(0, `rgba(${color}, 1)`);
      halo.addColorStop(0.25, `rgba(${color}, 0.65)`);
      halo.addColorStop(1, `rgba(${color}, 0)`);
      pincel.fillStyle = halo;
      pincel.fillRect(cx - radio, cy - radio, radio * 2, radio * 2);
    }
  }

  for (const { grosor, opacidad } of [
    { grosor: 9, opacidad: 0.1 },
    { grosor: 2.5, opacidad: 0.35 },
  ]) {
    pincel.lineWidth = grosor;
    pincel.strokeStyle = `rgba(110, 205, 255, ${opacidad})`;
    for (const sentido of [-1, 1]) {
      pincel.beginPath();
      for (let paso = 0; paso <= 300; paso++) {
        const lejos = paso / 300;
        const amplitud = 8 + 70 * lejos;
        const onda = Math.sin(paso * 0.42) * 0.6 + Math.sin(paso * 0.17 + 1) * 0.4;
        pincel.lineTo(ancho / 2 + sentido * (150 + 650 * lejos), alto * (0.4 + 0.17 * lejos) + onda * amplitud);
      }
      pincel.stroke();
    }
  }
  return crearTextura(lienzo);
}

/** Recorta el fondo para que llene la vista sin deformarse. Por arriba recorta poco, porque ahí están los focos. */
export function encajarFondo(fondo: CanvasTexture, proporcion: number): void {
  const ancho = Math.min(1, proporcion / PROPORCION_DEL_FONDO);
  const alto = Math.min(1, PROPORCION_DEL_FONDO / proporcion);
  fondo.repeat.set(ancho, alto);
  fondo.offset.set((1 - ancho) / 2, (1 - alto) * 0.8);
}

/** Un halo que se suma a lo que hay detrás. Su fuerza se cambia con el color: el negro lo apaga. */
export function crearHalo(textura: CanvasTexture): MeshBasicMaterial {
  return new MeshBasicMaterial({
    map: textura,
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
}

export function dibujarHaloDeNota(): CanvasTexture {
  const { lienzo, pincel } = crearLienzo(128, 128);
  const luz = pincel.createRadialGradient(64, 64, 0, 64, 64, 64);
  luz.addColorStop(0, 'rgba(255, 255, 255, 1)');
  luz.addColorStop(0.45, 'rgba(255, 255, 255, 0.4)');
  luz.addColorStop(1, 'rgba(255, 255, 255, 0)');
  pincel.fillStyle = luz;
  pincel.fillRect(0, 0, 128, 128);
  return crearTextura(lienzo);
}

export function dibujarHaloDeCuerda(): CanvasTexture {
  const { lienzo, pincel } = crearLienzo(4, 64);
  const luz = pincel.createLinearGradient(0, 0, 0, 64);
  luz.addColorStop(0, 'rgba(255, 255, 255, 0)');
  luz.addColorStop(0.5, 'rgba(255, 255, 255, 0.8)');
  luz.addColorStop(1, 'rgba(255, 255, 255, 0)');
  pincel.fillStyle = luz;
  pincel.fillRect(0, 0, 4, 64);
  return crearTextura(lienzo);
}

/** El frente de una nota: borde luminoso y centro oscuro, para que se lea el número. */
export function crearPlaca(color: string): MeshBasicMaterial {
  const { lienzo, pincel } = crearLienzo(192, 104);
  const base = new Color(color);
  pincel.fillStyle = `#${base.clone().multiplyScalar(0.3).getHexString()}`;
  pincel.fillRect(0, 0, 192, 104);
  pincel.strokeStyle = color;
  pincel.lineWidth = 34;
  pincel.strokeRect(0, 0, 192, 104);
  pincel.strokeStyle = `#${base.clone().lerp(new Color(0xffffff), 0.65).getHexString()}`;
  pincel.lineWidth = 5;
  pincel.strokeRect(9, 9, 174, 86);
  return new MeshBasicMaterial({ map: crearTextura(lienzo) });
}

/** El hueco de la cuerda en el que va a caer una nota. */
export function dibujarHueco(): CanvasTexture {
  const { lienzo, pincel } = crearLienzo(192, 104);
  pincel.strokeStyle = '#ffffff';
  pincel.lineWidth = 9;
  pincel.strokeRect(8, 8, 176, 88);
  return crearTextura(lienzo);
}

export function crearRotulo(texto: string, color: string, contorno?: string): MeshBasicMaterial {
  const { lienzo, pincel } = crearLienzo(128, 128);
  pincel.font = '700 84px system-ui, sans-serif';
  pincel.textAlign = 'center';
  pincel.textBaseline = 'middle';
  if (contorno) {
    pincel.strokeStyle = contorno;
    pincel.lineWidth = 16;
    pincel.lineJoin = 'round';
    pincel.strokeText(texto, 64, 68);
  }
  pincel.fillStyle = color;
  pincel.fillText(texto, 64, 68);
  const textura = crearTextura(lienzo);
  // Los números del suelo se ven muy inclinados.
  textura.anisotropy = 4;
  return new MeshBasicMaterial({ map: textura, transparent: true, depthWrite: false });
}

function crearLienzo(ancho: number, alto: number) {
  const lienzo = document.createElement('canvas');
  lienzo.width = ancho;
  lienzo.height = alto;
  return { lienzo, pincel: lienzo.getContext('2d')! };
}

function crearTextura(lienzo: HTMLCanvasElement): CanvasTexture {
  const textura = new CanvasTexture(lienzo);
  textura.colorSpace = SRGBColorSpace;
  return textura;
}
