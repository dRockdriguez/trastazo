import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LibraryFolder, LibrarySong } from '../src/library-bridge';
import { installFakeDialogs, pressKey } from './fake-dialog';
import { createFakeLibraryApp, type FakeLibraryApp } from './fake-library';
import { button, createFakeHighway, click, findButton, findVisible, isVisible, root, startApp, textOf, visible } from './screen-helpers';
import { openAppWindow } from './update-helpers';

vi.mock('../src/highway', async () => ({ createHighway: (await import('./screen-helpers')).createFakeHighway }));

const library = () => root.querySelector<HTMLElement>('section[aria-label="Biblioteca"]')!;

function start(): FakeLibraryApp {
  const app = createFakeLibraryApp();
  startApp(createFakeHighway, null, null, app.environment);
  return app;
}

const SONG: LibrarySong = {
  id: 'uno',
  fileName: 'uno.gp',
  title: 'Uno',
  artist: 'Los Ejemplos',
  instruments: ['guitar'],
  folderId: null,
  timesPlayed: 0,
  secondsPlayed: 0,
  lastPlayedAt: null,
  lastTrack: null,
};

const show = (app: FakeLibraryApp, songs: LibrarySong[] = [SONG], folders: LibraryFolder[] = []) =>
  app.send({ type: 'library', folders, songs });

describe('Franja de actualización en la biblioteca', () => {
  let desktop: ReturnType<typeof openAppWindow>;
  beforeEach(() => {
    desktop = openAppWindow();
  });
  afterEach(() => desktop.close());

  const receive = (version: string | null, needsMove = false) => desktop.emit('updateState', { version, needsMove });
  const strip = () => library().firstElementChild as HTMLElement;

  it('Con versión nueva y sin ella: la franja va la primera, por encima de la cabecera, y sin nada no se ve', () => {
    start();
    receive('0.3.0');

    expect(textOf(strip())).toContain('Está disponible la versión 0.3.0.');
    expect(strip().contains(button('Actualizar'))).toBe(true);
    expect(isVisible(strip())).toBe(true);

    receive(null);

    expect(isVisible(strip())).toBe(false);
  });

  it('Hay que mover la app: la misma franja lo explica, sin «Actualizar»', () => {
    start();
    receive(null, true);

    expect(textOf(strip())).toContain('arrástralo a Aplicaciones');
    expect(isVisible(strip().querySelector('button')!)).toBe(false);
  });
});

describe('Cabecera de la biblioteca', () => {
  it('Una sola fila: «Canciones», buscar, ordenar y los dos botones de añadir están juntos, arriba', () => {
    show(start());

    const header = library().querySelector('header')!;

    expect(header).toBe(library().firstElementChild);
    expect(textOf(header.querySelector('.screen-name')!)).toBe('Canciones');
    const search = visible<HTMLInputElement>('input[type="search"]', 'Buscar');
    expect(search.placeholder).toBe('Buscar por título o artista');
    for (const control of [
      search,
      visible('select', 'Ordenar por'),
      visible('input[type="file"]', 'Añadir canciones'),
      button('Añadir carpeta'),
    ]) {
      expect(header.contains(control)).toBe(true);
    }
  });
});

const emptyArea = () =>
  [...library().querySelectorAll<HTMLElement>('h2')].find((title) => textOf(title) === 'Todavía no hay canciones')
    ?.parentElement ?? null;

describe('Biblioteca vacía', () => {
  it('Primera vez: el mensaje y los dos botones en la zona de canciones, sin buscar ni ordenar', () => {
    show(start(), []);

    const empty = emptyArea()!;
    expect(isVisible(empty)).toBe(true);
    expect(textOf(empty)).toContain('Añade archivos de Guitar Pro sueltos o una carpeta entera.');
    expect(empty.contains(visible('input[type="file"]', 'Añadir canciones'))).toBe(true);
    expect(empty.contains(button('Añadir carpeta'))).toBe(true);
    expect(findVisible('input[type="search"]', 'Buscar')).toHaveLength(0);
    expect(findVisible('select', 'Ordenar por')).toHaveLength(0);
  });

  it('Al añadir la primera: se ve la lista, y en la cabecera buscar, ordenar y los dos botones de añadir', () => {
    const app = start();
    show(app, []);

    show(app);

    expect(isVisible(emptyArea()!)).toBe(false);
    const header = library().querySelector('header')!;
    for (const control of [
      visible('input[type="search"]', 'Buscar'),
      visible('select', 'Ordenar por'),
      visible('input[type="file"]', 'Añadir canciones'),
      button('Añadir carpeta'),
    ]) {
      expect(header.contains(control)).toBe(true);
    }
  });
});

