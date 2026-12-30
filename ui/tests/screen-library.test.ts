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

/** Las canciones de la lista, con sus textos separados aunque estén en elementos distintos. */
function songRows(): string[] {
  const rows = root.querySelectorAll('section[aria-label="Biblioteca"] [aria-label="Canciones"] li');
  return [...rows].filter(isVisible).map((row) => {
    const texts: string[] = [];
    const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) texts.push(walker.currentNode.textContent ?? '');
    return texts.join(' ').replace(/\s+/g, ' ').trim();
  });
}

function showSongs(...songs: Partial<LibrarySong>[]): void {
  const app = startDesktopApp();
  app.send({
    type: 'library',
    folders: [],
    songs: songs.map((changes, index) => ({ ...SONG, id: `${SONG.id}-${index}`, ...changes })),
  });
}

function onlyRow(song: Partial<LibrarySong>): string {
  showSongs(song);
  const rows = songRows();
  expect(rows).toHaveLength(1);
  return rows[0]!;
}

/** El dato entero: «0 s» no vale dentro de «30 s» ni «1 vez» dentro de «11 veces». */
const datum = (text: string) => new RegExp(`(?<![\\p{L}\\d])${text}(?![\\p{L}\\d])`, 'u');

describe('Datos de cada canción', () => {
  it('Canción recién añadida: nombre del archivo, «Artista desconocido», sus instrumentos, 0 veces, 0 s y «Nunca»', () => {
    const row = onlyRow({ fileName: 'ensayo.gp', title: '', artist: '', instruments: ['guitar', 'drums'] });

    for (const text of ['ensayo\\.gp', 'Artista desconocido', 'Guitarra', 'Batería', '0 veces', '0 s', 'Nunca']) {
      expect(row).toMatch(datum(text));
    }
    expect(row).not.toMatch(datum('Bajo'));
  });

  it('con título y artista se ven en vez de los textos por defecto, con sus veces, su tiempo y su última vez', () => {
    const row = onlyRow({
      fileName: 'archivo.gp5',
      title: 'Canción del Árbol',
      artist: 'Los Ejemplos',
      instruments: ['bass'],
      timesPlayed: 3,
      secondsPlayed: 3900.5,
      lastPlayedAt: new Date(2026, 11, 30, 12).getTime(),
    });

    for (const text of ['Canción del Árbol', 'Los Ejemplos', 'Bajo', '3 veces', '1 h 5 min']) {
      expect(row).toMatch(datum(text));
    }
    expect(row).toMatch(/(?<!\d)30\/12\/(20)?26(?!\d)/);
    for (const text of ['archivo\\.gp5', 'Artista desconocido', 'Guitarra', 'Batería', 'Nunca']) {
      expect(row).not.toMatch(datum(text));
    }
  });

  it('una sola vez se dice «1 vez»', () => {
    expect(onlyRow({ timesPlayed: 1 })).toMatch(datum('1 vez'));
  });

  it.each([
    [45, '45 s'],
    [200, '3 min'],
    [3900, '1 h 5 min'],
  ])('%d segundos tocados se ven como «%s»', (secondsPlayed, text) => {
    expect(onlyRow({ secondsPlayed })).toMatch(datum(text));
  });

  it('cada canción tiene su fila, y al llegar la biblioteca otra vez la lista se sustituye', () => {
    const app = startDesktopApp();
    const other = { ...SONG, id: 'otra', title: 'Otra' };
    app.send({ type: 'library', folders: [], songs: [SONG, other] });
    expect(songRows()).toHaveLength(2);

    app.send({ type: 'library', folders: [], songs: [{ ...other, timesPlayed: 2 }] });

    expect(songRows()).toEqual([expect.stringContaining('Otra')]);
    expect(songRows()[0]).toMatch(datum('2 veces'));
  });
});
