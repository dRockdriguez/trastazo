import {
  AmbientLight,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  EdgesGeometry,
  Float32BufferAttribute,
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
  SRGBColorSpace,
  WebGLRenderer,
} from 'three';
import { alturaDeCuerda, colorDeCuerda, SEGUNDOS_VISIBLES, type NotaVisible } from './escena';

export interface Vista {
  notas: NotaVisible[];
  numeroDeCuerdas: number;
  graveArriba: boolean;
}

export interface Autopista {
  pintar(vista: Vista): void;
  destruir(): void;
}

/** El navegador no puede dibujar en 3D. */
export class SinDibujo3D extends Error {
  override name = 'SinDibujo3D';
}

// Medidas de la escena. Un traste mide 1 de ancho; la línea está en z = 0 y el fondo, en z negativa.
const TRASTES = 24;
const TRASTES_VISIBLES = 12;
/** Más ancho que la ventana: una cuerda al aire se toca sin pisar ningún traste. */
const ANCHO_AL_AIRE = 40;
const UNIDADES_POR_SEGUNDO = 9;
const SEPARACION_DE_CUERDAS = 0.62;
const ALTURA_DE_LA_PRIMERA = 0.55;
const FONDO = -SEGUNDOS_VISIBLES * UNIDADES_POR_SEGUNDO;
const COLOR_DE_FONDO = 0x0b0e17;
const MARCAS_DEL_MASTIL = [3, 5, 7, 9, 12, 15, 17, 19, 21, 24];

