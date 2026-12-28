import { describe, expect, it, vi } from 'vitest';
import type { Evento } from '../src/linea-de-tiempo';
import { crearMinimapa, resumirCompases } from '../src/minimapa';

const eventos = (...inicios: number[]): Evento[] =>
  inicios.map((inicio) => ({ inicio, duracion: 0.1, cuerda: 1, traste: 1, muerta: false }));

describe('Resumen de los compases', () => {
  it('la altura es la cantidad de ataques por segundo, comparada con la del compás más cargado', () => {
    expect(resumirCompases([0, 2, 4, 8], eventos(0, 0.5, 1, 1.5, 2, 3, 4, 5, 6, 7))).toEqual([
      { inicio: 0, duracion: 2, altura: 1 },
      { inicio: 2, duracion: 2, altura: 0.5 },
      { inicio: 4, duracion: 4, altura: 0.5 },
    ]);
  });

  it('un acorde cuenta como un solo ataque y un compás sin notas queda a cero', () => {
    const alturas = resumirCompases([0, 2, 4, 6], eventos(0, 0, 0, 2, 3)).map(({ altura }) => altura);
    expect(alturas).toEqual([0.5, 1, 0]);
  });

  it('un compás sin duración, como una anacrusa vacía, no estropea los demás', () => {
    expect(resumirCompases([0, 0, 2, 4], eventos(0, 1, 2)).map(({ altura }) => altura)).toEqual([0, 1, 0.5]);
  });

  it('una pista sin notas queda toda a cero', () => {
    expect(resumirCompases([0, 2], []).map(({ altura }) => altura)).toEqual([0]);
  });

  it('un adorno antes del primer compás cuenta en el primero', () => {
    expect(resumirCompases([0.1, 2.1, 4.1], eventos(0, 0.1, 2.1)).map(({ altura }) => altura)).toEqual([1, expect.closeTo(0.5, 6)]);
  });
});

/** El minimapa no empieza en el borde de la ventana, para que se note si se olvida restarlo. */
const IZQUIERDA = 100;
const PIXELES_POR_SEGUNDO = 20;

/** Con compases de 2 segundos, cada bloque mide 40 píxeles, hueco incluido. */
const compasesDeDosSegundos = (cuantos: number): number[] => Array.from({ length: cuantos + 1 }, (_, indice) => indice * 2);

function montar(limites: number[]) {
  const saltar = vi.fn<(indice: number) => void>();
  const marcarTrozo = vi.fn<(desde: number, hasta: number) => void>();
  const minimapa = crearMinimapa({ saltar, marcarTrozo });
  const { elemento } = minimapa;
  // jsdom no calcula medidas ni captura el puntero.
  const ancho = limites.at(-1)! * PIXELES_POR_SEGUNDO;
  elemento.getBoundingClientRect = () => new DOMRect(IZQUIERDA, 0, ancho, 40);
  elemento.setPointerCapture = () => {};
  elemento.releasePointerCapture = () => {};
  elemento.hasPointerCapture = () => true;
  minimapa.mostrar(limites, []);
  minimapa.avanzar(0, '');

  /** `x` son píxeles desde el borde izquierdo del minimapa. */
  const puntero = (tipo: string, x: number, button: number, buttons: number): void => {
    const evento = new MouseEvent(tipo, { bubbles: true, cancelable: true, clientX: IZQUIERDA + x, button, buttons });
    Object.defineProperties(evento, { pointerId: { value: 1 }, isPrimary: { value: true }, pointerType: { value: 'mouse' } });
    elemento.dispatchEvent(evento);
  };
  return {
    minimapa,
    elemento,
    saltar,
    marcarTrozo,
    apretar: (x: number, boton = 0) => puntero('pointerdown', x, boton, boton === 2 ? 2 : 1),
    mover: (x: number, buttons = 1) => puntero('pointermove', x, -1, buttons),
    soltar: (x: number, boton = 0) => puntero('pointerup', x, boton, 0),
    cancelar: () => puntero('pointercancel', 0, -1, 0),
    tecla: (key: string) => elemento.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })),
    enTrozo: () =>
      [...elemento.querySelectorAll('rect')].flatMap((bloque, indice) =>
        bloque.classList.contains('en-trozo') ? [indice] : [],
      ),
  };
}

describe('Minimapa', () => {
  it('pinta un bloque por compás y marca por dónde va', () => {
    const { minimapa, elemento } = montar([0, 2, 4, 8]);
    minimapa.avanzar(2, 'Compás 2 de 3');

    expect(elemento.querySelectorAll('rect')).toHaveLength(3);
    expect(elemento.style.getPropertyValue('--avance')).toBe('25%');
    expect([...elemento.querySelectorAll('rect')].map((bloque) => bloque.classList.contains('actual'))).toEqual([
      false,
      true,
      false,
    ]);
  });
});

