import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  abrir,
  abrirQuinteto,
  abrirRepeticiones,
  boton,
  buscarBoton,
  compasVisible,
  desactivarCuenta,
  elegir,
  fotograma,
  iniciar,
  minimapa,
  pasan,
  pulsar,
  raiz,
  seVe,
  textoDe,
  vista,
} from './ayudas-pantalla';

// El módulo real carga Three.js. La pantalla usa la autopista del entorno.
vi.mock('../src/autopista', () => ({
  SinDibujo3D: class SinDibujo3D extends Error {},
  crearAutopista: () => {
    throw new Error('La pantalla tiene que usar la autopista del entorno');
  },
}));

beforeEach(() => iniciar());

/** Lo que duran las partituras de prueba, en segundos. */
const REPETICIONES = 24;
const QUINTETO = 50 / 3;
const ANACRUSA = 5.5;

const PIXELES_POR_SEGUNDO = 20;

/** Aprieta en un segundo de la canción y suelta en otro. */
function arrastrar(desde: number, hasta: number, duracion: number): void {
  const elemento = minimapa();
  // jsdom no calcula medidas ni captura el puntero.
  elemento.getBoundingClientRect = () => new DOMRect(0, 0, duracion * PIXELES_POR_SEGUNDO, 40);
  elemento.setPointerCapture = () => {};
  elemento.releasePointerCapture = () => {};
  elemento.hasPointerCapture = () => true;
  const puntero = (tipo: string, segundo: number, button: number, buttons: number): void => {
    const clientX = segundo * PIXELES_POR_SEGUNDO;
    const evento = new MouseEvent(tipo, { bubbles: true, cancelable: true, clientX, button, buttons });
    Object.defineProperties(evento, { pointerId: { value: 1 }, isPrimary: { value: true }, pointerType: { value: 'mouse' } });
    elemento.dispatchEvent(evento);
  };
  puntero('pointerdown', desde, 0, 1);
  if (hasta !== desde) puntero('pointermove', hasta, -1, 1);
  puntero('pointerup', hasta, 0, 0);
  fotograma();
}

const pulsarMinimapa = (segundo: number, duracion: number) => arrastrar(segundo, segundo, duracion);

function tecla(key: string): void {
  minimapa().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  fotograma();
}

/** Orden, desde 0, de los bloques que el minimapa muestra como trozo. */
const bloquesDelTrozo = () =>
  [...minimapa().querySelectorAll('rect')].flatMap((bloque, indice) =>
    bloque.classList.contains('en-trozo') ? [indice] : [],
  );

/** Segundo de la canción en `repeticiones.gp`, donde todos los compases duran 2: el compás actual y lo que le falta. */
function segundo(): number {
  const faltan = vista().limitesDeCompas.find((limite) => limite > 0.001);
  if (faltan === undefined) throw new Error('La canción ha terminado');
  return Number(minimapa().getAttribute('aria-valuenow')) * 2 - faltan;
}

const estado = () => ({ segundo: segundo(), enMarcha: buscarBoton('Pausar') !== undefined });
const en = (esperado: number, enMarcha: boolean) => ({ segundo: expect.closeTo(esperado, 3), enMarcha });

/** El número de la cuenta atrás, o null si no se ve. */
function cuenta(): string | null {
  const elemento = raiz.querySelector('.cuenta-atras');
  return elemento && seVe(elemento) ? textoDe(elemento) : null;
}

function velocidad(): HTMLInputElement {
  const control = raiz.querySelector<HTMLInputElement>('input[type="range"][aria-label="Velocidad"]');
  if (!control || !seVe(control)) throw new Error('No se ve el control de la velocidad');
  return control;
}

function ponerVelocidad(porcentaje: number): void {
  const control = velocidad();
  control.value = String(porcentaje);
  control.dispatchEvent(new Event('input', { bubbles: true }));
  control.dispatchEvent(new Event('change', { bubbles: true }));
  fotograma();
}

