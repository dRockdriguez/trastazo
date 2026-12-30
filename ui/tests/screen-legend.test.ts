import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SoundState } from '../src/sound-bridge';
import {
  createFakeDesktopApp,
  foldingPanel,
  isVisible,
  open,
  openQuintet,
  select,
  startApp,
  textOf,
} from './screen-helpers';

// El módulo real carga Three.js. Aquí solo hace falta la clase del error, la misma para la pantalla y el test.
const { No3DError } = vi.hoisted(() => ({ No3DError: class No3DError extends Error {} }));
vi.mock('../src/highway', () => ({
  No3DError,
  createHighway: () => {
    throw new Error('Los tests no dibujan de verdad');
  },
}));

const legend = () => foldingPanel('Leyenda');
const entries = () => [...legend().querySelectorAll('li span')].map(textOf);

const DRUM_ENTRIES = [
  'Bombo',
  'Caja y toms, cada uno de su color',
  'Platos y charles cerrado, cada uno de su color',
  'Charles abierto',
  'Charles pisado con el pie',
  'Línea: golpea cuando llegue aquí',
  'Borde blanco: los próximos golpes',
  'Principio de compás',
];

const STRING_ENTRIES = [
  'Traste que se pisa, del color de su cuerda',
  'Cuerda al aire',
  'Nota muerta: toca con la cuerda apagada',
  'Estela: mantén la nota',
  'Marco: acorde, todas a la vez',
  'Hueco: toca cuando la nota llegue aquí',
  'Trastes donde va la mano',
  'Borde blanco: lo siguiente que toca',
  'Principio de compás',
];

beforeEach(() => startApp());

describe('Leyenda de los símbolos', () => {
  it('Leyenda de batería: explica cada símbolo de la batería', async () => {
    await openQuintet();
    select('Batería');

    expect(isVisible(legend())).toBe(true);
    expect(legend().open).toBe(true);
    expect(entries()).toEqual(DRUM_ENTRIES);
  });

  it.each(['Guitarra solista', 'Bajo'])('Leyenda de guitarra y bajo: %s', async (track) => {
    await openQuintet();
    select(track);

    expect(entries()).toEqual(STRING_ENTRIES);
  });

  it('Plegar la leyenda: sigue plegada al cambiar de pista y de archivo', async () => {
    await openQuintet();
    select('Batería');
    legend().open = false;

    select('Guitarra solista');
    expect(entries()).toEqual(STRING_ENTRIES);
    expect(legend().open).toBe(false);

    await open('drums.gp', 'Batería');
    select('Ritmo');
    expect(entries()).toEqual(DRUM_ENTRIES);
    expect(legend().open).toBe(false);
  });

  it('Navegador sin 3D: no hay leyenda, porque no hay nada que explicar', async () => {
    startApp(() => {
      throw new No3DError();
    });
    await openQuintet();
    select('Batería');

    expect(isVisible(legend())).toBe(false);
  });
});

describe('La leyenda explica las marcas', () => {
  const MARK_ENTRIES = ['Acertada', 'Fallada'];
  /** La leyenda no depende del estado de la app: la página no llega a recibir ninguno. */
  const startInDesktopApp = () => startApp(undefined, createFakeDesktopApp({} as SoundState).bridge);

  it.each(['Guitarra solista', 'Bajo'])('Leyenda en la app de escritorio: %s explica ✓ y ✗', async (track) => {
    startInDesktopApp();
    await openQuintet();
    select(track);

    expect(entries()).toEqual([...STRING_ENTRIES, ...MARK_ENTRIES]);
    const symbols = [...legend().querySelectorAll('li svg')].slice(-2).map(textOf);
    expect(symbols).toEqual(['✓', '✗']);
  });

  it('Sin marcas: la de batería no las explica', async () => {
    startInDesktopApp();
    await openQuintet();
    select('Batería');

    expect(entries()).toEqual(DRUM_ENTRIES);
  });
});