describe('Moverse con el minimapa', () => {
  it('Pulsar: mover 4 píxeles antes de soltar salta al compás pulsado y no marca ningún trozo', () => {
    const { apretar, mover, soltar, saltar, marcarTrozo } = montar(compasesDeDosSegundos(12));
    // Los 4 píxeles acaban en el sexto bloque: cuenta el que se pulsó.
    apretar(198);
    mover(202);
    expect(saltar).not.toHaveBeenCalled();
    soltar(202);

    expect(saltar.mock.calls).toEqual([[4]]);
    expect(marcarTrozo).not.toHaveBeenCalled();
  });

  it('Pulsar: con compases de distinto largo, el hueco entre bloques es del bloque de su izquierda', () => {
    const { apretar, soltar, saltar } = montar([0, 2, 4, 8]);
    for (const x of [39, 41, 159]) {
      apretar(x);
      soltar(x);
    }

    expect(saltar.mock.calls).toEqual([[0], [1], [2]]);
  });

  it.each([
    ['del tercer bloque al quinto', 100, 180],
    ['del quinto bloque al tercero', 180, 100],
  ])('Arrastrar en los dos sentidos: %s marca el mismo trozo, al soltar', (_, desde, hasta) => {
    const { apretar, mover, soltar, saltar, marcarTrozo } = montar(compasesDeDosSegundos(8));
    apretar(desde);
    mover(140);
    mover(hasta);
    expect(marcarTrozo).not.toHaveBeenCalled();
    soltar(hasta);

    expect(marcarTrozo.mock.calls).toEqual([[2, 4]]);
    expect(saltar).not.toHaveBeenCalled();
  });

  it.each([
    ['a la derecha', 105],
    ['a la izquierda', 95],
  ])('Trozo de un solo compás: mover 5 píxeles %s sin salir del tercer bloque lo marca', (_, hasta) => {
    const { apretar, mover, soltar, saltar, marcarTrozo } = montar(compasesDeDosSegundos(8));
    apretar(100);
    mover(hasta);
    soltar(hasta);

    expect(marcarTrozo.mock.calls).toEqual([[2, 2]]);
    expect(saltar).not.toHaveBeenCalled();
  });

  it('Arrastrar: sigue siendo arrastrar aunque se vuelva al punto inicial', () => {
    const { apretar, mover, soltar, saltar, marcarTrozo } = montar(compasesDeDosSegundos(8));
    apretar(100);
    mover(140);
    mover(100);
    soltar(100);

    expect(marcarTrozo.mock.calls).toEqual([[2, 2]]);
    expect(saltar).not.toHaveBeenCalled();
  });

  it.each([
    ['por la derecha', 900, [2, 7]],
    ['por la izquierda', -60, [0, 2]],
  ])('Arrastrar: al soltar fuera %s cuenta el bloque del extremo', (_, hasta, trozo) => {
    const { apretar, mover, soltar, marcarTrozo } = montar(compasesDeDosSegundos(8));
    apretar(100);
    mover(hasta);
    soltar(hasta);

    expect(marcarTrozo.mock.calls).toEqual([trozo]);
  });

  it('Arrastrar: mientras se arrastra se ve qué bloques formarían el trozo', () => {
    const { apretar, mover, enTrozo } = montar(compasesDeDosSegundos(8));
    apretar(100);
    mover(180);
    expect(enTrozo()).toEqual([2, 3, 4]);
    mover(60);
    expect(enTrozo()).toEqual([1, 2]);
  });

  it('si el navegador cancela el gesto, no pasa nada y se vuelve a ver el trozo de antes', () => {
    const { minimapa, apretar, mover, soltar, cancelar, saltar, marcarTrozo, enTrozo } = montar(compasesDeDosSegundos(8));
    minimapa.mostrarTrozo({ desde: 5, hasta: 6 });
    apretar(100);
    mover(180);
    expect(enTrozo()).toEqual([2, 3, 4]);
    cancelar();
    soltar(180);

    expect(enTrozo()).toEqual([5, 6]);
    expect(saltar).not.toHaveBeenCalled();
    expect(marcarTrozo).not.toHaveBeenCalled();
  });

  it('solo cuenta el botón principal, y pasar por encima sin apretar no hace nada', () => {
    const { apretar, mover, soltar, saltar, marcarTrozo, enTrozo } = montar(compasesDeDosSegundos(8));
    apretar(100, 2);
    mover(180, 2);
    expect(enTrozo()).toEqual([]);
    soltar(180, 2);
    mover(20, 0);
    mover(180, 0);
    expect(enTrozo()).toEqual([]);
    expect(saltar).not.toHaveBeenCalled();
    expect(marcarTrozo).not.toHaveBeenCalled();

    // El botón principal sí funciona después.
    apretar(100);
    soltar(100);
    expect(saltar.mock.calls).toEqual([[2]]);
  });

  it('el minimapa muestra qué bloques forman el trozo, también al volver a dibujarse, hasta que se quita', () => {
    const { minimapa, enTrozo } = montar(compasesDeDosSegundos(8));
    minimapa.mostrarTrozo({ desde: 2, hasta: 4 });
    expect(enTrozo()).toEqual([2, 3, 4]);

    minimapa.mostrar(compasesDeDosSegundos(8), eventos(0, 2, 3));
    expect(enTrozo()).toEqual([2, 3, 4]);

    minimapa.mostrarTrozo(null);
    expect(enTrozo()).toEqual([]);
  });
});

