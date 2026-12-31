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

  const emptyExplanation = createElementWithText(
    'p',
    'Todavía no hay canciones. Añade la primera con «Añadir canciones», eligiendo archivos de Guitar Pro.',
  );
  // Hasta que la app contesta, no se sabe si está vacía.
  emptyExplanation.hidden = true;

  const songList = document.createElement('ul');
  songList.className = 'songs';
  songList.setAttribute('aria-label', 'Canciones');

  const searchBox = document.createElement('input');
  searchBox.type = 'search';
  const searchLabel = createElementWithText('label', 'Buscar');
  searchLabel.append(searchBox);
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

  function showSongs(): void {
    songList.replaceChildren(
      ...shownSongs().map((song) =>
        createSongRow(song, {
          marked: marked.has(song.id),
          onMark: (on) => void (on ? marked.add(song.id) : marked.delete(song.id)),
          onChoose: () => request(song),
          onRemove: () => removal.ask(song),
        }),
      ),
    );
  }

  const folders = createFolderPanel({
    send: (command) => bridge.send(command),
    onName(valid) {
      notice.replaceChildren();
      if (!valid) report('Ese nombre no vale: no puede estar vacío, repetido ni ser «Todas» o «Sin carpeta».');
    },
    onShow: showSongs,
    onMove(folderId) {
      // Solo las que están a la vista: las demás no se ven marcadas.
      const ids = shownSongs().map(({ id }) => id).filter((id) => marked.has(id));
      if (ids.length === 0) return;
      bridge.send({ type: 'moveSongs', ids, folderId });
      for (const id of ids) marked.delete(id);
      showSongs();
    },
  });

  const removal = createRemovalDialog((id) => bridge.send({ type: 'removeSong', id }));

  const importing = createImportDialog(
    (command) => bridge.send(command),
    () => notice.replaceChildren(),
  );

  const element = document.createElement('section');
  element.className = 'library';
  element.setAttribute('aria-label', 'Biblioteca');
  const toolbar = document.createElement('div');
  toolbar.className = 'toolbar';
  toolbar.append(label, importing.button, searchLabel, orderLabel);
  /** Lo que va al lado de la lista de carpetas. */
  const catalog = document.createElement('div');
  catalog.className = 'catalog';
  catalog.append(folders.mover, emptyExplanation, songList);
  const heading = createElementWithText('p', 'Canciones');
  heading.className = 'screen-name';
  element.append(toolbar, notice, folders.element, catalog, heading, removal.element, importing.element);

  bridge.onEvent((event) => {
    importing.receive(event);
    if (event.type === 'library') {
      emptyExplanation.hidden = event.songs.length > 0;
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
