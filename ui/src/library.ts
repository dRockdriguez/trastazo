import { fromBase64, toBase64 } from './base64';
import { createButton, createElementWithText } from './elements';
import type { Score } from './score-reader';
import type { LibraryBridge, LibraryCommand, LibraryInstrument, LibrarySong } from './library-bridge';
import { searchSongs, songName, type SongOrder, sortSongs } from './library-list';
import { readScore, readScoreFile, unreadableText, UNKNOWN_ARTIST } from './preparation';

const INSTRUMENT_NAMES: Record<LibraryInstrument, string> = { guitar: 'Guitarra', bass: 'Bajo', drums: 'Batería' };

/** En el orden en que se ofrecen. El primero es el que viene elegido. */
const ORDER_NAMES: Record<SongOrder, string> = {
  title: 'Título',
  artist: 'Artista',
  timesPlayed: 'Veces tocada',
  lastPlayed: 'Última vez',
};

const shortDate = new Intl.DateTimeFormat('es', { dateStyle: 'short' });

/** La pantalla con las canciones guardadas en la app de escritorio. `open` recibe la canción elegida y su partitura. */
export function createLibrary(bridge: LibraryBridge, open: (score: Score, song: LibrarySong) => void): HTMLElement {
  const selector = document.createElement('input');
  selector.type = 'file';
  selector.accept = '.gp3,.gp4,.gp5,.gpx,.gp';
  selector.multiple = true;

  const label = createElementWithText('label', 'Añadir canciones');
  label.className = 'add-songs';
  label.append(selector);

  /** Un párrafo por cada archivo que no se ha podido añadir. */
  const notice = document.createElement('div');
  notice.setAttribute('role', 'alert');
  const report = (text: string) => notice.append(createElementWithText('p', text));

  selector.addEventListener('change', async () => {
    const files = [...(selector.files ?? [])];
    if (files.length === 0) return;
    // Con el selector lleno, el navegador no avisa si se eligen otra vez los mismos archivos.
    selector.value = '';
    notice.replaceChildren();

    for (const file of files) {
      const command = await addCommand(file);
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

  function showSongs(): void {
    songList.replaceChildren(
      ...sortSongs(searchSongs(songs, searchBox.value), orderSelector.value as SongOrder).map((song) =>
        createSongRow(song, () => request(song), () => removal.ask(song)),
      ),
    );
  }

  const removal = createRemovalDialog((id) => bridge.send({ type: 'removeSong', id }));

  const element = document.createElement('section');
  element.className = 'library';
  element.setAttribute('aria-label', 'Biblioteca');
  element.append(label, searchLabel, orderLabel, notice, emptyExplanation, songList, removal.element);

  bridge.onEvent((event) => {
    if (event.type === 'library') {
      emptyExplanation.hidden = event.songs.length > 0;
      songs = event.songs;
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
  const instruments = score.tracks.map(({ kind }) => kind).filter((kind) => kind !== 'other');
  return {
    type: 'addSong',
    fileName: file.name,
    data: toBase64(bytes),
    title: score.title.trim(),
    artist: score.artist.trim(),
    instruments: [...new Set(instruments)],
  };
}

/** La confirmación antes de quitar una canción. Escape la cierra, como «Cancelar». */
function createRemovalDialog(onConfirm: (id: string) => void): {
  element: HTMLDialogElement;
  ask(song: LibrarySong): void;
} {
  let songId = '';
  const question = document.createElement('h2');
  question.id = 'removal-question';
  const element = document.createElement('dialog');
  element.setAttribute('aria-labelledby', question.id);

  const cancelButton = createButton('Cancelar');
  cancelButton.addEventListener('click', () => element.close());
  const removeButton = createButton('Quitar');
  removeButton.addEventListener('click', () => {
    element.close();
    onConfirm(songId);
  });
  element.append(
    question,
    createElementWithText('p', 'Se borran su copia y sus datos. El archivo original no se toca.'),
    cancelButton,
    removeButton,
  );

  return {
    element,
    ask(song) {
      songId = song.id;
      question.textContent = `¿Quitar "${songName(song)}"?`;
      element.showModal();
    },
  };
}

function createSongRow(song: LibrarySong, onChoose: () => void, onRemove: () => void): HTMLLIElement {
  const { artist, instruments, timesPlayed, secondsPlayed, lastPlayedAt } = song;
  const choose = createButton(songName(song));
  choose.addEventListener('click', onChoose);
  const remove = createButton('Quitar');
  remove.setAttribute('aria-label', `Quitar ${songName(song)}`);
  remove.addEventListener('click', onRemove);
  const row = document.createElement('li');
  row.append(
    choose,
    createElementWithText('span', artist || UNKNOWN_ARTIST),
    createElementWithText('span', instruments.map((instrument) => INSTRUMENT_NAMES[instrument]).join(', ')),
    createElementWithText('span', timesPlayed === 1 ? '1 vez' : `${timesPlayed} veces`),
    createElementWithText('span', durationText(secondsPlayed)),
    createElementWithText('span', lastPlayedAt === null ? 'Nunca' : shortDate.format(lastPlayedAt)),
    remove,
  );
  return row;
}

/** Como «45 s», «3 min» o «1 h 5 min», sin redondear hacia arriba. */
function durationText(seconds: number): string {
  if (seconds < 60) return `${Math.floor(seconds)} s`;
  const minutes = Math.floor(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}
