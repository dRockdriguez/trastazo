import { fromBase64, toBase64 } from './base64';
import { createElementWithText } from './elements';
import type { Score } from './score-reader';
import type { LibraryBridge, LibraryCommand, LibrarySong } from './library-bridge';
import { createFolderPanel } from './library-folders';
import { createImportDialog } from './library-import';
import { searchSongs, songName, type SongOrder, sortSongs } from './library-list';
import { createRemovalDialog, createSongRow, songDetails } from './library-song';
import { readScore, readScoreFile, unreadableText } from './preparation';

/** En el orden en que se ofrecen. El primero es el que viene elegido. */
const ORDER_NAMES: Record<SongOrder, string> = {
  title: 'Título',
  artist: 'Artista',
  timesPlayed: 'Veces tocada',
  lastPlayed: 'Última vez',
};

/** La pantalla con las canciones guardadas en la app de escritorio. `open` recibe la canción elegida y su partitura. */
export function createLibrary(bridge: LibraryBridge, open: (score: Score, song: LibrarySong) => void): HTMLElement {
  const selector = document.createElement('input');
  selector.type = 'file';
  selector.accept = '.gp3,.gp4,.gp5,.gpx,.gp';
  selector.multiple = true;

  const label = createElementWithText('label', 'Añadir canciones');
  label.className = 'add-songs';
  label.append(selector);

  /** Un párrafo por cada aviso. */
  const notice = document.createElement('div');
  notice.setAttribute('role', 'alert');

  function report(text: string): void {
    if ([...notice.children].some((paragraph) => paragraph.textContent === text)) return;
    notice.append(createElementWithText('p', text));
  }

  selector.addEventListener('change', async () => {
    const files = [...(selector.files ?? [])];
    if (files.length === 0) return;
    // Con el selector lleno, el navegador no avisa si se eligen otra vez los mismos archivos.
    selector.value = '';
    notice.replaceChildren();

    for (const file of files) {
      // Falle lo que falle con un archivo, se nombra y se sigue con los demás.
      const command = await addCommand(file).catch((error: unknown) => {
        console.error(error);
        return null;
      });
      if (command) bridge.send(command);
      else report(unreadableText(file.name));
    }
  });

  /** La última canción pedida, mientras no llegue su contenido. */
  let requested: LibrarySong | null = null;

  function request(song: LibrarySong): void {
    requested = song;
    notice.replaceChildren();
    bridge.send({ type: 'openSong', id: song.id });
  }

  /** Sin contenido, la copia falta. Lo que llegue de una canción pedida antes se ignora. */
  function receive(id: string, data: string | null): void {
    if (requested?.id !== id) return;
    const song = requested;
    requested = null;
    const score = data === null ? null : readScore(fromBase64(data));
    if (score) open(score, song);
    else report(`No se puede abrir "${songName(song)}". Su copia falta o está dañada.`);
  }

  const songList = document.createElement('ul');
  songList.className = 'songs';
  songList.setAttribute('aria-label', 'Canciones');

  const searchBox = document.createElement('input');
  searchBox.type = 'search';
  searchBox.placeholder = 'Buscar por título o artista';
  searchBox.setAttribute('aria-label', 'Buscar');
  searchBox.addEventListener('input', showSongs);

  const orderSelector = document.createElement('select');
  orderSelector.append(...Object.entries(ORDER_NAMES).map(([order, name]) => new Option(name, order)));
  const orderLabel = createElementWithText('label', 'Ordenar por');
  orderLabel.append(orderSelector);
  orderSelector.addEventListener('change', showSongs);

  /** Todas las de la biblioteca, se vean o no. */
  let songs: LibrarySong[] = [];

  /** Los `id` de las canciones marcadas para moverlas. */
  const marked = new Set<string>();

  /** Con texto en la búsqueda se mira en todas las carpetas. */
  function shownSongs(): LibrarySong[] {
    const text = searchBox.value;
    const inView = text ? songs : songs.filter((song) => folders.contains(song));
    return sortSongs(searchSongs(inView, text), orderSelector.value as SongOrder);
  }

  /** Las marcadas que están a la vista: las demás no se cuentan ni se mueven. */
  const markedShown = () => shownSongs().map(({ id }) => id).filter((id) => marked.has(id));

  function showMarked(): void {
    folders.showMarked(markedShown().length);
  }

  const songRows = () => [...songList.querySelectorAll('li')];
  const rowControls = (row: HTMLElement) => [...row.querySelectorAll<HTMLElement>('input, button')];

  /** Desmarca las canciones y, como la barra desaparece, lleva el foco a la primera. */
  function unmark(ids: string[]): void {
    for (const id of ids) marked.delete(id);
    showSongs();
    songRows().find((row) => row.dataset.id === ids[0])?.querySelector('input')?.focus();
  }

  /**
   * Si el foco está en una canción, al rehacer la lista sigue en el mismo control de esa canción o, si ya no está, de
   * la que ocupa su sitio. Sin ninguna, pasa a «Añadir canciones».
   */
  function showSongs(): void {
    const rows = songRows();
    const at = rows.findIndex((row) => row.contains(document.activeElement));
    const focused = rows[at] && {
      id: rows[at].dataset.id,
      control: rowControls(rows[at]).indexOf(document.activeElement as HTMLElement),
    };
    songList.replaceChildren(
      ...shownSongs().map((song) =>
        createSongRow(song, {
          marked: marked.has(song.id),
          onMark(on) {
            if (on) marked.add(song.id);
            else marked.delete(song.id);
            showMarked();
          },
          onChoose: () => request(song),
          onRemove: () => removal.ask(song),
        }),
      ),
    );
    showMarked();
    if (!focused) return;
    const newRows = songRows();
    const row = newRows.find(({ dataset }) => dataset.id === focused.id) ?? newRows[Math.min(at, newRows.length - 1)];
    (row ? rowControls(row)[focused.control]! : selector).focus();
  }

  const folders = createFolderPanel({
    send: (command) => bridge.send(command),
    onName(valid) {
      notice.replaceChildren();
      if (!valid) report('Ese nombre no vale: no puede estar vacío, repetido ni ser «Todas» o «Sin carpeta».');
    },
    onShow: showSongs,
    onMove(folderId) {
      const ids = markedShown();
      if (ids.length === 0) return;
      bridge.send({ type: 'moveSongs', ids, folderId });
      unmark(ids);
    },
    onCancel: () => unmark(markedShown()),
  });

  const toolbar = document.createElement('div');
  toolbar.className = 'toolbar';
  toolbar.append(searchBox, orderLabel);

  /** Lo que se ve en lugar de la lista cuando no hay ninguna canción. */
  const emptyActions = document.createElement('div');
  const empty = document.createElement('div');
  empty.className = 'empty-library';
  empty.append(
    createElementWithText('h2', 'Todavía no hay canciones'),
    createElementWithText('p', 'Añade archivos de Guitar Pro sueltos o una carpeta entera.'),
    emptyActions,
  );
  // Hasta que la app contesta, no se sabe si está vacía.
  empty.hidden = true;

  /** Los dos controles de añadir son los mismos en la cabecera y en el centro: se mueven. */
  function showEmpty(isEmpty: boolean): void {
    const focused = document.activeElement;
    empty.hidden = !isEmpty;
    searchBox.hidden = isEmpty;
    orderLabel.hidden = isEmpty;
    (isEmpty ? emptyActions : toolbar).append(label, importing.button);
    // Al cambiarlos de sitio pierden el foco.
    if (focused === selector || focused === importing.button) (focused as HTMLElement).focus();
  }

  const removal = createRemovalDialog((id) => bridge.send({ type: 'removeSong', id }));

  const importing = createImportDialog(
    (command) => bridge.send(command),
    () => notice.replaceChildren(),
  );

  const element = document.createElement('section');
  element.className = 'library';
  element.setAttribute('aria-label', 'Biblioteca');
  /** Lo que va al lado de la lista de carpetas. */
  const catalog = document.createElement('div');
  catalog.className = 'catalog';
  catalog.append(empty, songList);
  toolbar.append(label, importing.button);
  const heading = createElementWithText('p', 'Canciones');
  heading.className = 'screen-name';
  const header = document.createElement('header');
  header.append(heading, toolbar);
  element.append(header, notice, folders.element, catalog, folders.mover, removal.element, importing.element);

  bridge.onEvent((event) => {
    importing.receive(event);
    if (event.type === 'library') {
      showEmpty(event.songs.length === 0);
      songs = event.songs;
      folders.update(event.folders);
      showSongs();
    } else if (event.type === 'addResult') {
      if (event.result === 'duplicate') report(`"${event.fileName}" ya está en la biblioteca.`);
      else if (event.result === 'failed') report(`No se ha podido guardar "${event.fileName}".`);
    } else if (event.type === 'songContent') {
      receive(event.id, event.data);
    } else if (event.type === 'songUnavailable') {
      receive(event.id, null);
    } else if (event.type === 'writeFailed') {
      report('No se ha podido guardar el cambio en la biblioteca.');
    }
  });
  bridge.send({ type: 'requestLibrary' });

  return element;
}

/** La orden para guardar el archivo, o `null` si no se puede leer. */
async function addCommand(file: File): Promise<LibraryCommand | null> {
  const read = await readScoreFile(file);
  if (!read) return null;
  const { score, bytes } = read;
  return { type: 'addSong', fileName: file.name, data: toBase64(bytes), ...songDetails(score) };
}
