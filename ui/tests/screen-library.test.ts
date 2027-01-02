import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LibrarySong } from '../src/library-bridge';
import type { SoundCommand, SoundState } from '../src/sound-bridge';
import { installFakeDialogs, isReachable } from './fake-dialog';
import { createFakeLibraryApp, type FakeLibraryApp } from './fake-library';
import { readTestScore } from './helpers';
import {
  click,
  createFakeDesktopApp,
  createFakeHighway,
  damagedFile,
  disableCountIn,
  elapse,
  findButton,
  findVisible,
  isVisible,
  button,
  game,
  play,
  playOption,
  preparation,
  root,
  select,
  startApp,
  startAppInBrowser,
  state,
  textOf,
  visible,
} from './screen-helpers';

// Con este contenido, la lectura falla por algo que no es un archivo ilegible.
vi.mock('../src/score-reader', async (importOriginal) => {
  const real = await importOriginal<typeof import('../src/score-reader')>();
  return {
    ...real,
    parseScore: (bytes: Uint8Array) => {
      if (new TextDecoder().decode(bytes) === 'fallo inesperado') throw new TypeError('fallo inesperado');
      return real.parseScore(bytes);
    },
  };
});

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

/** La explicación de la biblioteca vacía, si está a la vista. */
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
  it('Primera vez: explica que se añaden archivos de Guitar Pro o una carpeta entera', () => {
    const app = startDesktopApp();

    app.send({ type: 'library', folders: [], songs: [] });

    expect(emptyExplanations()).toHaveLength(1);
    expect(textOf(emptyExplanations()[0]!)).toContain('una carpeta entera');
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

const QUINTET: LibrarySong = { ...SONG, id: 'quinteto', fileName: 'quintet.gp', title: 'Ejercicio de prueba' };
const REPEATS: LibrarySong = { ...SONG, id: 'repeticiones', fileName: 'repeats.gp', title: 'Con repeticiones' };

function startWithSongs(...songs: LibrarySong[]): FakeLibraryApp {
  const app = startDesktopApp();
  app.send({ type: 'library', folders: [], songs });
  return app;
}

const songData = (score: string) => Buffer.from(readTestScore(score)).toString('base64');

/** Lo que se ve al elegir una canción cuya copia está bien. */
async function openSong(app: FakeLibraryApp, song: LibrarySong): Promise<void> {
  const name = song.title || song.fileName;
  click(name);
  expect(app.commands().at(-1)).toEqual({ type: 'openSong', id: song.id });
  app.send({ type: 'songContent', id: song.id, data: songData(song.fileName) });
  await vi.waitFor(() => expect(isShown('Preparación')).toBe(true));
  expect(preparation().querySelector('h1')?.textContent).toBe(name);
}

describe('Elegir una canción de la biblioteca', () => {
  it('Elegir una canción y volver: la preparación sin «Abrir partitura» y después las dos canciones', async () => {
    const app = startWithSongs(QUINTET, REPEATS);

    await openSong(app, QUINTET);

    expect(isShown('Biblioteca')).toBe(false);
    expect(textOf(preparation())).toContain('Trastazo');
    expect(preparation().querySelectorAll('li')).toHaveLength(5);
    expect(findVisible('input[type="file"]', 'Abrir partitura')).toHaveLength(0);
    expect(textOf(preparation())).not.toContain('Abrir partitura');

    click('Volver a la biblioteca');

    expect(isShown('Biblioteca')).toBe(true);
    expect(isShown('Preparación')).toBe(false);
    expect(songRows()).toHaveLength(2);
  });

  it('una canción sin título se abre con el nombre de su archivo', async () => {
    const untitled = { ...SONG, fileName: 'untitled.gp', title: '', artist: '' };
    const app = startWithSongs(untitled);

    await openSong(app, untitled);
  });

  it('elegir otra vez la canción abierta la abre de nuevo desde el principio y en pausa', async () => {
    const app = startWithSongs(REPEATS);
    await openSong(app, REPEATS);
    select('Guitarra');
    disableCountIn();
    click('Reproducir');
    elapse(5);
    expect(state()).toMatchObject({ isPlaying: true, bar: 'Compás 3 de 8' });
    click('Volver a la preparación');
    click('Volver a la biblioteca');

    await openSong(app, REPEATS);
    select('Guitarra');

    expect(state()).toMatchObject({ isPlaying: false, bar: 'Compás 1 de 8' });
  });
});

describe('Copia que falta o está dañada', () => {
  async function expectWarningAndThenOpens(app: FakeLibraryApp): Promise<void> {
    await vi.waitFor(() => expect(libraryNotice()).toContain('Ejercicio de prueba'));
    expect(isShown('Biblioteca')).toBe(true);
    expect(isShown('Preparación')).toBe(false);

    await openSong(app, REPEATS);
  }

  it('Copia borrada: un aviso nombra la canción sin salir de la biblioteca, y la otra se abre', async () => {
    const app = startWithSongs(QUINTET, REPEATS);

    click('Ejercicio de prueba');
    app.send({ type: 'songUnavailable', id: QUINTET.id });

    await expectWarningAndThenOpens(app);
  });

  it('Copia que no se puede leer: el mismo aviso sin salir de la biblioteca, y la otra se abre', async () => {
    const app = startWithSongs(QUINTET, REPEATS);

    click('Ejercicio de prueba');
    app.send({ type: 'songContent', id: QUINTET.id, data: Buffer.from('esto no es Guitar Pro').toString('base64') });

    await expectWarningAndThenOpens(app);
  });

  it('una canción sin título se nombra en el aviso con su archivo', () => {
    const app = startWithSongs({ ...SONG, title: '' });

    click('ensayo.gp');
    app.send({ type: 'songUnavailable', id: SONG.id });

    expect(libraryNotice()).toContain('ensayo.gp');
  });
});

describe('Lo que no se puede escribir', () => {
  it('si la app no ha podido guardar un cambio, la biblioteca lo avisa', () => {
    const app = startWithSongs(SONG);
    expect(libraryNotice()).toBe('');

    app.send({ type: 'writeFailed' });

    expect(libraryNotice()).toMatch(/no se ha(n)? podido guardar/i);
  });
});

/** Las pistas marcadas en la preparación, por el nombre de su opción. */
const chosenTracks = () =>
  [...preparation().querySelectorAll<HTMLInputElement>('input[type="radio"]:checked')].map((radio) =>
    radio.getAttribute('aria-label'),
  );

const savedTracks = (app: FakeLibraryApp) => app.commands().filter((command) => command.type === 'setSongTrack');

function backToLibrary(): void {
  click('Volver a la biblioteca');
}

describe('Recordar la última pista elegida', () => {
  it('Canciones distintas: en la nunca elegida falta elegir pista, y en la otra está elegido el bajo', async () => {
    const quintet = { ...QUINTET, lastTrack: 1 };
    const app = startWithSongs(quintet, REPEATS);

    await openSong(app, REPEATS);
    expect(chosenTracks()).toEqual([]);
    expect(button('Tocar').disabled).toBe(true);
    backToLibrary();
    await openSong(app, quintet);

    expect(chosenTracks()).toEqual(['Tocar Bajo']);
    expect(button('Tocar').disabled).toBe(false);
    expect(textOf(preparation().querySelector('section[aria-label="Pista que tocas"]')!)).toContain('Bajo');
  });

  it('con la pista ya elegida, «Tocar» lleva al juego con ella', async () => {
    const quintet = { ...QUINTET, lastTrack: 1 };
    const app = startWithSongs(quintet);
    await openSong(app, quintet);

    play();

    expect(isShown('Juego')).toBe(true);
    expect(textOf(game().querySelector('header p')!)).toBe('Bajo');
  });

  it('después de una canción con pista guardada, una nunca elegida se abre sin ninguna', async () => {
    const quintet = { ...QUINTET, lastTrack: 0 };
    const app = startWithSongs(quintet, REPEATS);
    await openSong(app, quintet);
    backToLibrary();

    await openSong(app, REPEATS);

    expect(chosenTracks()).toEqual([]);
    expect(button('Tocar').disabled).toBe(true);
  });

  it('cada pista que se elige se guarda, con su canción y su posición en la partitura', async () => {
    const app = startWithSongs(QUINTET, REPEATS);
    await openSong(app, QUINTET);
    expect(savedTracks(app)).toEqual([]);

    playOption('Batería').click();
    playOption('Bajo').click();

    expect(savedTracks(app)).toEqual([
      { type: 'setSongTrack', id: QUINTET.id, track: 2 },
      { type: 'setSongTrack', id: QUINTET.id, track: 1 },
    ]);
  });

  it('al volver a abrirla, con la biblioteca ya actualizada, está elegida la que se eligió', async () => {
    const app = startWithSongs(QUINTET);
    await openSong(app, QUINTET);
    playOption('Batería').click();
    app.send({ type: 'library', folders: [], songs: [{ ...QUINTET, lastTrack: 2 }] });
    backToLibrary();

    await openSong(app, { ...QUINTET, lastTrack: 2 });

    expect(chosenTracks()).toEqual(['Tocar Batería']);
  });
});

const openDialog = () => root.querySelector<HTMLDialogElement>('dialog[open]');

const removeCommands = (app: FakeLibraryApp) => app.commands().filter((command) => command.type === 'removeSong');

describe('Quitar una canción', () => {
  beforeEach(() => installFakeDialogs());

  const PLAYED = { ...QUINTET, timesPlayed: 3 };

  it('pide confirmación nombrando la canción, sin mandar nada y sin dejar usar lo de detrás', () => {
    const app = startWithSongs(PLAYED, REPEATS);
    expect(openDialog()).toBeNull();

    click('Quitar Ejercicio de prueba');

    expect(textOf(openDialog()!)).toContain('Ejercicio de prueba');
    expect(textOf(openDialog()!)).not.toContain('Con repeticiones');
    expect(isReachable(button('Cancelar'))).toBe(true);
    expect(isReachable(button('Quitar'))).toBe(true);
    expect(isReachable(button('Con repeticiones'))).toBe(false);
    expect(removeCommands(app)).toEqual([]);
  });

  it('Cancelar: no manda nada y la canción sigue igual', () => {
    const app = startWithSongs(PLAYED, REPEATS);
    const before = songRows();
    const sent = app.commands();
    click('Quitar Ejercicio de prueba');

    click('Cancelar');

    expect(openDialog()).toBeNull();
    expect(app.commands()).toEqual(sent);
    expect(songRows()).toEqual(before);
  });

  it('Confirmar: después de haber cancelado, manda quitar esa canción una sola vez', () => {
    const app = startWithSongs(PLAYED, REPEATS);
    click('Quitar Con repeticiones');
    click('Cancelar');
    click('Quitar Ejercicio de prueba');

    click('Quitar');

    expect(openDialog()).toBeNull();
    expect(removeCommands(app)).toEqual([{ type: 'removeSong', id: PLAYED.id }]);
  });

  it('una canción sin título se quita por el nombre de su archivo', () => {
    const app = startWithSongs({ ...SONG, title: '' });
    click('Quitar ensayo.gp');
    expect(textOf(openDialog()!)).toContain('ensayo.gp');

    click('Quitar');

    expect(removeCommands(app)).toEqual([{ type: 'removeSong', id: SONG.id }]);
  });
});

function search(text: string): void {
  const box = visible<HTMLInputElement>('input[type="search"]', 'Buscar');
  box.value = text;
  box.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('Buscar', () => {
  const TREE = { ...SONG, id: 'arbol', title: 'Canción del Árbol', folderId: 'rock' };
  const RIVER = { ...SONG, id: 'rio', title: 'El río', artist: 'Peña Índigo' };
  const FOLDERS = [{ id: 'rock', name: 'Rock', parentId: null }];

  function startWithFolder(): FakeLibraryApp {
    const app = startDesktopApp();
    app.send({ type: 'library', folders: FOLDERS, songs: [TREE, RIVER] });
    return app;
  }

  it('Con tildes y en otra carpeta: se ve con «cancion del arbol» y con «ÁRBOL», y al borrar vuelven todas', () => {
    startWithFolder();

    for (const text of ['cancion del arbol', 'ÁRBOL']) {
      search(text);
      expect(songRows()).toEqual([expect.stringContaining('Canción del Árbol')]);
    }

    search('');
    expect(songRows()).toHaveLength(2);
  });

  it('al llegar la biblioteca otra vez se sigue viendo solo lo que se busca', () => {
    const app = startWithFolder();
    search('indigo');

    app.send({ type: 'library', folders: FOLDERS, songs: [TREE, { ...RIVER, timesPlayed: 2 }] });

    expect(songRows()).toEqual([expect.stringContaining('El río')]);
  });

  it('sin coincidencias no se ve ninguna canción ni la explicación de la biblioteca vacía', () => {
    startWithFolder();

    search('zzz');

    expect(songRows()).toEqual([]);
    expect(emptyExplanations()).toHaveLength(0);
  });
});

const orderSelector = () => visible<HTMLSelectElement>('select', 'Ordenar por');

function chooseOrder(name: string): void {
  const selector = orderSelector();
  const option = [...selector.options].find((candidate) => textOf(candidate) === name);
  if (!option) throw new Error(`No se puede ordenar por "${name}"`);
  selector.value = option.value;
  selector.dispatchEvent(new Event('change', { bubbles: true }));
}

describe('Ordenar', () => {
  const BETA = { ...SONG, id: 'beta', title: 'Beta', artist: 'Mar', timesPlayed: 5 };
  const GAMMA = { ...SONG, id: 'gamma', title: 'Gamma', artist: 'Ana', timesPlayed: 3, lastPlayedAt: 300 };
  const ALPHA = { ...SONG, id: 'alfa', title: 'Alfa', artist: 'Zoe', timesPlayed: 1, lastPlayedAt: 200 };

  const shownTitles = () => songRows().map((row) => row.match(/Alfa|Beta|Gamma/)?.[0]);

  it('al principio están ordenadas por título', () => {
    startWithSongs(BETA, GAMMA, ALPHA);

    expect(textOf(orderSelector().selectedOptions[0]!)).toBe('Título');
    expect(shownTitles()).toEqual(['Alfa', 'Beta', 'Gamma']);
  });

  it('Cada orden: la lista queda en el orden elegido', () => {
    startWithSongs(BETA, GAMMA, ALPHA);

    for (const [name, titles] of [
      ['Artista', ['Gamma', 'Beta', 'Alfa']],
      ['Veces tocada', ['Beta', 'Gamma', 'Alfa']],
      ['Última vez', ['Gamma', 'Alfa', 'Beta']],
      ['Título', ['Alfa', 'Beta', 'Gamma']],
    ] as const) {
      chooseOrder(name);
      expect(shownTitles()).toEqual(titles);
    }
  });

  it('el orden elegido se mantiene al buscar y al llegar la biblioteca otra vez', () => {
    const app = startWithSongs(BETA, GAMMA, ALPHA);
    chooseOrder('Veces tocada');

    search('m');
    expect(shownTitles()).toEqual(['Beta', 'Gamma']);

    search('');
    app.send({ type: 'library', folders: [], songs: [BETA, GAMMA, { ...ALPHA, timesPlayed: 9 }] });
    expect(shownTitles()).toEqual(['Alfa', 'Beta', 'Gamma']);
    expect(textOf(orderSelector().selectedOptions[0]!)).toBe('Veces tocada');
  });
});

const folderList = () => {
  const list = root.querySelector<HTMLElement>('section[aria-label="Biblioteca"] [aria-label="Carpetas"]');
  if (!list) throw new Error('No hay ninguna lista de carpetas');
  return list;
};

const folderButtons = () => [...folderList().querySelectorAll<HTMLButtonElement>('button.folder-name')].filter(isVisible);

function folderButton(name: string): HTMLButtonElement {
  const found = folderButtons().find((candidate) => textOf(candidate) === name);
  if (!found) throw new Error(`No existe la carpeta "${name}" en la lista`);
  return found;
}

const showFolder = (name: string) => folderButton(name).click();

const folderNames = () => folderButtons().map(textOf);

const shownFolder = () => folderButtons().filter((found) => found.getAttribute('aria-pressed') === 'true').map(textOf);

function type(name: string, value: string): void {
  visible<HTMLInputElement>('input[type="text"]', name).value = value;
}

function createFolder(name: string): void {
  if (findButton('+ Nueva carpeta')) click('+ Nueva carpeta');
  type('Nueva carpeta', name);
  click('Crear');
}

/** El botón «⋯» de la carpeta elegida, si lo tiene. */
const folderMenu = () => folderList().querySelector<HTMLButtonElement>('button.folder-actions');

function chooseFolderAction(action: string): void {
  folderMenu()!.click();
  click(action);
}

/** Escribe el nombre en el campo de renombrar, que se abre desde el menú si no lo está. */
function renameShownFolder(name: string): void {
  if (folderMenu()) chooseFolderAction('Renombrar');
  type('Nombre de la carpeta', name);
  click('Renombrar');
}

function mark(...names: string[]): void {
  for (const name of names) visible<HTMLInputElement>('input[type="checkbox"]', `Marcar ${name}`).click();
}

function moveMarkedTo(folder: string): void {
  const selector = visible<HTMLSelectElement>('select', 'Mover a');
  const option = [...selector.options].find((candidate) => textOf(candidate) === folder);
  if (!option) throw new Error(`No se puede mover a "${folder}"`);
  selector.value = option.value;
  selector.dispatchEvent(new Event('change', { bubbles: true }));
  findButton('Mover')?.click();
}

const folderCommands = (app: FakeLibraryApp) =>
  app.commands().filter(({ type }) => ['createFolder', 'renameFolder', 'deleteFolder', 'moveSongs'].includes(type));

const shownSongs = () => songRows().map((row) => row.match(/Uno|Dos|Tres/)?.[0]);

describe('Carpetas', () => {
  const ROCK = { id: 'rock', name: 'Rock', parentId: null };
  const LIVE = { id: 'directo', name: 'En vivo', parentId: null };
  const ONE = { ...SONG, id: 'uno', title: 'Uno' };
  const TWO = { ...SONG, id: 'dos', title: 'Dos' };
  const THREE = { ...SONG, id: 'tres', title: 'Tres', folderId: 'rock' };

  function startWithFolders(...songs: LibrarySong[]): FakeLibraryApp {
    const app = startDesktopApp();
    app.send({ type: 'library', folders: [ROCK, LIVE], songs });
    return app;
  }

  it('la lista lateral tiene «Todas», «Sin carpeta» y cada carpeta, con «Todas» a la vista al principio', () => {
    startWithFolders(ONE, TWO, THREE);

    expect(folderNames().slice(0, 2)).toEqual(['Todas', 'Sin carpeta']);
    expect(folderNames().slice(2).sort()).toEqual(['En vivo', 'Rock']);
    expect(shownFolder()).toEqual(['Todas']);
    expect(shownSongs()).toEqual(['Dos', 'Tres', 'Uno']);
  });

  it('al elegir una carpeta se ven solo sus canciones, y una sin ninguna no muestra la explicación', () => {
    startWithFolders(ONE, TWO, THREE);

    for (const [folder, songs] of [
      ['Sin carpeta', ['Dos', 'Uno']],
      ['Rock', ['Tres']],
      ['En vivo', []],
      ['Todas', ['Dos', 'Tres', 'Uno']],
    ] as const) {
      showFolder(folder);
      expect(shownFolder()).toEqual([folder]);
      expect(shownSongs()).toEqual(songs);
      expect(emptyExplanations()).toHaveLength(0);
    }
  });

  it('con texto en la búsqueda se mira en todas las carpetas, y al borrarlo vuelve la elegida', () => {
    startWithFolders(ONE, TWO, THREE);
    showFolder('Sin carpeta');

    search('tres');
    expect(shownSongs()).toEqual(['Tres']);

    search('');
    expect(shownSongs()).toEqual(['Dos', 'Uno']);
  });

  it('crear una carpeta manda su nombre sin espacios sobrantes, y aparece cuando la app contesta', () => {
    const app = startWithFolders(ONE);

    createFolder('  Ensayo  ');

    expect(folderCommands(app)).toEqual([{ type: 'createFolder', name: 'Ensayo', parentId: null }]);
    expect(findButton('+ Nueva carpeta')).toBeDefined();
    app.send({ type: 'library', folders: [ROCK, LIVE, { id: 'ensayo', name: 'Ensayo', parentId: null }], songs: [ONE] });
    expect(folderNames()).toContain('Ensayo');
  });

  it('renombrar y borrar solo se ofrecen con una carpeta a la vista, no con «Todas» ni «Sin carpeta»', () => {
    startWithFolders(ONE);

    for (const folder of ['Todas', 'Sin carpeta']) {
      showFolder(folder);
      expect(folderMenu()).toBeNull();
    }

    showFolder('Rock');
    folderMenu()!.click();
    expect(findButton('Renombrar')).toBeDefined();
    expect(findButton('Borrar')).toBeDefined();
  });

  it('Renombrar y borrar: «Rock» pasa a «Directo», se borra sin preguntar y sus canciones quedan en «Sin carpeta»', () => {
    const app = startWithFolders(ONE, THREE);
    showFolder('Rock');

    renameShownFolder(' Directo ');
    expect(folderCommands(app)).toEqual([{ type: 'renameFolder', id: 'rock', name: 'Directo' }]);
    app.send({ type: 'library', folders: [{ id: 'rock', name: 'Directo', parentId: null }, LIVE], songs: [ONE, THREE] });
    expect(shownFolder()).toEqual(['Directo']);
    expect(shownSongs()).toEqual(['Tres']);

    chooseFolderAction('Borrar');
    expect(folderCommands(app).at(-1)).toEqual({ type: 'deleteFolder', id: 'rock' });
    app.send({ type: 'library', folders: [LIVE], songs: [ONE, { ...THREE, folderId: null }] });

    expect(folderNames()).toEqual(['Todas', 'Sin carpeta', 'En vivo']);
    expect(shownFolder()).toEqual(['Todas']);
    showFolder('Sin carpeta');
    expect(shownSongs()).toEqual(['Tres', 'Uno']);
  });

  it('el nombre que se está escribiendo no se pierde al llegar la biblioteca otra vez', () => {
    const app = startWithFolders(ONE);
    const nameBox = () => visible<HTMLInputElement>('input[type="text"]', 'Nombre de la carpeta');
    showFolder('Rock');
    chooseFolderAction('Renombrar');
    type('Nombre de la carpeta', 'Dire');

    app.send({ type: 'library', folders: [ROCK, LIVE], songs: [ONE, TWO] });
    expect(nameBox().value).toBe('Dire');

    showFolder('En vivo');
    chooseFolderAction('Renombrar');
    expect(nameBox().value).toBe('En vivo');
    showFolder('Rock');
    chooseFolderAction('Renombrar');
    expect(nameBox().value).toBe('Rock');
  });

  it('se puede cambiar solo las mayúsculas del nombre de una carpeta', () => {
    const app = startWithFolders(ONE);
    showFolder('Rock');

    renameShownFolder('ROCK');

    expect(folderCommands(app)).toEqual([{ type: 'renameFolder', id: 'rock', name: 'ROCK' }]);
  });

  const INVALID = ['', '   ', 'Rock', ' rock ', 'RÓCK', 'Sin carpeta', 'sin CARPETA', 'Todas', 'tódas'];

  it.each(INVALID)('crear «%s» no vale: se dice y no se manda nada', (name) => {
    const app = startWithFolders(ONE);

    createFolder(name);

    expect(libraryNotice()).toMatch(/nombre/i);
    expect(folderCommands(app)).toEqual([]);
    expect(folderNames()).toHaveLength(4);
  });

  it.each(['', '  ', 'en vivo', 'En Vívo', 'Sin carpeta', 'Todas'])(
    'renombrar «Rock» a «%s» no vale: se dice y no se manda nada',
    (name) => {
      const app = startWithFolders(ONE);
      showFolder('Rock');

      renameShownFolder(name);

      expect(libraryNotice()).toMatch(/nombre/i);
      expect(folderCommands(app)).toEqual([]);
      // El campo sigue abierto en el sitio de «Rock», con lo escrito.
      expect(visible<HTMLInputElement>('input[type="text"]', 'Nombre de la carpeta').value).toBe(name);
    },
  );

  it('el aviso del nombre se quita al crear después una que sí vale', () => {
    startWithFolders(ONE);
    createFolder('Rock');

    createFolder('Ensayo');

    expect(libraryNotice()).toBe('');
  });

  it('Mover varias: se marcan dos y se mueven a «Rock»; «Rock» tiene esas dos y «Sin carpeta», la otra', () => {
    const songs = [ONE, TWO, { ...THREE, folderId: null }];
    const app = startWithFolders(...songs);
    mark('Uno', 'Dos');

    moveMarkedTo('Rock');

    const [command, ...others] = folderCommands(app);
    expect(others).toEqual([]);
    if (command?.type !== 'moveSongs') throw new Error('No se ha mandado mover');
    expect(command.folderId).toBe('rock');
    expect([...command.ids].sort()).toEqual(['dos', 'uno']);
    app.send({
      type: 'library',
      folders: [ROCK, LIVE],
      songs: [{ ...ONE, folderId: 'rock' }, { ...TWO, folderId: 'rock' }, songs[2]!],
    });
    showFolder('Rock');
    expect(shownSongs()).toEqual(['Dos', 'Uno']);
    showFolder('Sin carpeta');
    expect(shownSongs()).toEqual(['Tres']);
  });

  it('a «Sin carpeta» se mueve sin carpeta', () => {
    const app = startWithFolders(THREE);
    mark('Tres');

    moveMarkedTo('Sin carpeta');

    expect(folderCommands(app)).toEqual([{ type: 'moveSongs', ids: ['tres'], folderId: null }]);
  });

  it('sin ninguna marcada, no se manda nada', () => {
    const app = startWithFolders(ONE);

    findButton('Mover')?.click();

    expect(folderCommands(app)).toEqual([]);
  });

  it('las movidas quedan sin marcar, y no se vuelven a mover', () => {
    const app = startWithFolders(ONE, TWO);
    mark('Uno');
    moveMarkedTo('Rock');
    app.send({ type: 'library', folders: [ROCK, LIVE], songs: [{ ...ONE, folderId: 'rock' }, TWO] });

    expect(visible<HTMLInputElement>('input[type="checkbox"]', 'Marcar Uno').checked).toBe(false);
    findButton('Mover')?.click();
    expect(folderCommands(app)).toHaveLength(1);
  });

  it('las marcas siguen al ordenar, y solo se mueven las que están a la vista', () => {
    const app = startWithFolders(ONE, TWO, THREE);
    mark('Uno', 'Tres');
    chooseOrder('Artista');
    expect(visible<HTMLInputElement>('input[type="checkbox"]', 'Marcar Uno').checked).toBe(true);

    showFolder('Sin carpeta');
    moveMarkedTo('En vivo');

    expect(folderCommands(app)).toEqual([{ type: 'moveSongs', ids: ['uno'], folderId: 'directo' }]);
  });
});

describe('Biblioteca rápida', () => {
  it('500 canciones: la lista se ve en menos de 1 segundo desde que llega', () => {
    const songs = Array.from({ length: 500 }, (_, index) => ({
      ...SONG,
      id: `cancion-${index}`,
      title: `Canción número ${(index * 37) % 500}`,
      artist: `Artista ${index % 40}`,
      instruments: ['guitar', 'bass', 'drums'] as LibrarySong['instruments'],
      folderId: index % 3 === 0 ? 'rock' : null,
      timesPlayed: index % 7,
      secondsPlayed: index * 11,
      lastPlayedAt: index % 4 === 0 ? null : new Date(2026, 0, 1).getTime() + index * 3_600_000,
    }));
    const app = startDesktopApp();

    const start = performance.now();
    app.send({ type: 'library', folders: [{ id: 'rock', name: 'Rock', parentId: null }], songs });
    const milliseconds = performance.now() - start;

    expect(root.querySelectorAll('[aria-label="Canciones"] li')).toHaveLength(500);
    expect(milliseconds).toBeLessThan(1000);
  });
});

describe('Avisos de la biblioteca', () => {
  it('el contenido que llega tarde de una canción pedida antes se ignora', async () => {
    const app = startWithSongs(QUINTET, REPEATS);
    click('Ejercicio de prueba');
    click('Con repeticiones');

    app.send({ type: 'songContent', id: QUINTET.id, data: songData(QUINTET.fileName) });
    app.send({ type: 'songUnavailable', id: QUINTET.id });

    expect(isShown('Biblioteca')).toBe(true);
    expect(isShown('Preparación')).toBe(false);
    expect(libraryNotice()).toBe('');
    app.send({ type: 'songContent', id: REPEATS.id, data: songData(REPEATS.fileName) });
    await vi.waitFor(() => expect(isShown('Preparación')).toBe(true));
    expect(preparation().querySelector('h1')?.textContent).toBe(REPEATS.title);
  });

  it('un aviso que se repite no se acumula', () => {
    const app = startWithSongs(SONG);

    app.send({ type: 'writeFailed' });
    app.send({ type: 'writeFailed' });
    app.send({ type: 'writeFailed' });

    expect(root.querySelectorAll('section[aria-label="Biblioteca"] [role="alert"] p')).toHaveLength(1);
  });

  it('cualquier fallo al leer un archivo lo nombra, y los demás se añaden', async () => {
    const app = startWithEmptyLibrary();
    vi.spyOn(console, 'error').mockImplementation(() => {});

    chooseFiles(new File(['fallo inesperado'], 'raro.gp'), scoreFile('repeats.gp'));

    await vi.waitFor(() => expect(addCommands(app)).toHaveLength(1));
    expect(addCommands(app)[0]!.fileName).toBe('repeats.gp');
    expect(libraryNotice()).toContain('raro.gp');
  });
});

describe('Recordar la última pista elegida, con la app sonando', () => {
  it('con la pista guardada, «Tocar» manda la canción al motor y después sus notas a comprobar', async () => {
    const desktop = createFakeDesktopApp({} as SoundState);
    const sent: SoundCommand[] = [];
    const send = desktop.bridge.send;
    desktop.bridge.send = (command) => {
      sent.push(command);
      send(command);
    };
    const app = createFakeLibraryApp();
    startApp(createFakeHighway, desktop.bridge, null, app.environment);
    const quintet = { ...QUINTET, lastTrack: 1 };
    app.send({ type: 'library', folders: [], songs: [quintet] });
    await openSong(app, quintet);

    play();

    const types = sent.map(({ type }) => type);
    expect(types).toContain('loadSong');
    expect(types.indexOf('setCheckedNotes')).toBeGreaterThan(types.indexOf('loadSong'));
    const checked = desktop.checkedNotes().at(-1)!;
    // Las del bajo, la pista guardada, que tiene cuatro cuerdas.
    expect(checked.strings).toHaveLength(4);
    expect(checked.notes.length).toBeGreaterThan(0);
  });
});