const ROCK: LibraryFolder = { id: 'rock', name: 'Rock', parentId: null };

const folderColumn = () => library().querySelector<HTMLElement>('.folders')!;
const columnButtons = () => [...folderColumn().querySelectorAll('button')].filter(isVisible).map(textOf);
const nameBox = (name = 'Nueva carpeta') => visible<HTMLInputElement>('input[type="text"]', name);
const noNameBox = () => [...folderColumn().querySelectorAll('input')].filter(isVisible).length === 0;
const folderCommands = (app: FakeLibraryApp) =>
  app.commands().filter(({ type }) => ['createFolder', 'renameFolder', 'deleteFolder'].includes(type));
const notice = () => textOf(library().querySelector('[role="alert"]')!);

describe('Crear una carpeta desde la lista', () => {
  function openCreation(): FakeLibraryApp {
    const app = start();
    show(app, [SONG], [ROCK]);
    click('+ Nueva carpeta');
    return app;
  }

  it('«+ Nueva carpeta» va al final de la columna y se convierte en un campo con el cursor dentro', () => {
    const app = start();
    show(app, [SONG], [ROCK]);
    expect(columnButtons()).toEqual(['Todas', 'Sin carpeta', 'Rock', '+ Nueva carpeta']);
    expect(noNameBox()).toBe(true);

    click('+ Nueva carpeta');

    expect(document.activeElement).toBe(nameBox());
    expect(findButton('+ Nueva carpeta')).toBeUndefined();
    expect(findButton('Crear')).toBeDefined();
  });

  it.each([
    ['«Crear»', () => click('Crear')],
    ['Intro', () => nameBox().form!.requestSubmit()],
  ])('Crear: con %s se crea «Verano» y vuelve a verse «+ Nueva carpeta»', (_, confirm) => {
    const app = openCreation();
    nameBox().value = 'Verano';

    confirm();

    expect(folderCommands(app)).toEqual([{ type: 'createFolder', name: 'Verano', parentId: null }]);
    expect(noNameBox()).toBe(true);
    expect(document.activeElement).toBe(button('+ Nueva carpeta'));
  });

  it('Cancelar: Esc cierra el campo sin crear nada, y al volver a abrirlo está vacío', () => {
    const app = openCreation();
    nameBox().value = 'Verano';

    pressKey('Escape');

    expect(folderCommands(app)).toEqual([]);
    expect(noNameBox()).toBe(true);
    expect(document.activeElement).toBe(button('+ Nueva carpeta'));
    click('+ Nueva carpeta');
    expect(nameBox().value).toBe('');
  });

  it('Nombre que no vale: se avisa, el campo sigue abierto con «Todas» y no se crea nada', () => {
    const app = openCreation();
    nameBox().value = 'Todas';

    click('Crear');

    expect(notice()).toMatch(/nombre no vale/);
    expect(nameBox().value).toBe('Todas');
    expect(folderCommands(app)).toEqual([]);
  });
});

const ENSAYO: LibraryFolder = { id: 'ensayo', name: 'Ensayo', parentId: null };
const VERSIONS: LibraryFolder = { id: 'versiones', name: 'Versiones', parentId: 'ensayo' };

const folderButton = (name: string) => {
  const found = [...folderColumn().querySelectorAll('button')].find((each) => isVisible(each) && textOf(each) === name);
  if (!found) throw new Error(`No se ve la carpeta "${name}"`);
  return found;
};
const menuButton = () => findButton('Acciones de Ensayo');
const openDialog = () => root.querySelector<HTMLDialogElement>('dialog[open]');