/** Los porcentajes escritos en la pantalla. */
const porcentajesVisibles = () =>
  [...raiz.querySelectorAll('*')]
    .filter((elemento) => elemento.children.length === 0 && seVe(elemento))
    .map(textoDe)
    .filter((texto) => /^\d+ %$/.test(texto));

const cuentaActivada = () => boton('Cuenta atrás').getAttribute('aria-pressed');

describe('4.3 Saltar y repetir', () => {
  it('Pulsar: en pausa, el quinto bloque del minimapa lleva al segundo 8 y no marca ningún trozo', async () => {
    await abrirRepeticiones();
    elegir('Guitarra');

    pulsarMinimapa(9, REPETICIONES);

    expect(estado()).toEqual(en(8, false));
    expect(compasVisible()).toBe('Compás 1 de 8');
    expect(bloquesDelTrozo()).toEqual([]);
    expect(buscarBoton('Quitar repetición')).toBeUndefined();
  });

  it('Saltar en marcha: del segundo 1 al 6 sin cuenta atrás, y un segundo después está en 7', async () => {
    await abrirRepeticiones();
    elegir('Guitarra');
    pulsar('Reproducir');
    pasan(3);
    expect(estado()).toEqual(en(1, true));

    pulsarMinimapa(7, REPETICIONES);

    expect(cuenta()).toBeNull();
    expect(estado()).toEqual(en(6, true));
    pasan(1);
    expect(estado()).toEqual(en(7, true));
  });

  it('Flechas: desde el quinto bloque, la canción pasa por los segundos 10, 8 y 6', async () => {
    await abrirRepeticiones();
    elegir('Guitarra');
    pulsarMinimapa(9, REPETICIONES);

    tecla('ArrowRight');
    expect(estado()).toEqual(en(10, false));
    tecla('ArrowLeft');
    expect(estado()).toEqual(en(8, false));
    tecla('ArrowLeft');
    expect(estado()).toEqual(en(6, false));
  });

  it('Del compás 5 al 3: marcarlo lleva la canción al segundo 4 y, 7 segundos después de reproducir, está en 5', async () => {
    await abrirRepeticiones();
    elegir('Guitarra');
    desactivarCuenta();

    arrastrar(9, 5, REPETICIONES);

    expect(bloquesDelTrozo()).toEqual([2, 3, 4]);
    expect(estado()).toEqual(en(4, false));
    pulsar('Reproducir');
    pasan(7);
    expect(estado()).toEqual(en(5, true));
  });

  it('Trozo sobre una repetición de la partitura: se ven los compases escritos 4, 1 y otra vez 4', async () => {
    await abrirRepeticiones();
    elegir('Guitarra');
    desactivarCuenta();
    // El cuarto y el quinto que se tocan, de 2 segundos cada uno.
    arrastrar(7, 9, REPETICIONES);
    pulsar('Reproducir');

    const vistos = [compasVisible()];
    for (let vuelta = 0; vuelta < 2; vuelta++) {
      pasan(2);
      vistos.push(compasVisible());
    }
    expect(vistos).toEqual(['Compás 4 de 8', 'Compás 1 de 8', 'Compás 4 de 8']);
  });

  it('Quitar el trozo: en el segundo 9 no mueve la canción, 2 segundos después está en 11 y el botón no se ve', async () => {
    await abrirRepeticiones();
    elegir('Guitarra');
    desactivarCuenta();
    expect(buscarBoton('Quitar repetición')).toBeUndefined();
    arrastrar(5, 9, REPETICIONES);
    pulsar('Reproducir');
    pasan(5);

    pulsar('Quitar repetición');

    expect(estado()).toEqual(en(9, true));
    expect(buscarBoton('Quitar repetición')).toBeUndefined();
    expect(bloquesDelTrozo()).toEqual([]);
    pasan(2);
    expect(estado()).toEqual(en(11, true));
  });

  it('Cambiar de pista y de archivo: el trozo sigue con el bajo y la batería, y el archivo nuevo no tiene', async () => {
    await abrirQuinteto();
    elegir('Guitarra solista');
    desactivarCuenta();
    // Los compases 3 y 4 van del segundo 4,000 al 9,333.
    arrastrar(5, 8, QUINTETO);
    expect(bloquesDelTrozo()).toEqual([2, 3]);

    elegir('Batería');
    expect(buscarBoton('Quitar repetición')).toBeDefined();

    elegir('Bajo');
    expect(buscarBoton('Quitar repetición')).toBeDefined();
    expect(bloquesDelTrozo()).toEqual([2, 3]);
    pulsar('Reproducir');
    pasan(5);
    expect(compasVisible()).toBe('Compás 4 de 8');
    pasan(1);
    expect(compasVisible()).toBe('Compás 3 de 8');

    await abrirRepeticiones();
    elegir('Guitarra');
    expect(buscarBoton('Quitar repetición')).toBeUndefined();
    expect(bloquesDelTrozo()).toEqual([]);
    pulsar('Reproducir');
    pasan(11);
    expect(estado()).toEqual(en(11, true));
  });
});

