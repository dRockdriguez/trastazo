import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LibraryFolder, LibrarySong } from '../src/library-bridge';
import { installFakeDialogs, isReachable } from './fake-dialog';
import { createFakeLibraryApp, type FakeLibraryApp } from './fake-library';
import {
  button,
  click,
  createFakeHighway,
  findButton,
  isVisible,
  root,
  startApp,
  textOf,
  visible,
} from './screen-helpers';

vi.mock('../src/highway', async () => ({ createHighway: (await import('./screen-helpers')).createFakeHighway }));

const folder = (id: string, name: string, parentId: string | null = null): LibraryFolder => ({ id, name, parentId });

/** Desordenadas a propósito: una hija llega antes que su madre. */
const FOLDERS = [
  folder('2025', '2025', 'directo'),
  folder('zeta', 'Zeta'),
  folder('ideas', 'Ideas', 'grupo'),
  folder('directo', 'Directo', 'grupo'),
  folder('grupo', 'Grupo'),
  folder('ensayos', 'Ensayos'),
];

const song = (id: string, title: string, folderId: string | null): LibrarySong => ({
  id,
  fileName: `${id}.gp`,
  title,
  artist: '',
  instruments: ['guitar'],
  folderId,
  timesPlayed: 0,
  secondsPlayed: 0,
  lastPlayedAt: null,
  lastTrack: null,
});

const SONGS = [
  song('a', 'Uno', 'grupo'),
  song('b', 'Dos', 'directo'),
  song('c', 'Tres', '2025'),
  song('d', 'Cuatro', 'zeta'),
];

function startWithTree(folders = FOLDERS): FakeLibraryApp {
  const app = createFakeLibraryApp();
  startApp(createFakeHighway, null, null, app.environment);
  app.send({ type: 'library', folders, songs: SONGS });
  return app;
}

const folderList = () => root.querySelector<HTMLElement>('section[aria-label="Biblioteca"] [aria-label="Carpetas"]')!;

/** Los botones que eligen qué se ve. Los de plegar son los que llevan `aria-expanded`. */
const folderButtons = () =>
  [...folderList().querySelectorAll<HTMLButtonElement>('button.folder-name')].filter(isVisible);

const folderNames = () => folderButtons().map(textOf);

function folderButton(name: string): HTMLButtonElement {
  const found = folderButtons().find((candidate) => textOf(candidate) === name);
  if (!found) throw new Error(`No existe la carpeta "${name}" en la lista`);
  return found;
}

/** El botón de plegar de una carpeta, que la nombra en su texto o en su `aria-label`. */
function toggle(name: string): HTMLButtonElement {
  const found = [...folderList().querySelectorAll<HTMLButtonElement>('button.folder-toggle')]
    .filter(isVisible)
    .find((candidate) => (candidate.getAttribute('aria-label') ?? textOf(candidate)).includes(name));
  if (!found) throw new Error(`La carpeta "${name}" no se puede plegar`);
  return found;
}

const shownSongs = () =>
  [...root.querySelectorAll('[aria-label="Canciones"] li')]
    .filter(isVisible)
    .map((row) => textOf(row).match(/Uno|Dos|Tres|Cuatro/)?.[0])
    .sort();

const ALL_FOLDERS = ['Todas', 'Sin carpeta', 'Ensayos', 'Grupo', 'Directo', '2025', 'Ideas', 'Zeta'];

describe('Carpetas en árbol', () => {
  it('cada carpeta va dentro de su madre, desplegada y en orden alfabético en cada nivel', () => {
    startWithTree();

    expect(folderNames()).toEqual(ALL_FOLDERS);
    const item = (name: string) => folderButton(name).closest('li')!;
    expect(item('Grupo')).not.toBeNull();
    expect(item('Grupo').contains(item('Directo'))).toBe(true);
    expect(item('Grupo').contains(item('Ideas'))).toBe(true);
    expect(item('Directo').contains(item('2025'))).toBe(true);
    expect(item('Grupo').contains(folderButton('Zeta'))).toBe(false);
  });

  it('solo las carpetas con subcarpetas se pueden plegar, y empiezan desplegadas', () => {
    startWithTree();

    const toggles = [...folderList().querySelectorAll('button.folder-toggle')].filter(isVisible);

    expect(toggles).toHaveLength(2);
    expect(toggle('Grupo').getAttribute('aria-expanded')).toBe('true');
    expect(toggle('Directo').getAttribute('aria-expanded')).toBe('true');
  });

  it('Elegir y plegar: al elegir una carpeta se ven sus canciones y las de sus subcarpetas a cualquier nivel', () => {
    startWithTree();

    folderButton('Grupo').click();
    expect(shownSongs()).toEqual(['Dos', 'Tres', 'Uno']);

    folderButton('Directo').click();
    expect(shownSongs()).toEqual(['Dos', 'Tres']);
  });

  it('Elegir y plegar: al plegar «Grupo» no se ven sus subcarpetas, y al desplegarla vuelven', () => {
    startWithTree();

    toggle('Grupo').click();
    expect(toggle('Grupo').getAttribute('aria-expanded')).toBe('false');
    expect(folderNames()).toEqual(['Todas', 'Sin carpeta', 'Ensayos', 'Grupo', 'Zeta']);

    toggle('Grupo').click();
    expect(toggle('Grupo').getAttribute('aria-expanded')).toBe('true');
    expect(folderNames()).toEqual(ALL_FOLDERS);
  });

  it('lo plegado sigue plegado al llegar la biblioteca otra vez', () => {
    const app = startWithTree();
    toggle('Grupo').click();

    app.send({ type: 'library', folders: FOLDERS, songs: SONGS });

    expect(toggle('Grupo').getAttribute('aria-expanded')).toBe('false');
    expect(folderNames()).not.toContain('Directo');
  });
});