describe('Menú de la carpeta elegida', () => {
  beforeEach(() => installFakeDialogs());

  function chooseEnsayo(folders = [ENSAYO, VERSIONS]): FakeLibraryApp {
    const app = start();
    show(app, [SONG], folders);
    folderButton('Ensayo').click();
    return app;
  }

  function openMenu(): void {
    click('Acciones de Ensayo');
  }

  it('Sin menú: «Todas» y «Sin carpeta» no tienen «⋯», ni quedan botones ni campos debajo de la lista', () => {
    const app = start();
    show(app, [SONG], [ENSAYO]);

    for (const view of ['Todas', 'Sin carpeta']) {
      folderButton(view).click();
      expect(menuButton()).toBeUndefined();
    }
    folderButton('Ensayo').click();

    expect(textOf(menuButton()!)).toBe('⋯');
    expect(columnButtons()).toEqual(['Todas', 'Sin carpeta', 'Ensayo', '⋯', '+ Nueva carpeta']);
    expect(noNameBox()).toBe(true);
  });

  it('el menú ofrece las tres acciones, con el foco en la primera, y se cierra con Esc y al pulsar fuera', () => {
    chooseEnsayo();
    openMenu();

    expect(['Crear subcarpeta', 'Renombrar', 'Borrar'].map((name) => findButton(name) !== undefined)).toEqual([
      true,
      true,
      true,
    ]);
    expect(document.activeElement).toBe(button('Crear subcarpeta'));
    expect(menuButton()!.getAttribute('aria-expanded')).toBe('true');

    pressKey('Escape');
    expect(findButton('Renombrar')).toBeUndefined();
    expect(document.activeElement).toBe(menuButton());

    openMenu();
    library().querySelector<HTMLElement>('header')!.click();
    expect(findButton('Renombrar')).toBeUndefined();
  });

  it('con el menú abierto, el botón de otra carpeta que recibe el foco sigue ahí y su clic la elige', () => {
    const other: LibraryFolder = { id: 'directo', name: 'Directo', parentId: null };
    chooseEnsayo([ENSAYO, other]);
    openMenu();

    // Como al pulsar con el ratón en Chrome: primero el foco y después el clic, en el mismo botón.
    const target = folderButton('Directo');
    target.focus();

    expect(target.isConnected).toBe(true);
    expect(findButton('Renombrar')).toBeUndefined();
    expect(menuButton()!.getAttribute('aria-expanded')).toBe('false');
    target.click();
    expect(folderButton('Directo').getAttribute('aria-pressed')).toBe('true');
  });

  it('Las tres acciones: crear «Solos» dentro, con el campo bajo la carpeta', () => {
    const app = chooseEnsayo();
    openMenu();

    click('Crear subcarpeta');

    const box = nameBox('Nombre de la subcarpeta');
    expect(document.activeElement).toBe(box);
    expect(folderButton('Ensayo').closest('li')!.contains(box)).toBe(true);
    box.value = 'Solos';
    click('Crear');
    expect(folderCommands(app)).toEqual([{ type: 'createFolder', name: 'Solos', parentId: 'ensayo' }]);
    expect(noNameBox()).toBe(true);
    expect(document.activeElement).toBe(folderButton('Ensayo'));
  });

  it('Las tres acciones: renombrar a «Directo», con el campo en su sitio', () => {
    const app = chooseEnsayo();
    openMenu();

    click('Renombrar');

    const box = nameBox('Nombre de la carpeta');
    expect(box.value).toBe('Ensayo');
    expect(document.activeElement).toBe(box);
    expect(findVisible('button', 'Ensayo')).toHaveLength(0);
    expect(() => folderButton('Ensayo')).toThrow();
    box.value = 'Directo';
    click('Renombrar');
    expect(folderCommands(app)).toEqual([{ type: 'renameFolder', id: 'ensayo', name: 'Directo' }]);
    expect(noNameBox()).toBe(true);
    expect(document.activeElement).toBe(folderButton('Ensayo'));
  });

  it('Esc cierra el campo de renombrar sin mandar nada', () => {
    const app = chooseEnsayo();
    openMenu();
    click('Renombrar');

    pressKey('Escape');

    expect(folderCommands(app)).toEqual([]);
    expect(noNameBox()).toBe(true);
    expect(document.activeElement).toBe(folderButton('Ensayo'));
  });

  it('Las tres acciones: borrar con subcarpetas pide confirmación, y el foco vuelve a «⋯» al cancelar', () => {
    const app = chooseEnsayo();
    openMenu();

    click('Borrar');

    expect(textOf(openDialog()!)).toContain('Ensayo');
    expect(folderCommands(app)).toEqual([]);
    click('Cancelar');
    expect(document.activeElement).toBe(menuButton());
    openMenu();
    click('Borrar');
    click('Borrar');
    expect(folderCommands(app)).toEqual([{ type: 'deleteFolder', id: 'ensayo' }]);
  });
});

