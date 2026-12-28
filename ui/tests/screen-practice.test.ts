import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  open,
  openQuintet,
  openRepeats,
  button,
  findButton,
  visibleBar,
  disableCountIn,
  select,
  frame,
  startApp,
  minimap,
  elapse,
  click,
  root,
  isVisible,
  textOf,
  view,
} from './screen-helpers';

// El módulo real carga Three.js. La pantalla usa la autopista del entorno.
vi.mock('../src/highway', () => ({
  No3DError: class No3DError extends Error {},
  createHighway: () => {
    throw new Error('La pantalla tiene que usar la autopista del entorno');
  },
}));

beforeEach(() => startApp());

/** Lo que duran las partituras de prueba, en segundos. */
const REPEATS = 24;
const QUINTET = 50 / 3;
const PICKUP = 5.5;

const PIXELS_PER_SECOND = 20;

/** Aprieta en un segundo de la canción y suelta en otro. */
function drag(from: number, to: number, duration: number): void {
  const element = minimap();
  // jsdom no calcula medidas ni captura el puntero.
  element.getBoundingClientRect = () => new DOMRect(0, 0, duration * PIXELS_PER_SECOND, 40);
  element.setPointerCapture = () => {};
  element.releasePointerCapture = () => {};
  element.hasPointerCapture = () => true;
  const pointer = (kind: string, seconds: number, button: number, buttons: number): void => {
    const clientX = seconds * PIXELS_PER_SECOND;
    const event = new MouseEvent(kind, { bubbles: true, cancelable: true, clientX, button, buttons });
    Object.defineProperties(event, { pointerId: { value: 1 }, isPrimary: { value: true }, pointerType: { value: 'mouse' } });
    element.dispatchEvent(event);
  };
  pointer('pointerdown', from, 0, 1);
  if (to !== from) pointer('pointermove', to, -1, 1);
  pointer('pointerup', to, 0, 0);
  frame();
}

const clickMinimap = (seconds: number, duration: number) => drag(seconds, seconds, duration);

function pressKey(key: string): void {
  minimap().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  frame();
}

/** Orden, desde 0, de los bloques que el minimapa muestra como trozo. */
const loopBlocks = () =>
  [...minimap().querySelectorAll('rect')].flatMap((block, index) =>
    block.classList.contains('in-loop') ? [index] : [],
  );

/** Segundo de la canción en `repeats.gp`, donde todos los compases duran 2: el compás actual y lo que le falta. */
function seconds(): number {
  const timeLeft = view().barBoundaries.find((limit) => limit > 0.001);
  if (timeLeft === undefined) throw new Error('La canción ha terminado');
  return Number(minimap().getAttribute('aria-valuenow')) * 2 - timeLeft;
}

const state = () => ({ seconds: seconds(), isPlaying: findButton('Pausar') !== undefined });
const at = (expected: number, isPlaying: boolean) => ({ seconds: expect.closeTo(expected, 3), isPlaying });

/** El número de la cuenta atrás, o null si no se ve. */
function countIn(): string | null {
  const element = root.querySelector('.count-in');
  return element && isVisible(element) ? textOf(element) : null;
}

function speed(): HTMLInputElement {
  const control = root.querySelector<HTMLInputElement>('input[type="range"][aria-label="Velocidad"]');
  if (!control || !isVisible(control)) throw new Error('No se ve el control de la velocidad');
  return control;
}

function chooseSpeed(percentage: number): void {
  const control = speed();
  control.value = String(percentage);
  control.dispatchEvent(new Event('input', { bubbles: true }));
  control.dispatchEvent(new Event('change', { bubbles: true }));
  frame();
}

/** Los porcentajes escritos en la pantalla. */
const visiblePercentages = () =>
  [...root.querySelectorAll('*')]
    .filter((element) => element.children.length === 0 && isVisible(element))
    .map(textOf)
    .filter((text) => /^\d+ %$/.test(text));

const countInIsEnabled = () => button('Cuenta atrás').getAttribute('aria-pressed');