describe('4.4 Velocidad', () => {
  it('Valores del control: del 50 al 100 % en pasos de 5, al 100 % al principio, y se ve el elegido', async () => {
    await abrirRepeticiones();
    elegir('Guitarra');

    const { min, max, step, value } = velocidad();
    expect({ min, max, step, value }).toEqual({ min: '50', max: '100', step: '5', value: '100' });
    expect(porcentajesVisibles()).toEqual(['100 %']);

    for (const porcentaje of [50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100]) {
      ponerVelocidad(porcentaje);
      expect(velocidad().value).toBe(String(porcentaje));
      expect(porcentajesVisibles()).toEqual([`${porcentaje} %`]);
    }
  });

  it('Cambiar en marcha: al elegir el 50 % sigue en el segundo 3 y 2 segundos después está en 4', async () => {
    await abrirRepeticiones();
    elegir('Guitarra');
    desactivarCuenta();
    pulsar('Reproducir');
    pasan(3);

    ponerVelocidad(50);

    expect(estado()).toEqual(en(3, true));
    pasan(2);
    expect(estado()).toEqual(en(4, true));
  });

  it('Notas a la vista: al 50 % se ven las de los 3 segundos de canción siguientes', async () => {
    await abrirRepeticiones();
    elegir('Guitarra');
    desactivarCuenta();
    ponerVelocidad(50);
    pulsar('Reproducir');
    pasan(2.25);
    expect(estado()).toEqual(en(1.125, true));

    // Hay una nota cada medio segundo: se ve la del 4,000 y todavía no la del 4,500.
    const ultima = Math.max(...vista().notas.map(({ faltan }) => faltan));
    expect(ultima).toBeCloseTo(2.875, 3);
  });

  it('Otra pista y otro archivo: la velocidad sigue al 70 % en los dos casos', async () => {
    await abrirQuinteto();
    elegir('Guitarra solista');
    desactivarCuenta();
    ponerVelocidad(70);

    elegir('Bajo');
    expect(velocidad().value).toBe('70');
    expect(porcentajesVisibles()).toEqual(['70 %']);

    await abrirRepeticiones();
    elegir('Guitarra');
    expect(velocidad().value).toBe('70');
    expect(porcentajesVisibles()).toEqual(['70 %']);
    pulsar('Reproducir');
    pasan(5);
    expect(estado()).toEqual(en(3.5, true));
  });
});