describe('«Mover a» con la ruta completa', () => {
  const SAME_NAMES = [
    folder('rock', 'Rock'),
    folder('jazz', 'Jazz'),
    folder('rock-solos', 'Solos', 'rock'),
    folder('jazz-solos', 'Solos', 'jazz'),
    folder('rapidos', 'Rápidos', 'rock-solos'),
  ];
  const target = () => visible<HTMLSelectElement>('select', 'Mover a');

  it('cada carpeta se ofrece con su ruta, y las que se llaman igual se distinguen', () => {
    startWithTree(SAME_NAMES);
    // La barra, con el destino, solo sale con canciones marcadas.
    visible<HTMLInputElement>('input[type="checkbox"]', 'Marcar Uno').click();

    expect([...target().options].map(textOf).sort()).toEqual(
      ['Sin carpeta', 'Jazz', 'Jazz / Solos', 'Rock', 'Rock / Solos', 'Rock / Solos / Rápidos'].sort(),
    );
  });

  it('elegir una ruta mueve las marcadas a esa carpeta', () => {
    const app = startWithTree(SAME_NAMES);
    visible<HTMLInputElement>('input[type="checkbox"]', 'Marcar Uno').click();

    const option = [...target().options].find((candidate) => textOf(candidate) === 'Rock / Solos');
    expect(option).toBeDefined();
    target().value = option!.value;
    findButton('Mover')!.click();

    expect(app.commands().at(-1)).toEqual({ type: 'moveSongs', ids: ['a'], folderId: 'rock-solos' });
  });
});

const folderCommands = (app: FakeLibraryApp) =>
  app.commands().filter(({ type }) => ['createFolder', 'renameFolder', 'deleteFolder'].includes(type));

function type(box: string, value: string): void {
  visible<HTMLInputElement>('input[type="text"]', box).value = value;
}

const menu = () => folderList().querySelector<HTMLButtonElement>('button.folder-actions');

function chooseAction(action: string): void {
  menu()!.click();
  click(action);
}

/** Abre el campo de nombre que toque, escribe y confirma. */
function createFolder(name: string): void {
  click('+ Nueva carpeta');
  type('Nueva carpeta', name);
  click('Crear');
}

function createSubfolder(name: string): void {
  chooseAction('Crear subcarpeta');
  type('Nombre de la subcarpeta', name);
  click('Crear');
}

function rename(name: string): void {
  chooseAction('Renombrar');
  type('Nombre de la carpeta', name);
  click('Renombrar');
}

const notice = () => textOf(root.querySelector('section[aria-label="Biblioteca"] [role="alert"]')!);

/** «Rock» y «Jazz», y dentro de «Rock», «Solos» y «Directo». */
const HAND_MADE = [
  folder('rock', 'Rock'),
  folder('jazz', 'Jazz'),
  folder('solos', 'Solos', 'rock'),
  folder('directo', 'Directo', 'rock'),
];

