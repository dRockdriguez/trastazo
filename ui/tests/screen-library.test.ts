import { describe, expect, it, vi } from 'vitest';
import type { LibrarySong } from '../src/library-bridge';
import { createFakeLibraryApp, type FakeLibraryApp } from './fake-library';
import { readTestScore } from './helpers';
import {
  createFakeHighway,
  damagedFile,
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

/** Un archivo del ordenador del usuario con el contenido de una partitura de prueba. */
const scoreFile = (score: string, name = score) => new File([readTestScore(score) as Uint8Array<ArrayBuffer>], name);

/** Como al elegir los archivos en el diálogo del sistema. */
function chooseFiles(...files: File[]): void {
  const selector = addSongsSelector()[0]!;
  // jsdom no deja construir un FileList ni dar valor a un selector de archivo.
  let chosen = files;
  Object.defineProperty(selector, 'files', { configurable: true, get: () => chosen });
  Object.defineProperty(selector, 'value', {
    configurable: true,
    get: () => (chosen[0] ? `C:\\fakepath\\${chosen[0].name}` : ''),
    set: (value: string) => {
      if (value === '') chosen = [];
    },
  });
  selector.dispatchEvent(new Event('change', { bubbles: true }));
}

const addCommands = (app: FakeLibraryApp) => app.commands().filter((command) => command.type === 'addSong');

/** El texto de los avisos de la biblioteca a la vista. */
const libraryNotice = () =>
  [...root.querySelectorAll('section[aria-label="Biblioteca"] [role="alert"]')]
    .filter(isVisible)
    .map(textOf)
    .join(' ')
    .trim();

function startWithEmptyLibrary(): FakeLibraryApp {
  const app = startDesktopApp();
  app.send({ type: 'library', folders: [], songs: [] });
  return app;
}

describe('Añadir canciones', () => {
  it('el selector admite varios archivos .gp3, .gp4, .gp5, .gpx y .gp', () => {
    startWithEmptyLibrary();
    const selector = addSongsSelector()[0]!;

    expect(selector.multiple).toBe(true);
    expect(selector.accept.split(',').map((extension) => extension.trim()).sort()).toEqual(
      ['.gp', '.gp3', '.gp4', '.gp5', '.gpx'],
    );
  });

  it('manda cada archivo con su contenido, su título, su artista y los instrumentos que se pueden tocar', async () => {
    const app = startWithEmptyLibrary();

    chooseFiles(scoreFile('quintet.gp', 'Mi quinteto.gp'), scoreFile('untitled.gp'));

    await vi.waitFor(() => expect(addCommands(app)).toHaveLength(2));
    const sent = new Map(addCommands(app).map((command) => [command.fileName, command]));
    const quintet = sent.get('Mi quinteto.gp')!;
    expect(quintet).toMatchObject({ title: 'Ejercicio de prueba', artist: 'Trastazo' });
    expect([...quintet.instruments].sort()).toEqual(['bass', 'drums', 'guitar']);
    expect(Buffer.from(quintet.data, 'base64').equals(Buffer.from(readTestScore('quintet.gp')))).toBe(true);
    // Sin título ni artista se mandan vacíos: los textos por defecto los pone la lista.
    expect(sent.get('untitled.gp')).toMatchObject({ title: '', artist: '', instruments: ['guitar'] });
    expect(libraryNotice()).toBe('');
  });

  it('Uno dañado entre varios: se mandan los dos válidos y un aviso nombra «cortado.gp»', async () => {
    const app = startWithEmptyLibrary();

    chooseFiles(scoreFile('quintet.gp'), damagedFile(), scoreFile('repeats.gp'));

    await vi.waitFor(() => {
      expect(addCommands(app)).toHaveLength(2);
      expect(libraryNotice()).toContain('cortado.gp');
    });
    expect(addCommands(app).map(({ fileName }) => fileName).sort()).toEqual(['quintet.gp', 'repeats.gp']);
    expect(libraryNotice()).not.toContain('quintet.gp');
    expect(libraryNotice()).not.toContain('repeats.gp');
  });

  it('El mismo archivo con otro nombre: un aviso nombra «copia.gp» y dice que ya está', () => {
    const app = startWithEmptyLibrary();

    app.send({ type: 'addResult', fileName: 'copia.gp', result: 'duplicate' });

    expect(libraryNotice()).toContain('copia.gp');
    expect(libraryNotice()).toMatch(/ya est/i);
  });

  it('los que no se han podido guardar se nombran en el aviso, junto a los repetidos, y los añadidos no', () => {
    const app = startWithEmptyLibrary();

    app.send({ type: 'addResult', fileName: 'nueva.gp', result: 'added' });
    expect(libraryNotice()).toBe('');

    app.send({ type: 'addResult', fileName: 'llena.gp', result: 'failed' });
    app.send({ type: 'addResult', fileName: 'copia.gp', result: 'duplicate' });

    expect(libraryNotice()).toContain('llena.gp');
    expect(libraryNotice()).toContain('copia.gp');
    expect(libraryNotice()).not.toContain('nueva.gp');
  });

  it('se puede elegir otra vez el mismo archivo', async () => {
    const app = startWithEmptyLibrary();
    const file = scoreFile('repeats.gp');

    chooseFiles(file);
    await vi.waitFor(() => expect(addCommands(app)).toHaveLength(1));

    expect(addSongsSelector()[0]!.value).toBe('');
  });
});
