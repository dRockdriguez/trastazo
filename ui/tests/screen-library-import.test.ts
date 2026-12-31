import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LibraryCommand } from '../src/library-bridge';
import { installFakeDialogs, pressEscape } from './fake-dialog';
import { createFakeLibraryApp, type FakeLibraryApp } from './fake-library';
import { readTestScore } from './helpers';
import {
  button,
  click,
  createFakeHighway,
  damagedFile,
  findButton,
  isVisible,
  root,
  startApp,
  textOf,
} from './screen-helpers';

vi.mock('../src/highway', async () => ({ createHighway: (await import('./screen-helpers')).createFakeHighway }));

beforeEach(installFakeDialogs);

function start(): FakeLibraryApp {
  const app = createFakeLibraryApp();
  startApp(createFakeHighway, null, null, app.environment);
  app.send({ type: 'library', folders: [], songs: [] });
  return app;
}

const openDialogs = () => [...root.querySelectorAll('dialog')].filter((dialog) => dialog.open && isVisible(dialog));

/** El texto del diálogo abierto, o vacío si no hay ninguno. */
const dialogText = () => openDialogs().map(textOf).join(' ');

const commandsOf = <T extends LibraryCommand['type']>(app: FakeLibraryApp, type: T) =>
  app.commands().filter((command): command is Extract<LibraryCommand, { type: T }> => command.type === type);

const readIndexes = (app: FakeLibraryApp) => commandsOf(app, 'readImportFile').map(({ index }) => index);

const songData = Buffer.from(readTestScore('quintet.gp')).toString('base64');
const damagedData = async () => Buffer.from(await damagedFile().arrayBuffer()).toString('base64');

/** Elige una carpeta que la app recorre y en la que encuentra estas partituras. */
function scan(app: FakeLibraryApp, files: string[], unreadable: string[] = []): void {
  click('Añadir carpeta');
  app.send({ type: 'importScanning', name: 'Grupo' });
  app.send({ type: 'importScanned', files, unreadable });
}

async function awaitRead(app: FakeLibraryApp, index: number): Promise<void> {
  await vi.waitFor(() => expect(readIndexes(app).at(-1)).toBe(index));
}

async function awaitSong(app: FakeLibraryApp, index: number): Promise<void> {
  await vi.waitFor(() => expect(commandsOf(app, 'importSong').at(-1)?.index).toBe(index));
}

/** La app entrega la partitura pedida, la página la manda guardar y la app contesta. */
async function addFile(
  app: FakeLibraryApp,
  index: number,
  result: 'added' | 'present' | 'repeated' | 'failed' = 'added',
): Promise<void> {
  await awaitRead(app, index);
  app.send({ type: 'importFile', index, data: songData });
  await awaitSong(app, index);
  app.send({ type: 'importResult', index, result });
}

const awaitEnd = (app: FakeLibraryApp) =>
  vi.waitFor(() => expect(commandsOf(app, 'endImport')).toHaveLength(1));

const tenFiles = Array.from({ length: 10 }, (_, index) => `${index}.gp`);

