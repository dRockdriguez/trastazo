import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DrumPiece } from '../src/drums';
import {
  open,
  openQuintet,
  highways,
  visibleHighways,
  button,
  findButton,
  near,
  disableCountIn,
  select,
  state,
  frame,
  startApp,
  minimap,
  elapse,
  click,
  root,
  isVisible,
  textOf,
  view,
  drumsView,
} from './screen-helpers';

// El módulo real carga Three.js. Aquí solo hace falta la clase del error, la misma para la pantalla y el test.
const { No3DError } = vi.hoisted(() => ({ No3DError: class No3DError extends Error {} }));
vi.mock('../src/highway', () => ({
  No3DError,
  createHighway: () => {
    throw new Error('La pantalla tiene que usar la autopista del entorno');
  },
}));

beforeEach(() => startApp());

/** Siete compases a 120, de 2 segundos cada uno, sin repeticiones. Solo tiene pistas de batería. */
const openDrums = () => open('drums.gp', 'Batería');
const DRUMS_DURATION = 14;

/** Segundos que faltan para cada golpe a la vista de una pieza. */
const timesOf = (piece: DrumPiece) =>
  drumsView()
    .hits.filter((hit) => hit.piece === piece)
    .map(({ timeLeft }) => timeLeft);

/** Aprieta en un segundo de la canción de `drums.gp` y suelta en otro. */
function drag(from: number, to: number): void {
  const element = minimap();
  // jsdom no calcula medidas ni captura el puntero.
  element.getBoundingClientRect = () => new DOMRect(0, 0, DRUMS_DURATION * 20, 40);
  element.setPointerCapture = () => {};
  const pointer = (kind: string, seconds: number): void => {
    const event = new MouseEvent(kind, { bubbles: true, clientX: seconds * 20, button: 0 });
    Object.defineProperty(event, 'pointerId', { value: 1 });
    element.dispatchEvent(event);
  };
  pointer('pointerdown', from);
  if (to !== from) pointer('pointermove', to);
  pointer('pointerup', to);
  frame();
}

const blocks = () => [...minimap().querySelectorAll('rect')];
const heightOf = (block: Element) => Number(block.getAttribute('height'));

function chooseSpeed(percentage: number): void {
  const control = root.querySelector<HTMLInputElement>('input[aria-label="Velocidad"]')!;
  control.value = String(percentage);
  control.dispatchEvent(new Event('input', { bubbles: true }));
  frame();
}

/** El aviso de los sonidos que faltan, o null si no se ve. */
function missingSounds(): string | null {
  const notice = [...root.querySelectorAll('p[role="status"]')].find(
    (element) => isVisible(element) && textOf(element).startsWith('Sonidos que no se dibujan'),
  );
  return notice ? textOf(notice) : null;
}

