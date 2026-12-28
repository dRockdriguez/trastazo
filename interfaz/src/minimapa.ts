import type { Evento } from './linea-de-tiempo';

export interface ResumenDeCompas {
  /** En segundos de la canción. */
  inicio: number;
  duracion: number;
  /** Cuánto se toca, de 0 a 1. El 1 es el compás más cargado de la canción. */
  altura: number;
}

/** Los límites y los eventos van en orden. Un acorde cuenta como un solo ataque. */
export function resumirCompases(limites: number[], eventos: Evento[]): ResumenDeCompas[] {
  const ataques = [...new Set(eventos.map(({ inicio }) => inicio))];
  let siguiente = 0;
  const compases = limites.slice(0, -1).map((inicio, indice) => {
    const fin = limites[indice + 1]!;
    const primero = siguiente;
    // El margen evita que un error de redondeo pase el primer ataque de un compás al anterior.
    while (siguiente < ataques.length && ataques[siguiente]! < fin - 1e-6) siguiente++;
    const duracion = fin - inicio;
    return { inicio, duracion, densidad: duracion > 0 ? (siguiente - primero) / duracion : 0 };
  });
  const maxima = compases.reduce((mayor, { densidad }) => Math.max(mayor, densidad), 0);
  return compases.map(({ inicio, duracion, densidad }) => ({
    inicio,
    duracion,
    altura: maxima === 0 ? 0 : densidad / maxima,
  }));
}

/** Índices de los compases que se tocan, los dos incluidos. */
export interface TrozoDeCompases {
  desde: number;
  hasta: number;
}

/** Lo que pide el usuario, con índices de los compases que se tocan. */
export interface AccionesDelMinimapa {
  saltar(indice: number): void;
  marcarTrozo(desde: number, hasta: number): void;
}

export interface Minimapa {
  elemento: HTMLElement;
  /** Dibuja la canción entera, vista desde una pista. */
  mostrar(limites: number[], eventos: Evento[]): void;
  /** Se llama en cada fotograma. `texto` dice por dónde va a quien no ve el dibujo. */
  avanzar(segundo: number, texto: string): void;
  /** Resalta los bloques del trozo que se repite. Con `null` no hay ninguno. */
  mostrarTrozo(trozo: TrozoDeCompases | null): void;
}

const SVG = 'http://www.w3.org/2000/svg';
/** Para que un compás sin notas también se vea. */
const ALTURA_MINIMA = 0.06;
/** En píxeles. Mover menos el puntero es pulsar. */
const DISTANCIA_DE_ARRASTRE = 5;

interface Gesto {
  puntero: number;
  x: number;
  y: number;
  pulsado: number;
  /** Falta mientras el gesto sea solo pulsar. */
  trozo?: TrozoDeCompases;
}

