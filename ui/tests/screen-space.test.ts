import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  button,
  click,
  countIn,
  disableCountIn,
  elapse,
  focused,
  findButton,
  foldingPanel,
  minimap,
  speed,
  trackSwitches,
  frame,
  goToPreparation,
  near,
  key,
  openQuintet,
  play,
  pressSpace,
  preparation,
  select,
  startApp,
  state,
  timeToNextNote,
} from './screen-helpers';

const { No3DError } = vi.hoisted(() => ({ No3DError: class No3DError extends Error {} }));
// El módulo real carga Three.js. La pantalla usa la autopista del entorno.
vi.mock('../src/highway', () => ({
  No3DError,
  createHighway: () => {
    throw new Error('La pantalla tiene que usar la autopista del entorno');
  },
}));

beforeEach(async () => {
  startApp();
  await openQuintet();
  select('Guitarra solista');
});

describe('Espacio pausa y sigue', () => {
  it('pausa y sigue desde el mismo punto', () => {
    disableCountIn();
    pressSpace();
    elapse(3);
    pressSpace();
    const paused = timeToNextNote();
    elapse(10);
    expect(state().isPlaying).toBe(false);
    expect(timeToNextNote()).toBe(paused);
    pressSpace();
    expect(state().isPlaying).toBe(true);
    expect(timeToNextNote()).toEqual(paused);
  });

  it('cuenta un compás al seguir, y pulsarlo durante la cuenta la cancela', () => {
    const before = timeToNextNote()!;
    pressSpace();
    expect(countIn()).toBe('4');
    elapse(0.5);
    pressSpace();
    expect(countIn()).toBeNull();
    elapse(10);
    expect(state().isPlaying).toBe(false);
    expect(timeToNextNote()).toEqual(near(before));
  });

  it('empieza de nuevo cuando la canción ha terminado', () => {
    disableCountIn();
    pressSpace();
    elapse(100);
    expect(state().isPlaying).toBe(false);
    pressSpace();
    expect(state()).toMatchObject({ isPlaying: true, bar: 'Compás 1 de 8' });
  });
});

describe('Después de usar un control, espacio solo pausa o sigue', () => {
  const controls: [string, () => HTMLElement][] = [
    ['un botón', () => button('Cuenta atrás')],
    ['Volver a la preparación', () => button('Volver a la preparación')],
    ['un deslizador', () => speed()],
    ['una casilla', () => trackSwitches()[0]!],
    ['el título de un panel', () => foldingPanel('Pistas').querySelector('summary')!],
    ['el minimapa', () => minimap()],
  ];

  it.each(controls)('con el foco en %s', (_name, control) => {
    control().focus();
    expect(focused()).toBe(control());
    const down = key('keydown');
    const up = key('keyup');
    // Sin esto, el navegador accionaría el control.
    expect([down.defaultPrevented, up.defaultPrevented]).toEqual([true, true]);
    expect(state().isPlaying).toBe(true);
  });
});

describe('Mantener espacio pulsado', () => {
  it('cuenta como una sola pulsación', () => {
    disableCountIn();
    key('keydown');
    const repeated = [key('keydown', { repeat: true }), key('keydown', { repeat: true })];
    expect(repeated.map(({ defaultPrevented }) => defaultPrevented)).toEqual([true, true]);
    expect(state().isPlaying).toBe(true);
    expect(key('keyup').defaultPrevented).toBe(true);
    expect(state().isPlaying).toBe(true);
  });
});

describe('En la preparación', () => {
  it('espacio no pone en marcha la canción ni se queda con la tecla', () => {
    disableCountIn();
    goToPreparation();
    expect(key('keydown').defaultPrevented).toBe(false);
    expect(key('keyup').defaultPrevented).toBe(false);
    play();
    expect(state().isPlaying).toBe(false);
  });
});