describe('4.3 Saltar y repetir', () => {
  it('Pulsar: en pausa, el quinto bloque del minimapa lleva al segundo 8 y no marca ningún trozo', async () => {
    await openRepeats();
    select('Guitarra');

    clickMinimap(9, REPEATS);

    expect(state()).toEqual(at(8, false));
    expect(visibleBar()).toBe('Compás 1 de 8');
    expect(loopBlocks()).toEqual([]);
    expect(findButton('Quitar repetición')).toBeUndefined();
  });

  it('Saltar en marcha: del segundo 1 al 6 sin cuenta atrás, y un segundo después está en 7', async () => {
    await openRepeats();
    select('Guitarra');
    click('Reproducir');
    elapse(3);
    expect(state()).toEqual(at(1, true));

    clickMinimap(7, REPEATS);

    expect(countIn()).toBeNull();
    expect(state()).toEqual(at(6, true));
    elapse(1);
    expect(state()).toEqual(at(7, true));
  });

  it('Flechas: desde el quinto bloque, la canción pasa por los segundos 10, 8 y 6', async () => {
    await openRepeats();
    select('Guitarra');
    clickMinimap(9, REPEATS);

    pressKey('ArrowRight');
    expect(state()).toEqual(at(10, false));
    pressKey('ArrowLeft');
    expect(state()).toEqual(at(8, false));
    pressKey('ArrowLeft');
    expect(state()).toEqual(at(6, false));
  });

  it('Del compás 5 al 3: marcarlo lleva la canción al segundo 4 y, 7 segundos después de reproducir, está en 5', async () => {
    await openRepeats();
    select('Guitarra');
    disableCountIn();

    drag(9, 5, REPEATS);

    expect(loopBlocks()).toEqual([2, 3, 4]);
    expect(state()).toEqual(at(4, false));
    click('Reproducir');
    elapse(7);
    expect(state()).toEqual(at(5, true));
  });

  it('Trozo sobre una repetición de la partitura: se ven los compases escritos 4, 1 y otra vez 4', async () => {
    await openRepeats();
    select('Guitarra');
    disableCountIn();
    // El cuarto y el quinto que se tocan, de 2 segundos cada uno.
    drag(7, 9, REPEATS);
    click('Reproducir');

    const seen = [visibleBar()];
    for (let pass = 0; pass < 2; pass++) {
      elapse(2);
      seen.push(visibleBar());
    }
    expect(seen).toEqual(['Compás 4 de 8', 'Compás 1 de 8', 'Compás 4 de 8']);
  });

  it('Quitar el trozo: en el segundo 9 no mueve la canción, 2 segundos después está en 11 y el botón no se ve', async () => {
    await openRepeats();
    select('Guitarra');
    disableCountIn();
    expect(findButton('Quitar repetición')).toBeUndefined();
    drag(5, 9, REPEATS);
    click('Reproducir');
    elapse(5);

    click('Quitar repetición');

    expect(state()).toEqual(at(9, true));
    expect(findButton('Quitar repetición')).toBeUndefined();
    expect(loopBlocks()).toEqual([]);
    elapse(2);
    expect(state()).toEqual(at(11, true));
  });

  it('Cambiar de pista y de archivo: el trozo sigue con el bajo y la batería, y el archivo nuevo no tiene', async () => {
    await openQuintet();
    select('Guitarra solista');
    disableCountIn();
    // Los compases 3 y 4 van del segundo 4,000 al 9,333.
    drag(5, 8, QUINTET);
    expect(loopBlocks()).toEqual([2, 3]);

    select('Batería');
    expect(findButton('Quitar repetición')).toBeDefined();

    select('Bajo');
    expect(findButton('Quitar repetición')).toBeDefined();
    expect(loopBlocks()).toEqual([2, 3]);
    click('Reproducir');
    elapse(5);
    expect(visibleBar()).toBe('Compás 4 de 8');
    elapse(1);
    expect(visibleBar()).toBe('Compás 3 de 8');

    await openRepeats();
    select('Guitarra');
    expect(findButton('Quitar repetición')).toBeUndefined();
    expect(loopBlocks()).toEqual([]);
    click('Reproducir');
    elapse(11);
    expect(state()).toEqual(at(11, true));
  });
});

describe('4.4 Velocidad', () => {
  it('Valores del control: del 50 al 100 % en pasos de 5, al 100 % al principio, y se ve el elegido', async () => {
    await openRepeats();
    select('Guitarra');

    const { min, max, step, value } = speed();
    expect({ min, max, step, value }).toEqual({ min: '50', max: '100', step: '5', value: '100' });
    expect(visiblePercentages()).toEqual(['100 %']);

    for (const percentage of [50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100]) {
      chooseSpeed(percentage);
      expect(speed().value).toBe(String(percentage));
      expect(visiblePercentages()).toEqual([`${percentage} %`]);
    }
  });

  it('Cambiar en marcha: al elegir el 50 % sigue en el segundo 3 y 2 segundos después está en 4', async () => {
    await openRepeats();
    select('Guitarra');
    disableCountIn();
    click('Reproducir');
    elapse(3);

    chooseSpeed(50);

    expect(state()).toEqual(at(3, true));
    elapse(2);
    expect(state()).toEqual(at(4, true));
  });

  it('Notas a la vista: al 50 % se ven las de los 3 segundos de canción siguientes', async () => {
    await openRepeats();
    select('Guitarra');
    disableCountIn();
    chooseSpeed(50);
    click('Reproducir');
    elapse(2.25);
    expect(state()).toEqual(at(1.125, true));

    // Hay una nota cada medio segundo: se ve la del 4,000 y todavía no la del 4,500.
    const last = Math.max(...view().notes.map(({ timeLeft }) => timeLeft));
    expect(last).toBeCloseTo(2.875, 3);
  });

  it('Otra pista y otro archivo: la velocidad sigue al 70 % en los dos casos', async () => {
    await openQuintet();
    select('Guitarra solista');
    disableCountIn();
    chooseSpeed(70);

    select('Bajo');
    expect(speed().value).toBe('70');
    expect(visiblePercentages()).toEqual(['70 %']);

    await openRepeats();
    select('Guitarra');
    expect(speed().value).toBe('70');
    expect(visiblePercentages()).toEqual(['70 %']);
    click('Reproducir');
    elapse(5);
    expect(state()).toEqual(at(3.5, true));
  });
});