/** Solo pinta lo que dice la escena: no decide qué notas se ven ni dónde. */
export function crearAutopista(contenedor: HTMLElement): Autopista {
  const lienzo = document.createElement('canvas');
  const contexto = lienzo.getContext('webgl2', { antialias: true });
  if (!contexto) throw new SinDibujo3D('El navegador no ofrece WebGL 2');
  lienzo.setAttribute('role', 'img');
  lienzo.setAttribute('aria-label', 'Autopista de notas');
  contenedor.append(lienzo);

  const pintor = new WebGLRenderer({ canvas: lienzo, context: contexto, antialias: true });
  const escena = new Scene();
  escena.background = new Color(COLOR_DE_FONDO);
  escena.fog = new Fog(COLOR_DE_FONDO, 14, 6 - FONDO);
  escena.add(new AmbientLight(0xffffff, 2));
  const luz = new DirectionalLight(0xffffff, 2);
  luz.position.set(-2, 6, 5);
  escena.add(luz, crearSuelo());

  const camara = new PerspectiveCamera(50, 16 / 9, 0.1, 100);
  let centro = 5;
  let ultimaVez = performance.now();

  const caja = new BoxGeometry(1, 1, 1);
  const bordes = new EdgesGeometry(caja);
  const plano = new PlaneGeometry(1, 1);
  const materiales = new Map<string, MeshLambertMaterial>();
  const rotulos = new Map<string, MeshBasicMaterial>();
  const materialDeGrupo = new LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75 });
  const materialDePie = new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.28 });

  // Los objetos se reutilizan de un fotograma a otro: crear y borrar mallas sin parar da tirones.
  const cuerdas = crearReserva(() => new Mesh(caja), escena);
  const cabezas = crearReserva(() => new Mesh(caja), escena);
  const estelas = crearReserva(() => new Mesh(caja), escena);
  const pies = crearReserva(() => new Mesh(caja, materialDePie), escena);
  const textos = crearReserva(() => new Mesh(plano), escena);
  const grupos = crearReserva(() => new LineSegments(bordes, materialDeGrupo), escena);

  const observador = new ResizeObserver(ajustarTamano);
  observador.observe(contenedor);
  ajustarTamano();

  function ajustarTamano(): void {
    const { clientWidth: ancho, clientHeight: alto } = contenedor;
    if (ancho === 0 || alto === 0) return;
    pintor.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    pintor.setSize(ancho, alto);
    camara.aspect = ancho / alto;
    camara.updateProjectionMatrix();
  }

  function materialDe(color: string): MeshLambertMaterial {
    let material = materiales.get(color);
    if (!material) materiales.set(color, (material = new MeshLambertMaterial({ color })));
    return material;
  }

  function materialTenue(color: string): MeshLambertMaterial {
    const clave = `${color} tenue`;
    let material = materiales.get(clave);
    if (!material) {
      material = new MeshLambertMaterial({ color, transparent: true, opacity: 0.22, depthWrite: false });
      materiales.set(clave, material);
    }
    return material;
  }

  function rotuloDe(texto: string): MeshBasicMaterial {
    let material = rotulos.get(texto);
    if (!material) rotulos.set(texto, (material = crearRotulo(texto, '#ffffff', '#0b0e17')));
    return material;
  }

  function moverCamara(notas: NotaVisible[]): void {
    const ahora = performance.now();
    const pasado = Math.min((ahora - ultimaVez) / 1000, 0.1);
    ultimaVez = ahora;

    const trastes = notas.filter(({ alAire }) => !alAire).map(({ traste }) => traste);
    if (trastes.length > 0) {
      const media = (Math.min(...trastes) + Math.max(...trastes)) / 2;
      const destino = Math.min(Math.max(media, TRASTES_VISIBLES / 2 - 1), TRASTES - TRASTES_VISIBLES / 2 + 1);
      centro += (destino - centro) * (1 - Math.exp(-pasado * 2.5));
    }
    // En ventanas estrechas la cámara se aleja para que quepan los mismos trastes.
    const distancia = 6.8 * Math.max(1, 1.6 / camara.aspect);
    camara.position.set(centro, 2.6 + distancia * 0.36, distancia);
    camara.lookAt(centro, 0.4, -5);
  }

  function pintar({ notas, numeroDeCuerdas, graveArriba }: Vista): void {
    moverCamara(notas);
    const alturaEnEscena = (altura: number) => ALTURA_DE_LA_PRIMERA + altura * SEPARACION_DE_CUERDAS;

    cuerdas.empezar();
    for (let cuerda = 1; cuerda <= numeroDeCuerdas; cuerda++) {
      const linea = cuerdas.siguiente();
      linea.material = materialDe(colorDeCuerda(cuerda, numeroDeCuerdas));
      linea.position.set(TRASTES / 2, alturaEnEscena(alturaDeCuerda(cuerda, numeroDeCuerdas, graveArriba)), 0);
      linea.scale.set(TRASTES + 20, 0.05, 0.05);
    }
    cuerdas.terminar();

    for (const reserva of [cabezas, estelas, pies, textos, grupos]) reserva.empezar();
    const acordes = new Map<number, Limites>();
    for (const nota of notas) {
      const x = nota.alAire ? centro : nota.traste - 0.5;
      const y = alturaEnEscena(nota.altura);
      const z = -Math.max(nota.faltan, 0) * UNIDADES_POR_SEGUNDO;
      const ancho = nota.alAire ? ANCHO_AL_AIRE : 0.86;
      const alto = nota.alAire ? 0.16 : 0.46;

      const cabeza = cabezas.siguiente();
      cabeza.material = materialDe(nota.color);
      cabeza.position.set(x, y, z);
      cabeza.scale.set(ancho, alto, 0.16);

      const texto = textos.siguiente();
      texto.material = rotuloDe(nota.texto);
      texto.position.set(x, y, z + 0.1);
      texto.scale.set(0.5, 0.5, 1);
      // Las notas cercanas se pintan encima de las lejanas; sin esto el número de detrás asoma.
      texto.renderOrder = z;

      if (nota.estela > 0) {
        const largo = nota.estela * UNIDADES_POR_SEGUNDO;
        const estela = estelas.siguiente();
        // La de una cuerda al aire es tan ancha que, opaca, taparía las notas que vienen detrás.
        estela.material = nota.alAire ? materialTenue(nota.color) : materialDe(nota.color);
        estela.position.set(x, y, z - largo / 2);
        estela.scale.set(nota.alAire ? ANCHO_AL_AIRE : 0.3, nota.alAire ? 0.01 : 0.06, largo);
      }
      if (!nota.alAire) {
        const pie = pies.siguiente();
        pie.position.set(x, y / 2, z);
        pie.scale.set(0.03, y, 0.03);
      }
      // El marco se ciñe a las notas pisadas y solo crece en altura con las cuerdas al aire.
      if (nota.grupo !== null) ampliar(acordes, nota.grupo, x, y, ancho, z, nota.alAire);
    }
    for (const limites of acordes.values()) {
      const { abajo, arriba, z } = limites;
      // Un acorde solo con cuerdas al aire no tiene trastes a los que ceñirse.
      const soloAlAire = limites.izquierda > limites.derecha;
      const izquierda = soloAlAire ? centro - 1 : limites.izquierda;
      const derecha = soloAlAire ? centro + 1 : limites.derecha;
      const marco = grupos.siguiente();
      marco.position.set((izquierda + derecha) / 2, (abajo + arriba) / 2, z);
      marco.scale.set(derecha - izquierda + 0.3, arriba - abajo + 0.75, 0.05);
    }
    for (const reserva of [cabezas, estelas, pies, textos, grupos]) reserva.terminar();

    pintor.render(escena, camara);
  }

  function destruir(): void {
    observador.disconnect();
    escena.traverse((objeto) => {
      if (objeto instanceof Mesh || objeto instanceof LineSegments) {
        objeto.geometry.dispose();
        for (const material of [objeto.material].flat()) {
          if (material instanceof MeshBasicMaterial) material.map?.dispose();
          material.dispose();
        }
      }
    });
    for (const material of materiales.values()) material.dispose();
    for (const material of rotulos.values()) {
      material.map?.dispose();
      material.dispose();
    }
    pintor.dispose();
    // Los navegadores solo permiten unos pocos contextos a la vez: hay que devolverlo ya.
    pintor.forceContextLoss();
    lienzo.remove();
  }

  return { pintar, destruir };
}