describe('Barra para mover canciones', () => {
  const TWO: LibrarySong = { ...SONG, id: 'dos', title: 'Dos' };
  const bar = () => library().querySelector<HTMLElement>('.mover')!;
  const mark = (name: string) => visible<HTMLInputElement>('input[type="checkbox"]', `Marcar ${name}`).click();
  const count = () => textOf(bar().querySelector('p')!);
  const moves = (app: FakeLibraryApp) => app.commands().filter(({ type }) => type === 'moveSongs');

  function startWithTwo(): FakeLibraryApp {
    const app = start();
    show(app, [SONG, TWO], [ROCK]);
    return app;
  }

  function search(text: string): void {
    const box = visible<HTMLInputElement>('input[type="search"]', 'Buscar');
    box.value = text;
    box.dispatchEvent(new Event('input', { bubbles: true }));
  }

  it('Marcar y desmarcar: dice cuántas son y sin ninguna no está', () => {
    startWithTwo();
    expect(isVisible(bar())).toBe(false);

    mark('Uno');
    expect(isVisible(bar())).toBe(true);
    expect(count()).toBe('1 canción seleccionada');
    mark('Dos');
    expect(count()).toBe('2 canciones seleccionadas');
    mark('Dos');
    mark('Uno');
    expect(isVisible(bar())).toBe(false);
  });

  it('Solo las que se ven: con una búsqueda que muestra una, la barra dice 1 y «Mover» mueve solo esa', () => {
    const app = startWithTwo();
    mark('Uno');
    mark('Dos');

    search('dos');
    expect(count()).toBe('1 canción seleccionada');
    click('Mover');

    expect(moves(app)).toEqual([{ type: 'moveSongs', ids: ['dos'], folderId: null }]);
    expect(isVisible(bar())).toBe(false);
    search('');
    expect(count()).toBe('1 canción seleccionada');
  });

  it('Cancelar: quedan desmarcadas, la barra desaparece y no se mueve nada', () => {
    const app = startWithTwo();
    mark('Uno');
    mark('Dos');

    click('Cancelar');

    expect(isVisible(bar())).toBe(false);
    expect([...library().querySelectorAll<HTMLInputElement>('.songs input')].map((box) => box.checked)).toEqual([
      false,
      false,
    ]);
    expect(moves(app)).toEqual([]);
  });

  it('la barra va aparte de la lista, al final de la biblioteca, para no taparla', () => {
    startWithTwo();

    expect(bar().parentElement).toBe(library());
  });
});