describe('Añadir una carpeta completa', () => {
  it('«Añadir carpeta» está junto a «Añadir canciones» y pide la carpeta a la app, sin diálogo todavía', () => {
    const app = start();

    expect(button('Añadir carpeta').parentElement).toBe(root.querySelector('.add-songs')!.parentElement);
    click('Añadir carpeta');

    expect(commandsOf(app, 'chooseImportFolder')).toEqual([{ type: 'chooseImportFolder' }]);
    // Si se cierra el selector, la app no manda nada.
    expect(openDialogs()).toHaveLength(0);
  });

  it('mientras busca se ve un diálogo modal con «Buscando partituras…» y «Cancelar»', () => {
    const app = start();
    const showModal = vi.spyOn(HTMLDialogElement.prototype, 'showModal');
    click('Añadir carpeta');

    app.send({ type: 'importScanning', name: 'Grupo' });

    expect(openDialogs()).toHaveLength(1);
    expect(showModal).toHaveBeenCalled();
    expect(dialogText()).toContain('Buscando partituras…');
    expect(findButton('Cancelar')).toBeDefined();
    showModal.mockRestore();
  });

  it('pide las partituras de una en una y manda cada una con su título, artista e instrumentos', async () => {
    const app = start();

    scan(app, ['a.gp', 'Directo/b.gp']);

    await awaitRead(app, 0);
    expect(readIndexes(app)).toEqual([0]);
    app.send({ type: 'importFile', index: 0, data: songData });
    await awaitSong(app, 0);
    // Hasta que no contesta, no se pide la siguiente.
    expect(readIndexes(app)).toEqual([0]);
    const sent = commandsOf(app, 'importSong')[0]!;
    expect(sent).toMatchObject({ title: 'Ejercicio de prueba', artist: 'Trastazo' });
    expect([...sent.instruments].sort()).toEqual(['bass', 'drums', 'guitar']);
    app.send({ type: 'importResult', index: 0, result: 'added' });

    await addFile(app, 1);

    await awaitEnd(app);
    expect(readIndexes(app)).toEqual([0, 1]);
    expect(commandsOf(app, 'importSong').map(({ index }) => index)).toEqual([0, 1]);
    expect(commandsOf(app, 'addSong')).toHaveLength(0);
  });

  it('500 partituras: el avance dice cuántas lleva y cuántas faltan, y cambia mientras avanza', async () => {
    const app = start();

    scan(app, ['a.gp', 'b.gp', 'c.gp']);

    await vi.waitFor(() => expect(dialogText()).toContain('Llevas 0 de 3, faltan 3'));
    expect(findButton('Cancelar')).toBeDefined();
    await addFile(app, 0);
    await vi.waitFor(() => expect(dialogText()).toContain('Llevas 1 de 3, faltan 2'));
    await addFile(app, 1);
    await vi.waitFor(() => expect(dialogText()).toContain('Llevas 2 de 3, faltan 1'));
  });

  it('Una dañada: se añaden las otras dos y el resumen dice 2 añadidas y la nombra', async () => {
    const app = start();
    scan(app, ['a.gp', 'Directo/cortado.gp', 'b.gp']);

    await addFile(app, 0);
    await awaitRead(app, 1);
    app.send({ type: 'importFile', index: 1, data: await damagedData() });
    await addFile(app, 2);
    await awaitEnd(app);

    expect(commandsOf(app, 'importSong').map(({ index }) => index)).toEqual([0, 2]);
    expect(dialogText()).toMatch(/\b2 añadidas/);
    expect(dialogText()).toContain('Directo/cortado.gp');
    expect(dialogText()).not.toContain('a.gp');
  });

  it('la que la app no puede leer y las carpetas ilegibles se nombran, y sigue con las demás', async () => {
    const app = start();
    scan(app, ['nube.gp', 'b.gp'], ['Privada']);

    await awaitRead(app, 0);
    app.send({ type: 'importFileFailed', index: 0 });
    await addFile(app, 1);
    await awaitEnd(app);

    expect(dialogText()).toMatch(/\b1 añadida(?!s)/);
    expect(dialogText()).toContain('nube.gp');
    expect(dialogText()).toContain('Privada');
  });
});

describe('Resumen al añadir una carpeta', () => {
  it('dice cuántas ha añadido, cuántas ya estaban, cuántas repetidas y cuáles no ha guardado; «Cerrar» lo cierra', async () => {
    const app = start();
    scan(app, ['a.gp', 'b.gp', 'c.gp', 'd.gp', 'Directo/llena.gp']);

    await addFile(app, 0, 'added');
    await addFile(app, 1, 'present');
    await addFile(app, 2, 'present');
    await addFile(app, 3, 'repeated');
    await addFile(app, 4, 'failed');
    await awaitEnd(app);

    expect(dialogText()).toMatch(/\b1 añadida(?!s)/);
    expect(dialogText()).toMatch(/\b2 ya estaban/);
    expect(dialogText()).toMatch(/\b1 repetida(?!s)/);
    expect(dialogText()).toContain('Directo/llena.gp');
    expect(dialogText()).not.toContain('Cancelado');
    expect(findButton('Cancelar')).toBeUndefined();

    click('Cerrar');

    expect(openDialogs()).toHaveLength(0);
  });

  it('sin repetidas ni fallos no los menciona, y la segunda vez empieza de cero', async () => {
    const app = start();
    scan(app, ['a.gp']);
    await addFile(app, 0);
    await awaitEnd(app);
    expect(dialogText()).not.toMatch(/repetid|guardad|leer|leíd/i);
    click('Cerrar');

    scan(app, ['b.gp', 'c.gp']);

    await vi.waitFor(() => expect(dialogText()).toContain('Llevas 0 de 2, faltan 2'));
    expect(dialogText()).not.toMatch(/añadida/);
  });

  it('Sin partituras: dice que no hay ninguna en la carpeta, sin pedir nada', async () => {
    const app = start();

    scan(app, []);

    await vi.waitFor(() => expect(dialogText()).toContain('No hay ninguna partitura en «Grupo»'));
    expect(readIndexes(app)).toEqual([]);
    await awaitEnd(app);
    click('Cerrar');
    expect(openDialogs()).toHaveLength(0);
  });
});