export function crearMinimapa({ saltar, marcarTrozo }: AccionesDelMinimapa): Minimapa {
  const elemento = document.createElement('div');
  elemento.className = 'minimapa';
  elemento.setAttribute('role', 'slider');
  elemento.tabIndex = 0;
  elemento.setAttribute('aria-valuemin', '1');
  elemento.setAttribute('aria-label', 'Avance de la canción');
  const dibujo = document.createElementNS(SVG, 'svg');
  dibujo.setAttribute('preserveAspectRatio', 'none');
  dibujo.setAttribute('aria-hidden', 'true');
  elemento.append(dibujo);

  let compases: ResumenDeCompas[] = [];
  let bloques: SVGRectElement[] = [];
  let total = 0;
  let actual = -1;
  let trozoMarcado: TrozoDeCompases | null = null;
  let gesto: Gesto | null = null;

  /** Fuera de la canción, el compás del extremo. */
  function compasEn(segundo: number): number {
    const indice = compases.findIndex(({ inicio, duracion }) => segundo < inicio + duracion);
    return indice === -1 ? compases.length - 1 : indice;
  }

  /** El último que empieza antes: un compás sin duración empieza a la vez que el siguiente. */
  function anteriorAlActual(): number {
    let indice = actual;
    while (indice > 0 && compases[indice]!.inicio === compases[actual]!.inicio) indice--;
    return indice;
  }

  function compasBajoElPuntero({ clientX }: PointerEvent): number {
    const { left, width } = elemento.getBoundingClientRect();
    return compasEn(((clientX - left) / width) * total);
  }

  /** Mientras se arrastra, se ve el trozo que se formaría al soltar. */
  function pintarTrozo(): void {
    const trozo = gesto?.trozo ?? trozoMarcado;
    bloques.forEach((bloque, indice) => {
      bloque.classList.toggle('en-trozo', trozo !== null && indice >= trozo.desde && indice <= trozo.hasta);
    });
  }

  function seguirGesto(evento: PointerEvent): void {
    if (gesto?.puntero !== evento.pointerId) return;
    const distancia = Math.hypot(evento.clientX - gesto.x, evento.clientY - gesto.y);
    if (!gesto.trozo && distancia < DISTANCIA_DE_ARRASTRE) return;
    const bajoElPuntero = compasBajoElPuntero(evento);
    gesto.trozo = {
      desde: Math.min(gesto.pulsado, bajoElPuntero),
      hasta: Math.max(gesto.pulsado, bajoElPuntero),
    };
    pintarTrozo();
  }

  function terminarGesto(): void {
    gesto = null;
    pintarTrozo();
  }

  elemento.addEventListener('pointerdown', (evento) => {
    // Mientras dura un gesto, los demás dedos no cuentan.
    if (evento.button !== 0 || (gesto && gesto.puntero !== evento.pointerId)) return;
    elemento.setPointerCapture(evento.pointerId);
    gesto = {
      puntero: evento.pointerId,
      x: evento.clientX,
      y: evento.clientY,
      pulsado: compasBajoElPuntero(evento),
    };
  });
  elemento.addEventListener('pointermove', seguirGesto);
  elemento.addEventListener('pointerup', (evento) => {
    seguirGesto(evento);
    if (gesto?.puntero !== evento.pointerId) return;
    const { pulsado, trozo } = gesto;
    terminarGesto();
    if (trozo) marcarTrozo(trozo.desde, trozo.hasta);
    else saltar(pulsado);
  });
  // La captura se pierde, por ejemplo, si el minimapa se oculta a mitad del gesto.
  for (const tipo of ['pointercancel', 'lostpointercapture'] as const) {
    elemento.addEventListener(tipo, ({ pointerId }) => {
      if (gesto?.puntero === pointerId) terminarGesto();
    });
  }
  elemento.addEventListener('keydown', ({ key }) => {
    if (key === 'ArrowLeft') saltar(anteriorAlActual());
    if (key === 'ArrowRight' && actual < compases.length - 1) saltar(actual + 1);
  });

  return {
    elemento,
    mostrar(limites, eventos) {
      compases = resumirCompases(limites, eventos);
      total = limites.at(-1) ?? 0;
      actual = -1;
      elemento.setAttribute('aria-valuemax', String(compases.length));
      dibujo.setAttribute('viewBox', `0 0 ${total} 1`);
      bloques = compases.map(({ inicio, duracion, altura }) => {
        const bloque = document.createElementNS(SVG, 'rect');
        const alto = Math.max(altura, ALTURA_MINIMA);
        // El hueco de la derecha separa los bloques.
        const medidas = { x: inicio, y: 1 - alto, width: duracion * 0.92, height: alto };
        for (const [nombre, valor] of Object.entries(medidas)) bloque.setAttribute(nombre, String(valor));
        return bloque;
      });
      dibujo.replaceChildren(...bloques);
      terminarGesto();
    },
    avanzar(segundo, texto) {
      const avance = `${total === 0 ? 0 : (segundo / total) * 100}%`;
      if (elemento.style.getPropertyValue('--avance') !== avance) elemento.style.setProperty('--avance', avance);
      if (elemento.getAttribute('aria-valuetext') !== texto) elemento.setAttribute('aria-valuetext', texto);

      const nuevo = compasEn(segundo);
      if (nuevo === actual) return;
      actual = nuevo;
      elemento.setAttribute('aria-valuenow', String(actual + 1));
      bloques.forEach((bloque, indice) => {
        bloque.classList.toggle('pasado', indice < actual);
        bloque.classList.toggle('actual', indice === actual);
      });
    },
    mostrarTrozo(trozo) {
      trozoMarcado = trozo;
      pintarTrozo();
    },
  };
}