describe('4.4 Cuenta atrás', () => {
  it('Empezar un 4/4: se ve 4, 3, 2 y 1 con la canción en 0, y a los 3 segundos está en 1 y sin cuenta', async () => {
    await abrirRepeticiones();
    elegir('Guitarra');
    expect(cuenta()).toBeNull();

    pulsar('Reproducir');
    pasan(0.25);
    for (const numero of ['4', '3', '2', '1']) {
      expect(cuenta()).toBe(numero);
      // En marcha: el botón dice «Pausar» durante la cuenta.
      expect(estado()).toEqual(en(0, true));
      pasan(0.5);
    }

    expect(cuenta()).toBeNull();
    pasan(0.75);
    expect(estado()).toEqual(en(1, true));
  });

  it('Vuelta del trozo: al llegar al final cuenta de 4 a 1 en el segundo 4, y 3 segundos después está en 5', async () => {
    await abrirRepeticiones();
    elegir('Guitarra');
    arrastrar(5, 9, REPETICIONES);
    pulsar('Reproducir');
    // 2 segundos de cuenta y 6 de trozo.
    pasan(7.75);
    expect(cuenta()).toBeNull();
    expect(estado()).toEqual(en(9.75, true));

    pasan(0.5);
    for (const numero of ['4', '3', '2', '1']) {
      expect(cuenta()).toBe(numero);
      expect(estado()).toEqual(en(4, true));
      pasan(0.5);
    }

    expect(cuenta()).toBeNull();
    pasan(0.75);
    expect(estado()).toEqual(en(5, true));
  });

  it('Pausar durante la cuenta: desaparece, la canción no se mueve y al reproducir empieza en el 4', async () => {
    await abrirRepeticiones();
    elegir('Guitarra');
    pulsarMinimapa(5, REPETICIONES);
    pulsar('Reproducir');
    pasan(1.25);
    expect(cuenta()).toBe('2');

    pulsar('Pausar');

    expect(cuenta()).toBeNull();
    expect(estado()).toEqual(en(4, false));
    pasan(5);
    expect(estado()).toEqual(en(4, false));
    pulsar('Reproducir');
    expect(cuenta()).toBe('4');
  });

  it('Compás de 6/8: cuenta de 6 a 1, un cuarto de segundo cada número', async () => {
    await abrir('anacrusa.gp', 'Con anacrusa');
    elegir('Guitarra');
    // El compás de 6/8 es el último y empieza en el segundo 4,000.
    pulsarMinimapa(4.5, ANACRUSA);
    expect(compasVisible()).toBe('Compás 4 de 4');

    pulsar('Reproducir');
    pasan(0.125);
    for (const numero of ['6', '5', '4', '3', '2', '1']) {
      expect(cuenta()).toBe(numero);
      pasan(0.25);
    }
    expect(cuenta()).toBeNull();
  });

  it('Batería: también se ve la cuenta', async () => {
    await abrirQuinteto();
    elegir('Batería');

    pulsar('Reproducir');

    expect(cuenta()).toBe('4');
    pasan(1.75);
    expect(cuenta()).toBe('1');
    pasan(0.5);
    expect(cuenta()).toBeNull();
  });

  it('Reproducir sin cuenta: está activada al principio y, al desactivarla, un segundo después está en 1', async () => {
    await abrirRepeticiones();
    elegir('Guitarra');
    expect(cuentaActivada()).toBe('true');

    pulsar('Cuenta atrás');

    expect(cuentaActivada()).toBe('false');
    pulsar('Reproducir');
    expect(cuenta()).toBeNull();
    pasan(1);
    expect(cuenta()).toBeNull();
    expect(estado()).toEqual(en(1, true));

    pulsar('Pausar');
    pulsar('Cuenta atrás');
    expect(cuentaActivada()).toBe('true');
    pulsar('Reproducir');
    expect(cuenta()).toBe('4');
  });

  it('Otra pista y otro archivo: la cuenta atrás sigue desactivada en los dos casos', async () => {
    await abrirQuinteto();
    elegir('Guitarra solista');
    desactivarCuenta();

    elegir('Bajo');
    expect(cuentaActivada()).toBe('false');

    await abrirRepeticiones();
    elegir('Guitarra');
    expect(cuentaActivada()).toBe('false');
    pulsar('Reproducir');
    pasan(1);
    expect(cuenta()).toBeNull();
    expect(estado()).toEqual(en(1, true));
  });
});
