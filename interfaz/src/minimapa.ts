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

export interface Minimapa {
  elemento: HTMLElement;
  /** Dibuja la canción entera, vista desde una pista. */
  mostrar(limites: number[], eventos: Evento[]): void;
  /** Se llama en cada fotograma. `texto` dice por dónde va a quien no ve el dibujo. */
  avanzar(segundo: number, texto: string): void;
}

const SVG = 'http://www.w3.org/2000/svg';
/** Para que un compás sin notas también se vea. */
const ALTURA_MINIMA = 0.06;

export function crearMinimapa(): Minimapa {
  const elemento = document.createElement('div');
  elemento.className = 'minimapa';
  elemento.setAttribute('role', 'progressbar');
  elemento.setAttribute('aria-label', 'Avance de la canción');
  const dibujo = document.createElementNS(SVG, 'svg');
  dibujo.setAttribute('preserveAspectRatio', 'none');
  dibujo.setAttribute('aria-hidden', 'true');
  elemento.append(dibujo);

  let compases: ResumenDeCompas[] = [];
  let bloques: SVGRectElement[] = [];
  let total = 0;
  let actual = -1;

  return {
    elemento,
    mostrar(limites, eventos) {
      compases = resumirCompases(limites, eventos);
      total = limites.at(-1) ?? 0;
      actual = -1;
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
    },
    avanzar(segundo, texto) {
      const avance = total === 0 ? 0 : (segundo / total) * 100;
      elemento.style.setProperty('--avance', `${avance}%`);
      cambiarAtributo(elemento, 'aria-valuenow', String(Math.floor(avance)));
      cambiarAtributo(elemento, 'aria-valuetext', texto);

      const siguiente = compases.findIndex(({ inicio, duracion }) => segundo < inicio + duracion);
      const nuevo = siguiente === -1 ? compases.length - 1 : siguiente;
      if (nuevo === actual) return;
      actual = nuevo;
      bloques.forEach((bloque, indice) => {
        bloque.classList.toggle('pasado', indice < actual);
        bloque.classList.toggle('actual', indice === actual);
      });
    },
  };
}

function cambiarAtributo(elemento: Element, nombre: string, valor: string): void {
  if (elemento.getAttribute(nombre) !== valor) elemento.setAttribute(nombre, valor);
}
