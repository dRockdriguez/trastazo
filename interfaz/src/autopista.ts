import {
  AmbientLight,
  BoxGeometry,
  Color,
  DirectionalLight,
  EdgesGeometry,
  Fog,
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
import {
  alturaDeCuerda,
  colorDeCuerda,
  cuerdasEnUso,
  SEGUNDOS_VISIBLES,
  TRASTES,
  zonaDeLaMano,
  type NotaVisible,
} from './escena';
import {
  COLOR_DEL_HORIZONTE,
  crearFondo,
  crearHalo,
  crearMastil,
  crearPlaca,
  crearRotulo,
  encajarFondo,
  dibujarHaloDeCuerda,
  dibujarHaloDeNota,
  dibujarHueco,
} from './escenario';

export interface Vista {
  notas: NotaVisible[];
  /** Segundos que faltan para cada inicio o final de compás a la vista. */
  limitesDeCompas: number[];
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
const TRASTES_VISIBLES = 12;
/** Más ancho que la ventana: una cuerda al aire se toca sin pisar ningún traste. */
const ANCHO_AL_AIRE = 40;
const BLANCO = new Color(0xffffff);
const UNIDADES_POR_SEGUNDO = 9;
const SEPARACION_DE_CUERDAS = 0.62;
const ALTURA_DE_LA_PRIMERA = 0.55;
const FONDO = -SEGUNDOS_VISIBLES * UNIDADES_POR_SEGUNDO;
/** Con cuánta antelación se marca en la cuerda el hueco donde caerá una nota. */
const SEGUNDOS_DEL_HUECO = 1;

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
  const fondo = crearFondo();
  escena.background = fondo;
  escena.fog = new Fog(COLOR_DEL_HORIZONTE, 16, 8 - FONDO);
  escena.add(new AmbientLight(0xffffff, 2));
  const luz = new DirectionalLight(0xffffff, 2);
  luz.position.set(-2, 6, 5);
  const mastil = crearMastil(FONDO);
  escena.add(luz, mastil.objeto);

  const camara = new PerspectiveCamera(50, 16 / 9, 0.1, 100);
  let centro = 5;
  let ultimaVez = performance.now();
  /** Cuánto brilla cada cuerda, de 0 a 1. Cambia poco a poco para que no parpadeen. */
  const brillos = new Map<number, number>();

  const caja = new BoxGeometry(1, 1, 1);
  const bordes = new EdgesGeometry(caja);
  const plano = new PlaneGeometry(1, 1);
  const materiales = new Map<string, MeshLambertMaterial>();
  const rotulos = new Map<string, MeshBasicMaterial>();
  const materialDeGrupo = new LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75 });
  const placas = new Map<string, MeshBasicMaterial>();
  const haloDeNota = dibujarHaloDeNota();
  const haloDeCuerda = dibujarHaloDeCuerda();
  const hueco = dibujarHueco();

  // Los objetos se reutilizan de un fotograma a otro: crear y borrar mallas sin parar da tirones.
  const cuerdas = crearReserva(() => new Mesh(caja, new MeshBasicMaterial({ transparent: true, fog: false })), escena);
  const halosDeCuerda = crearReserva(() => new Mesh(plano, crearHalo(haloDeCuerda)), escena);
  const halosDeNota = crearReserva(() => new Mesh(plano, crearHalo(haloDeNota)), escena);
  const huecos = crearReserva(() => new Mesh(plano, crearHalo(hueco)), escena);
  const frentes = crearReserva(() => new Mesh(plano), escena);
  const materialDeCompas = new MeshBasicMaterial({ color: 0xe6f7ff, transparent: true, opacity: 0.85 });
  const rayasDeCompas = crearReserva(() => new Mesh(caja, materialDeCompas), escena);
  const cabezas = crearReserva(() => new Mesh(caja), escena);
  const estelas = crearReserva(() => new Mesh(caja), escena);
  const pies = crearReserva(() => new Mesh(caja), escena);
  const textos = crearReserva(() => new Mesh(plano), escena);
  const grupos = crearReserva(() => new LineSegments(bordes, materialDeGrupo), escena);

  const deNotas = [cabezas, frentes, halosDeNota, huecos, estelas, pies, textos, grupos];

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
    encajarFondo(fondo, camara.aspect);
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

  function placaDe(color: string): MeshBasicMaterial {
    let material = placas.get(color);
    if (!material) placas.set(color, (material = crearPlaca(color)));
    return material;
  }

  function rotuloDe(texto: string): MeshBasicMaterial {
    let material = rotulos.get(texto);
    if (!material) rotulos.set(texto, (material = crearRotulo(texto, '#ffffff', '#0b0e17')));
    return material;
  }

  function moverCamara(notas: NotaVisible[], pasado: number): void {
    const trastes = notas.filter(({ alAire }) => !alAire).map(({ traste }) => traste);
    if (trastes.length > 0) {
      const media = (Math.min(...trastes) + Math.max(...trastes)) / 2;
      const destino = Math.min(Math.max(media, TRASTES_VISIBLES / 2 - 1), TRASTES - TRASTES_VISIBLES / 2 + 1);
      centro += (destino - centro) * (1 - Math.exp(-pasado * 2.5));
    }
    // En ventanas estrechas la cámara se aleja para que quepan los mismos trastes.
    const distancia = 6.8 * Math.max(1, 1.6 / camara.aspect);
    // Un poco de lado, para que el mástil no se vea plano.
    camara.position.set(centro + 1.4, 2.4 + distancia * 0.36, distancia);
    camara.lookAt(centro + 0.2, 0.3, -5);
  }

  function pintarCuerdas(
    notas: NotaVisible[],
    numeroDeCuerdas: number,
    graveArriba: boolean,
    alturaEnEscena: (altura: number) => number,
    avance: number,
  ): void {
    const enUso = cuerdasEnUso(notas);
    cuerdas.empezar();
    halosDeCuerda.empezar();
    for (let cuerda = 1; cuerda <= numeroDeCuerdas; cuerda++) {
      const previo = brillos.get(cuerda) ?? 0;
      const brillo = previo + ((enUso.has(cuerda) ? 1 : 0) - previo) * avance;
      brillos.set(cuerda, brillo);
      const color = colorDeCuerda(cuerda, numeroDeCuerdas);
      const y = alturaEnEscena(alturaDeCuerda(cuerda, numeroDeCuerdas, graveArriba));

      const linea = cuerdas.siguiente();
      linea.material.color.set(color).lerp(BLANCO, 0.35 * brillo);
      linea.material.opacity = 0.2 + 0.8 * brillo;
      linea.position.set(TRASTES / 2, y, 0);
      const grosor = 0.035 + 0.025 * brillo;
      linea.scale.set(TRASTES + 20, grosor, grosor);

      const halo = halosDeCuerda.siguiente();
      halo.material.color.set(color).multiplyScalar(0.8 * brillo);
      halo.position.set(TRASTES / 2, y, 0.01);
      halo.scale.set(TRASTES + 20, 0.42, 1);
    }
    cuerdas.terminar();
    halosDeCuerda.terminar();
  }

  function pintar({ notas, limitesDeCompas, numeroDeCuerdas, graveArriba }: Vista): void {
    const ahora = performance.now();
    const pasado = Math.min((ahora - ultimaVez) / 1000, 0.1);
    ultimaVez = ahora;
    const avance = 1 - Math.exp(-pasado * 8);

    moverCamara(notas, pasado);
    const alturaEnEscena = (altura: number) => ALTURA_DE_LA_PRIMERA + altura * SEPARACION_DE_CUERDAS;
    mastil.iluminar(zonaDeLaMano(notas), avance);
    mastil.ajustarAltura(alturaEnEscena(0) - 0.3, alturaEnEscena(numeroDeCuerdas - 1) + 0.3);
    pintarCuerdas(notas, numeroDeCuerdas, graveArriba, alturaEnEscena, avance);

    rayasDeCompas.empezar();
    for (const faltan of limitesDeCompas) {
      const raya = rayasDeCompas.siguiente();
      raya.position.set(TRASTES / 2, 0.01, -faltan * UNIDADES_POR_SEGUNDO);
      raya.scale.set(TRASTES, 0.02, 0.3);
    }
    rayasDeCompas.terminar();

    for (const reserva of deNotas) reserva.empezar();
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

      // Se apaga a lo lejos y brilla más al llegar a la línea.
      const cercania = 1 - Math.max(nota.faltan, 0) / SEGUNDOS_VISIBLES;
      const halo = halosDeNota.siguiente();
      halo.material.color.set(nota.color).multiplyScalar(nota.faltan <= 0 ? 1 : 0.5 * cercania);
      halo.position.set(x, y, z - 0.1);
      halo.scale.set(ancho * 2.1, alto * 3, 1);

      if (!nota.alAire) {
        const frente = frentes.siguiente();
        frente.material = placaDe(nota.color);
        frente.position.set(x, y, z + 0.085);
        frente.scale.set(ancho, alto, 1);
        if (nota.faltan > 0 && nota.faltan < SEGUNDOS_DEL_HUECO) {
          const marca = huecos.siguiente();
          marca.material.color.set(nota.color).multiplyScalar(1 - nota.faltan / SEGUNDOS_DEL_HUECO);
          marca.position.set(x, y, 0.05);
          marca.scale.set(ancho, alto, 1);
        }
      }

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
        pie.material = materialTenue(nota.color);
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
    for (const reserva of deNotas) reserva.terminar();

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
    for (const textura of [fondo, haloDeNota, haloDeCuerda, hueco]) textura.dispose();
    for (const material of [...rotulos.values(), ...placas.values()]) {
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