interface Limites {
  izquierda: number;
  derecha: number;
  abajo: number;
  arriba: number;
  z: number;
}

function ampliar(
  acordes: Map<number, Limites>,
  grupo: number,
  x: number,
  y: number,
  ancho: number,
  z: number,
  alAire: boolean,
): void {
  const previo = acordes.get(grupo) ?? { izquierda: Infinity, derecha: -Infinity, abajo: Infinity, arriba: -Infinity, z };
  acordes.set(grupo, {
    izquierda: alAire ? previo.izquierda : Math.min(previo.izquierda, x - ancho / 2),
    derecha: alAire ? previo.derecha : Math.max(previo.derecha, x + ancho / 2),
    abajo: Math.min(previo.abajo, y),
    arriba: Math.max(previo.arriba, y),
    z,
  });
}

interface Reserva<T> {
  empezar(): void;
  siguiente(): T;
  terminar(): void;
}

function crearReserva<T extends Mesh | LineSegments>(crear: () => T, escena: Scene): Reserva<T> {
  const objetos: T[] = [];
  let usados = 0;
  return {
    empezar: () => void (usados = 0),
    siguiente() {
      let objeto = objetos[usados];
      if (!objeto) {
        objetos.push((objeto = crear()));
        escena.add(objeto);
      }
      objeto.visible = true;
      usados++;
      return objeto;
    },
    terminar() {
      for (let i = usados; i < objetos.length; i++) objetos[i]!.visible = false;
    },
  };
}

/** Las separaciones de los trastes sobre el suelo, con sus números junto a la línea. */
function crearSuelo(): Group {
  const suelo = new Group();
  const puntos: number[] = [];
  for (let traste = 0; traste <= TRASTES; traste++) puntos.push(traste, 0, 0.6, traste, 0, FONDO);
  puntos.push(-10, 0, 0, TRASTES + 10, 0, 0);
  const rayas = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(puntos, 3));
  suelo.add(new LineSegments(rayas, new LineBasicMaterial({ color: 0x4a5a80 })));

  const plano = new PlaneGeometry(1, 1);
  for (let traste = 1; traste <= TRASTES; traste++) {
    const marcado = MARCAS_DEL_MASTIL.includes(traste);
    const numero = new Mesh(plano, crearRotulo(String(traste), marcado ? '#ffffff' : '#8391b5'));
    numero.position.set(traste - 0.5, 0.02, 0.75);
    numero.rotation.x = -Math.PI / 3;
    numero.scale.setScalar(marcado ? 0.75 : 0.6);
    suelo.add(numero);
  }
  return suelo;
}

function crearRotulo(texto: string, color: string, contorno?: string): MeshBasicMaterial {
  const lienzo = document.createElement('canvas');
  lienzo.width = lienzo.height = 128;
  const pincel = lienzo.getContext('2d')!;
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
  const textura = new CanvasTexture(lienzo);
  textura.colorSpace = SRGBColorSpace;
  textura.anisotropy = 4;
  return new MeshBasicMaterial({ map: textura, transparent: true, depthWrite: false });
}