describe('Minimapa con teclado y lector de pantalla', () => {
  it('es un control deslizante con foco que dice en qué compás está la canción', () => {
    const { minimapa, elemento } = montar([0, 2, 4, 8]);
    minimapa.avanzar(2, 'Compás 2 de 3');

    expect(elemento.getAttribute('role')).toBe('slider');
    expect(elemento.getAttribute('tabindex')).toBe('0');
    expect(elemento.getAttribute('aria-valuemin')).toBe('1');
    expect(elemento.getAttribute('aria-valuemax')).toBe('3');
    expect(elemento.getAttribute('aria-valuenow')).toBe('2');
    expect(elemento.getAttribute('aria-valuetext')).toBe('Compás 2 de 3');
  });

  it('Flechas: la derecha salta al compás siguiente y la izquierda al anterior', () => {
    const { minimapa, tecla, saltar } = montar(compasesDeDosSegundos(12));
    // Quien usa el minimapa mueve la canción al compás pedido.
    saltar.mockImplementation((indice) => minimapa.avanzar(indice * 2, ''));
    minimapa.avanzar(8, '');
    tecla('ArrowRight');
    tecla('ArrowLeft');
    tecla('ArrowLeft');

    expect(saltar.mock.calls).toEqual([[5], [4], [3]]);
  });

  it('Flechas: a mitad de un compás, la izquierda va al anterior', () => {
    const { minimapa, tecla, saltar } = montar(compasesDeDosSegundos(12));
    minimapa.avanzar(9.5, '');
    tecla('ArrowLeft');

    expect(saltar.mock.calls).toEqual([[3]]);
  });

  it('Flechas: en el primer compás la izquierda va a su principio y en el último la derecha no hace nada', () => {
    const { minimapa, tecla, saltar } = montar(compasesDeDosSegundos(12));
    minimapa.avanzar(1, '');
    tecla('ArrowLeft');
    expect(saltar.mock.calls).toEqual([[0]]);

    saltar.mockClear();
    minimapa.avanzar(23, '');
    tecla('ArrowRight');
    expect(saltar).not.toHaveBeenCalled();
  });
});

describe('Gestos que se cruzan o se quedan a medias', () => {
  const conPuntero = (elemento: HTMLElement, tipo: string, pointerId: number, x: number) =>
    elemento.dispatchEvent(
      Object.assign(new MouseEvent(tipo, { clientX: IZQUIERDA + x, button: tipo === 'pointermove' ? -1 : 0, bubbles: true }), { pointerId }),
    );

  it('un segundo dedo no cambia ni corta el gesto del primero', () => {
    const { elemento, saltar, marcarTrozo } = montar(compasesDeDosSegundos(8));
    conPuntero(elemento, 'pointerdown', 1, 100);
    conPuntero(elemento, 'pointerdown', 2, 300);
    conPuntero(elemento, 'pointermove', 2, 340);
    conPuntero(elemento, 'pointercancel', 2, 0);
    conPuntero(elemento, 'pointerup', 1, 100);

    expect(saltar.mock.calls).toEqual([[2]]);
    expect(marcarTrozo).not.toHaveBeenCalled();
  });

  it('mostrar otra canción descarta el gesto a medias', () => {
    const { minimapa, apretar, mover, soltar, enTrozo, saltar, marcarTrozo } = montar(compasesDeDosSegundos(8));
    apretar(100);
    mover(180);
    minimapa.mostrar([0, 2, 4, 6], []);
    mover(220);
    soltar(220);

    expect(enTrozo()).toEqual([]);
    expect(saltar).not.toHaveBeenCalled();
    expect(marcarTrozo).not.toHaveBeenCalled();
  });

  it('perder la captura del puntero descarta el gesto', () => {
    const { elemento, apretar, mover, enTrozo } = montar(compasesDeDosSegundos(8));
    apretar(100);
    mover(180);
    conPuntero(elemento, 'lostpointercapture', 1, 0);

    expect(enTrozo()).toEqual([]);
  });
});

it('la flecha izquierda pasa de largo los compases sin duración', () => {
  const { minimapa, tecla, saltar } = montar([0, 0, 2, 2, 4, 6]);
  minimapa.avanzar(2, 'Compás 3 de 5');
  tecla('ArrowLeft');

  expect(saltar.mock.calls).toEqual([[1]]);
});