describe('4.1 Elegir la batería', () => {
  it('Ritmo de charles, caja y bombo: se ven los golpes de la pista elegida y las rayas de compás', async () => {
    await openDrums();

    select('Ritmo');

    expect(timesOf('hiHat')).toEqual([0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75].map(near));
    expect(timesOf('kick')).toEqual([0, 1].map(near));
    expect(timesOf('snare')).toEqual([0.5, 1.5].map(near));
    expect(drumsView().barBoundaries).toEqual([0, 2].map(near));
  });

  it('De guitarra a batería y volver: en pausa no se mueve, y es siempre la misma autopista', async () => {
    await openQuintet();
    select('Guitarra solista');
    disableCountIn();
    click('Reproducir');
    elapse(5);
    click('Pausar');
    const atSecond5 = { isPlaying: false, bar: 'Compás 3 de 8', nextNote: near(1 / 3) };

    select('Batería');
    expect(drumsView().hits.length).toBeGreaterThan(0);
    expect(state()).toEqual(atSecond5);

    select('Guitarra solista');
    expect(view().stringCount).toBe(6);
    expect(state()).toEqual(atSecond5);
    expect(highways).toHaveLength(1);
    expect(visibleHighways()).toHaveLength(1);
  });

  it('Pista de batería: el minimapa tiene un bloque por compás, más alto donde hay más golpes', async () => {
    await openDrums();

    // Dos golpes en el compás 1 y cinco en el 2.
    select('Piezas');

    expect(isVisible(minimap())).toBe(true);
    expect(blocks()).toHaveLength(7);
    expect(heightOf(blocks()[1]!)).toBeGreaterThan(heightOf(blocks()[0]!));
  });

  it('Pista de batería: al pulsar el quinto bloque, la canción salta al segundo 8', async () => {
    await openDrums();
    select('Piezas');

    drag(9, 9);

    expect(state()).toEqual({ isPlaying: false, bar: 'Compás 5 de 7', nextNote: near(0) });
  });

  it('Pista de batería: al arrastrar del tercer bloque al quinto se repite del segundo 4 al 10', async () => {
    await openDrums();
    select('Piezas');
    disableCountIn();

    drag(5, 9);

    expect(blocks().map((block) => block.classList.contains('in-loop'))).toEqual(
      [false, false, true, true, true, false, false],
    );
    expect(state()).toEqual({ isPlaying: false, bar: 'Compás 3 de 7', nextNote: near(0) });
    click('Reproducir');
    elapse(5.875);
    // El compás 6 empieza en el segundo 10,000.
    expect(state()).toEqual({ isPlaying: true, bar: 'Compás 5 de 7', nextNote: near(0.125) });
    elapse(0.25);
    expect(state()).toEqual({ isPlaying: true, bar: 'Compás 3 de 7', nextNote: near(0.125) });
  });

  it('la velocidad vale para la batería: al 50 %, a los 3 segundos la canción está en 1,5', async () => {
    await openDrums();
    select('Ritmo');
    disableCountIn();
    chooseSpeed(50);

    click('Reproducir');
    elapse(3);

    expect(drumsView().barBoundaries).toEqual([0.5, 2.5].map(near));
  });

  it('la cuenta atrás vale para la batería: los golpes esperan 2 segundos y a los 3,5 la canción está en 1,5', async () => {
    await openDrums();
    select('Ritmo');

    click('Reproducir');
    elapse(1.75);
    expect(drumsView().barBoundaries).toEqual([0, 2].map(near));
    elapse(1.75);
    expect(drumsView().barBoundaries).toEqual([0.5, 2.5].map(near));
  });

  it('Pasar por la batería: el botón del orden no aparece, y al volver la cuerda grave sigue arriba', async () => {
    await openQuintet();
    select('Guitarra solista');
    click('Cuerda grave arriba');

    select('Batería');
    expect(findButton('Cuerda grave arriba')).toBeUndefined();

    select('Guitarra solista');
    expect(button('Cuerda grave arriba').getAttribute('aria-pressed')).toBe('true');
    expect(view().lowOnTop).toBe(true);
  });

  it('Navegador sin 3D: con la batería se ve el aviso que ya existe, y no el de los sonidos que faltan', async () => {
    startApp(() => {
      throw new No3DError();
    });
    await openDrums();

    select('Cencerro');

    expect(root.textContent).toMatch(/autopista no se puede mostrar en este navegador/i);
    expect(missingSounds()).toBeNull();
  });
});

describe('4.2 Aviso de los sonidos que faltan', () => {
  it('Cencerro y congas: se ven solo los golpes de caja, y el aviso nombra cada sonido una vez', async () => {
    await openDrums();

    select('Cencerro');

    expect(drumsView().hits.map(({ piece }) => piece)).toEqual(['snare']);
    expect(missingSounds()).toBe('Sonidos que no se dibujan: cencerro, conga grave.');
  });

  it('Pista solo de congas: se ve la autopista sin golpes, y el aviso nombra la conga', async () => {
    await open('congas.gp', 'Instrumentos parecidos');

    select('Congas');

    expect(drumsView().hits).toEqual([]);
    expect(missingSounds()).toBe('Sonidos que no se dibujan: conga grave.');
  });

  it('Pista sin sonidos que falten: el aviso cambia con la pista y desaparece si no falta ninguno', async () => {
    await openDrums();
    select('Cencerro');
    expect(missingSounds()).toBe('Sonidos que no se dibujan: cencerro, conga grave.');

    select('Desordenados');
    expect(missingSounds()).toBe('Sonidos que no se dibujan: conga grave, cencerro, conga aguda.');

    select('Ritmo');
    expect(missingSounds()).toBeNull();
  });

  it('Pista sin sonidos que falten: el aviso desaparece al abrir otro archivo y elegir la guitarra', async () => {
    await openDrums();
    select('Cencerro');
    expect(missingSounds()).not.toBeNull();

    await openQuintet();
    expect(missingSounds()).toBeNull();
    select('Guitarra solista');
    expect(missingSounds()).toBeNull();
  });
});