describe('Crear subcarpeta', () => {
  it('solo se ofrece con una carpeta elegida, además de «+ Nueva carpeta»', () => {
    startWithTree(HAND_MADE);

    for (const view of ['Todas', 'Sin carpeta']) {
      folderButton(view).click();
      expect(menu()).toBeNull();
      expect(findButton('+ Nueva carpeta')).toBeDefined();
    }

    for (const view of ['Rock', 'Solos']) {
      folderButton(view).click();
      menu()!.click();
      expect(findButton('Crear subcarpeta')).toBeDefined();
      expect(findButton('+ Nueva carpeta')).toBeDefined();
    }
  });

  it('Subcarpeta a mano: «Solos» se crea dentro de «Jazz» aunque «Rock» ya tenga otra', () => {
    const app = startWithTree(HAND_MADE);
    folderButton('Jazz').click();
    createSubfolder('  Solos  ');

    expect(folderCommands(app)).toEqual([{ type: 'createFolder', name: 'Solos', parentId: 'jazz' }]);
    expect(findButton('Crear')).toBeUndefined();
    expect(notice()).toBe('');
  });

  it('con una carpeta elegida, «+ Nueva carpeta» sigue creando en el primer nivel', () => {
    const app = startWithTree(HAND_MADE);
    folderButton('Rock').click();
    createFolder('Blues');

    expect(folderCommands(app)).toEqual([{ type: 'createFolder', name: 'Blues', parentId: null }]);
  });
});

describe('Nombres repetidos solo entre hermanas', () => {
  it.each(['', '  ', 'Solos', ' sólos ', 'DIRECTO', 'Todas', 'sin carpeta'])(
    'crear la subcarpeta «%s» en «Rock» no vale: se dice y no se manda nada',
    (name) => {
      const app = startWithTree(HAND_MADE);
      folderButton('Rock').click();
      createSubfolder(name);

      expect(notice()).toMatch(/nombre/i);
      expect(folderCommands(app)).toEqual([]);
    },
  );

  it.each(['Rock', 'Jazz'])('dentro de «Rock» vale «%s», que solo está en el primer nivel', (name) => {
    const app = startWithTree(HAND_MADE);
    folderButton('Rock').click();
    createSubfolder(name);

    expect(folderCommands(app)).toEqual([{ type: 'createFolder', name, parentId: 'rock' }]);
  });

  it('en el primer nivel vale el nombre de una subcarpeta', () => {
    const app = startWithTree(HAND_MADE);
    createFolder('Solos');

    expect(folderCommands(app)).toEqual([{ type: 'createFolder', name: 'Solos', parentId: null }]);
  });

  it.each([
    ['Jazz', 'jazz', 'Solos'],
    ['Solos', 'solos', 'Jazz'],
  ])('renombrar «%s» con un nombre que está en otro sitio vale', (view, id, name) => {
    const app = startWithTree(HAND_MADE);
    folderButton(view).click();
    rename(name);

    expect(folderCommands(app)).toEqual([{ type: 'renameFolder', id, name }]);
  });

  it('renombrar una subcarpeta como su hermana no vale', () => {
    const app = startWithTree(HAND_MADE);
    folderButton('Solos').click();
    rename('dirécto');

    expect(notice()).toMatch(/nombre/i);
    expect(folderCommands(app)).toEqual([]);
  });
});

const openDialog = () => root.querySelector<HTMLDialogElement>('dialog[open]');

describe('Borrar con subcarpetas', () => {
  beforeEach(() => installFakeDialogs());

  it.each(['Grupo', 'Directo'])('borrar «%s» pide confirmación nombrándola, sin mandar nada', (name) => {
    const app = startWithTree();
    folderButton(name).click();

    chooseAction('Borrar');

    expect(openDialog()).not.toBeNull();
    expect(textOf(openDialog()!)).toContain(name);
    expect(isReachable(button('Cancelar'))).toBe(true);
    expect(isReachable(button('Borrar'))).toBe(true);
    expect(isReachable(folderButton('Zeta'))).toBe(false);
    expect(folderCommands(app)).toEqual([]);
  });

  it('cancelar no manda nada; pedirlo otra vez y confirmar manda borrar «Grupo» una sola vez', () => {
    const app = startWithTree();
    folderButton('Grupo').click();
    chooseAction('Borrar');

    click('Cancelar');

    expect(openDialog()).toBeNull();
    expect(folderCommands(app)).toEqual([]);
    expect(folderNames()).toEqual(ALL_FOLDERS);
    expect(shownSongs()).toEqual(['Dos', 'Tres', 'Uno']);

    chooseAction('Borrar');
    click('Borrar');

    expect(openDialog()).toBeNull();
    expect(folderCommands(app)).toEqual([{ type: 'deleteFolder', id: 'grupo' }]);
  });

  it('una subcarpeta sin subcarpetas se borra sin preguntar', () => {
    const app = startWithTree();
    folderButton('Ideas').click();

    chooseAction('Borrar');

    expect(openDialog()).toBeNull();
    expect(folderCommands(app)).toEqual([{ type: 'deleteFolder', id: 'ideas' }]);
  });
});