describe('Biblioteca sin perder funciones: el foco', () => {
  const TWO: LibrarySong = { ...SONG, id: 'dos', title: 'Dos' };
  const focus = (element: HTMLElement) => {
    element.focus();
    expect(document.activeElement).toBe(element);
  };
  const checkbox = (name: string) => visible<HTMLInputElement>('input[type="checkbox"]', `Marcar ${name}`);
  const addSongs = () => visible<HTMLInputElement>('input[type="file"]', 'Añadir canciones');

  beforeEach(() => installFakeDialogs());

  it('al elegir una carpeta, el foco se queda en ella', () => {
    show(start(), [SONG], [ROCK]);
    focus(folderButton('Rock'));

    folderButton('Rock').click();

    expect(document.activeElement).toBe(folderButton('Rock'));
  });

  it('al llegar la biblioteca otra vez, el foco sigue en la carpeta elegida, sin perderse', () => {
    const app = start();
    show(app, [SONG], [ROCK]);
    folderButton('Rock').click();
    focus(folderButton('Rock'));

    show(app, [SONG], [{ ...ROCK, name: 'Directo' }]);

    expect(document.activeElement).toBe(folderButton('Directo'));
  });

  it('al llegar la biblioteca otra vez, lo escrito en un campo abierto y su foco no se pierden', () => {
    const app = start();
    show(app, [SONG], [ROCK]);
    folderButton('Rock').click();
    click('Acciones de Rock');
    click('Renombrar');
    nameBox('Nombre de la carpeta').value = 'Dire';

    show(app, [SONG], [ROCK]);

    expect(nameBox('Nombre de la carpeta').value).toBe('Dire');
    expect(document.activeElement).toBe(nameBox('Nombre de la carpeta'));
  });

  it('al borrar la carpeta elegida, el foco pasa a la que se ve, «Todas»', () => {
    const app = start();
    show(app, [SONG], [ROCK]);
    folderButton('Rock').click();
    click('Acciones de Rock');
    click('Borrar');

    show(app, [SONG], []);

    expect(document.activeElement).toBe(folderButton('Todas'));
  });

  it('al repintar la lista de canciones, el foco sigue en el mismo control de la misma canción', () => {
    const app = start();
    show(app, [SONG, TWO]);
    focus(checkbox('Uno'));

    show(app, [SONG, TWO]);

    expect(document.activeElement).toBe(checkbox('Uno'));
  });

  it('al quitar la canción con el foco, pasa a la que queda en su sitio, y sin ninguna, a «Añadir canciones»', () => {
    const app = start();
    show(app, [SONG, TWO]);
    focus(button('Quitar Dos'));

    show(app, [SONG]);
    expect(document.activeElement).toBe(button('Quitar Uno'));

    show(app, []);
    expect(document.activeElement).toBe(addSongs());
  });

  it('al vaciarse o llenarse la biblioteca, «Añadir carpeta» conserva el foco aunque cambie de sitio', () => {
    const app = start();
    show(app, []);
    focus(button('Añadir carpeta'));

    show(app);

    expect(document.activeElement).toBe(button('Añadir carpeta'));
  });

  it.each(['Mover', 'Cancelar'])('al pulsar «%s», la barra desaparece y el foco va a la primera que estaba marcada', (action) => {
    show(start(), [SONG, TWO]);
    checkbox('Uno').click();
    focus(button(action));

    click(action);

    expect(document.activeElement).toBe(checkbox('Uno'));
  });

  it('en la biblioteca, Tab recorre también los botones, que macOS se salta', () => {
    show(start(), [SONG], [ROCK]);
    focus(folderButton('Todas'));

    const event = pressKeyEvent('Tab');

    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(folderButton('Sin carpeta'));
  });

  it('en la biblioteca, Tab pasa de largo los diálogos cerrados, hacia delante y hacia atrás', () => {
    show(start(), [SONG], [ROCK]);
    focus(button('+ Nueva carpeta'));

    pressKeyEvent('Tab');

    expect(document.activeElement).toBe(checkbox('Uno'));

    document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', shiftKey: true, bubbles: true, cancelable: true }),
    );

    expect(document.activeElement).toBe(button('+ Nueva carpeta'));
  });

  it('el menú de la carpeta se cierra al salir de él con Tab', () => {
    show(start(), [SONG], [ROCK]);
    folderButton('Rock').click();
    click('Acciones de Rock');
    focus(button('Borrar'));

    folderButton('Todas').focus();

    expect(document.querySelector('.folder-menu')).toBeNull();
    expect(document.activeElement).toBe(folderButton('Todas'));
  });
});

function pressKeyEvent(key: string): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, code: key, bubbles: true, cancelable: true });
  document.activeElement!.dispatchEvent(event);
  return event;
}
