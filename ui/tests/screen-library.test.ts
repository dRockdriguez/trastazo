import { describe, expect, it, vi } from 'vitest';
import type { LibrarySong } from '../src/library-bridge';
import { createFakeLibraryApp, type FakeLibraryApp } from './fake-library';
import {
  createFakeHighway,
  findButton,
  findVisible,
  isVisible,
  root,
  startApp,
  startAppInBrowser,
  textOf,
} from './screen-helpers';

vi.mock('../src/highway', async () => ({ createHighway: (await import('./screen-helpers')).createFakeHighway }));

const SONG: LibrarySong = {
  id: 'a1b2c3d4-0000-4000-8000-000000000001',
  fileName: 'ensayo.gp',
  title: 'Ensayo',
  artist: 'Los Ejemplos',
  instruments: ['guitar'],
  folderId: null,
  timesPlayed: 0,
  secondsPlayed: 0,
  lastPlayedAt: null,
  lastTrack: null,
};

function startDesktopApp(): FakeLibraryApp {
  const app = createFakeLibraryApp();
  startApp(createFakeHighway, null, null, app.environment);
  return app;
}

const screenNamed = (name: string) => root.querySelector<HTMLElement>(`section[aria-label="${name}"]`);

function isShown(name: string): boolean {
  const screen = screenNamed(name);
  return screen !== null && isVisible(screen);
}

const addSongsSelector = () => findVisible<HTMLInputElement>('input[type="file"]', 'Añadir canciones');

/** La explicación de cómo se añade la primera canción, si está a la vista. */
const emptyExplanations = () =>
  [...root.querySelectorAll('p')].filter((paragraph) => isVisible(paragraph) && textOf(paragraph).includes('Guitar Pro'));

describe('La biblioteca es la primera pantalla de la app', () => {
  it('en la app, la primera pantalla es la biblioteca y no la preparación ni el juego', () => {
    startDesktopApp();

    expect(isShown('Biblioteca')).toBe(true);
    expect(isShown('Preparación')).toBe(false);
    expect(isShown('Juego')).toBe(false);
  });

  it('en la app, pide la biblioteca al abrirse', () => {
    const app = startDesktopApp();

    expect(app.commands()).toEqual([{ type: 'requestLibrary' }]);
  });

  it('Navegador: se ve la preparación con «Abrir partitura», y ni la biblioteca ni «Volver a la biblioteca»', () => {
    startAppInBrowser();

    expect(isShown('Preparación')).toBe(true);
    expect(findVisible('input[type="file"]', 'Abrir partitura')).toHaveLength(1);
    expect(screenNamed('Biblioteca')).toBeNull();
    expect(findButton('Volver a la biblioteca')).toBeUndefined();
    expect(addSongsSelector()).toHaveLength(0);
  });
});

describe('Biblioteca vacía', () => {
  it('Primera vez: explica que se añade con «Añadir canciones», eligiendo archivos de Guitar Pro', () => {
    const app = startDesktopApp();

    app.send({ type: 'library', folders: [], songs: [] });

    expect(emptyExplanations()).toHaveLength(1);
    expect(textOf(emptyExplanations()[0]!)).toContain('«Añadir canciones»');
    expect(addSongsSelector()).toHaveLength(1);
  });

  it('con canciones no se ve la explicación, y «Añadir canciones» sigue a la vista', () => {
    const app = startDesktopApp();
    app.send({ type: 'library', folders: [], songs: [] });

    app.send({ type: 'library', folders: [], songs: [SONG] });

    expect(emptyExplanations()).toHaveLength(0);
    expect(addSongsSelector()).toHaveLength(1);
  });
});