describe('4.4 Cuenta atrás', () => {
  it('Empezar un 4/4: se ve 4, 3, 2 y 1 con la canción en 0, y a los 3 segundos está en 1 y sin cuenta', async () => {
    await openRepeats();
    select('Guitarra');
    expect(countIn()).toBeNull();

    click('Reproducir');
    elapse(0.25);
    for (const number of ['4', '3', '2', '1']) {
      expect(countIn()).toBe(number);
      // En marcha: el botón dice «Pausar» durante la cuenta.
      expect(state()).toEqual(at(0, true));
      elapse(0.5);
    }

    expect(countIn()).toBeNull();
    elapse(0.75);
    expect(state()).toEqual(at(1, true));
  });

  it('Vuelta del trozo: al llegar al final cuenta de 4 a 1 en el segundo 4, y 3 segundos después está en 5', async () => {
    await openRepeats();
    select('Guitarra');
    drag(5, 9, REPEATS);
    click('Reproducir');
    // 2 segundos de cuenta y 6 de trozo.
    elapse(7.75);
    expect(countIn()).toBeNull();
    expect(state()).toEqual(at(9.75, true));

    elapse(0.5);
    for (const number of ['4', '3', '2', '1']) {
      expect(countIn()).toBe(number);
      expect(state()).toEqual(at(4, true));
      elapse(0.5);
    }

    expect(countIn()).toBeNull();
    elapse(0.75);
    expect(state()).toEqual(at(5, true));
  });

  it('Pausar durante la cuenta: desaparece, la canción no se mueve y al reproducir empieza en el 4', async () => {
    await openRepeats();
    select('Guitarra');
    clickMinimap(5, REPEATS);
    click('Reproducir');
    elapse(1.25);
    expect(countIn()).toBe('2');

    click('Pausar');

    expect(countIn()).toBeNull();
    expect(state()).toEqual(at(4, false));
    elapse(5);
    expect(state()).toEqual(at(4, false));
    click('Reproducir');
    expect(countIn()).toBe('4');
  });

  it('Compás de 6/8: cuenta de 6 a 1, un cuarto de segundo cada número', async () => {
    await open('pickup.gp', 'Con anacrusa');
    select('Guitarra');
    // El compás de 6/8 es el último y empieza en el segundo 4,000.
    clickMinimap(4.5, PICKUP);
    expect(visibleBar()).toBe('Compás 4 de 4');

    click('Reproducir');
    elapse(0.125);
    for (const number of ['6', '5', '4', '3', '2', '1']) {
      expect(countIn()).toBe(number);
      elapse(0.25);
    }
    expect(countIn()).toBeNull();
  });

  it('Batería: también se ve la cuenta', async () => {
    await openQuintet();
    select('Batería');

    click('Reproducir');

    expect(countIn()).toBe('4');
    elapse(1.75);
    expect(countIn()).toBe('1');
    elapse(0.5);
    expect(countIn()).toBeNull();
  });

  it('Reproducir sin cuenta: está activada al principio y, al desactivarla, un segundo después está en 1', async () => {
    await openRepeats();
    select('Guitarra');
    expect(countInIsEnabled()).toBe('true');

    click('Cuenta atrás');

    expect(countInIsEnabled()).toBe('false');
    click('Reproducir');
    expect(countIn()).toBeNull();
    elapse(1);
    expect(countIn()).toBeNull();
    expect(state()).toEqual(at(1, true));

    click('Pausar');
    click('Cuenta atrás');
    expect(countInIsEnabled()).toBe('true');
    click('Reproducir');
    expect(countIn()).toBe('4');
  });

  it('Otra pista y otro archivo: la cuenta atrás sigue desactivada en los dos casos', async () => {
    await openQuintet();
    select('Guitarra solista');
    disableCountIn();

    select('Bajo');
    expect(countInIsEnabled()).toBe('false');

    await openRepeats();
    select('Guitarra');
    expect(countInIsEnabled()).toBe('false');
    click('Reproducir');
    elapse(1);
    expect(countIn()).toBeNull();
    expect(state()).toEqual(at(1, true));
  });
});