describe('Fallo al crear las carpetas', () => {
  it('writeFailed mientras busca: se cierra el diálogo y se ve el aviso de la biblioteca', () => {
    const app = start();
    click('Añadir carpeta');
    app.send({ type: 'importScanning', name: 'Grupo' });

    app.send({ type: 'writeFailed' });

    expect(openDialogs()).toHaveLength(0);
    expect(textOf(root.querySelector('[role="alert"]')!)).toBe('No se ha podido guardar el cambio en la biblioteca.');
  });
});

describe('Cancelar al añadir una carpeta', () => {
  it('Cancelar a medias: con 3 de 10 añadidas no se añade ninguna más y el resumen dice «Cancelado»', async () => {
    const app = start();
    scan(app, tenFiles);
    for (const index of [0, 1, 2]) await addFile(app, index);
    await awaitRead(app, 3);

    click('Cancelar');
    // Lo que ya venía de camino se ignora.
    app.send({ type: 'importFile', index: 3, data: songData });
    await new Promise((resolve) => setTimeout(resolve));

    expect(commandsOf(app, 'endImport')).toHaveLength(1);
    expect(commandsOf(app, 'importSong')).toHaveLength(3);
    expect(readIndexes(app)).toEqual([0, 1, 2, 3]);
    expect(dialogText()).toContain('Cancelado');
    expect(dialogText()).toMatch(/\b3 añadidas/);
    click('Cerrar');
    expect(openDialogs()).toHaveLength(0);
  });

  it('si se cancela mientras se guarda una, al contestar no se pide la siguiente', async () => {
    const app = start();
    scan(app, tenFiles);
    await awaitRead(app, 0);
    app.send({ type: 'importFile', index: 0, data: songData });
    await awaitSong(app, 0);

    click('Cancelar');
    app.send({ type: 'importResult', index: 0, result: 'added' });
    await new Promise((resolve) => setTimeout(resolve));

    expect(readIndexes(app)).toEqual([0]);
    expect(commandsOf(app, 'endImport')).toHaveLength(1);
    expect(dialogText()).toContain('Cancelado');
  });

  it.each([
    ['added', /\b1 añadida(?!s)/],
    ['failed', /No se han podido guardar/],
  ] as const)('si se cancela mientras se guarda una, el resumen la cuenta al contestar (%s)', async (result, summary) => {
    const app = start();
    scan(app, tenFiles);
    await awaitRead(app, 0);
    app.send({ type: 'importFile', index: 0, data: songData });
    await awaitSong(app, 0);

    click('Cancelar');
    app.send({ type: 'importResult', index: 0, result });

    await vi.waitFor(() => expect(dialogText()).toMatch(summary));
    expect(dialogText()).toContain('Cancelado');
    expect(readIndexes(app)).toEqual([0]);
  });

  it('mientras busca: termina la importación y lo que encuentre después se ignora', async () => {
    const app = start();
    click('Añadir carpeta');
    app.send({ type: 'importScanning', name: 'Grupo' });

    click('Cancelar');
    app.send({ type: 'importScanned', files: ['a.gp'], unreadable: [] });
    await new Promise((resolve) => setTimeout(resolve));

    expect(commandsOf(app, 'endImport')).toHaveLength(1);
    expect(readIndexes(app)).toEqual([]);
    expect(dialogText()).toContain('Cancelado');
    expect(dialogText()).not.toContain('No hay ninguna partitura');
    click('Cerrar');
    expect(openDialogs()).toHaveLength(0);
  });

  it('Escape no deja la importación siguiendo sin diálogo', async () => {
    const app = start();
    scan(app, tenFiles);
    await awaitRead(app, 0);

    pressEscape();
    pressEscape();
    await new Promise((resolve) => setTimeout(resolve));

    expect(openDialogs().length > 0 || commandsOf(app, 'endImport').length === 1).toBe(true);
  });
});
