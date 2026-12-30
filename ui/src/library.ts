import { toBase64 } from './base64';
import { createElementWithText } from './elements';
import type { LibraryBridge, LibraryCommand, LibraryInstrument, LibrarySong } from './library-bridge';
import { readScoreFile, unreadableText, UNKNOWN_ARTIST } from './preparation';

const INSTRUMENT_NAMES: Record<LibraryInstrument, string> = { guitar: 'Guitarra', bass: 'Bajo', drums: 'Batería' };

const shortDate = new Intl.DateTimeFormat('es', { dateStyle: 'short' });

/** La pantalla con las canciones guardadas en la app de escritorio. */
export function createLibrary(bridge: LibraryBridge): HTMLElement {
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

  const emptyExplanation = createElementWithText(
    'p',
    'Todavía no hay canciones. Añade la primera con «Añadir canciones», eligiendo archivos de Guitar Pro.',
  );
  // Hasta que la app contesta, no se sabe si está vacía.
  emptyExplanation.hidden = true;

  const songList = document.createElement('ul');
  songList.setAttribute('aria-label', 'Canciones');

  const element = document.createElement('section');
  element.className = 'library';
  element.setAttribute('aria-label', 'Biblioteca');
  element.append(label, notice, emptyExplanation, songList);

  bridge.onEvent((event) => {
    if (event.type === 'library') {
      emptyExplanation.hidden = event.songs.length > 0;
      songList.replaceChildren(...event.songs.map(createSongRow));
    } else if (event.type === 'addResult') {
      if (event.result === 'duplicate') report(`"${event.fileName}" ya está en la biblioteca.`);
      else if (event.result === 'failed') report(`No se ha podido guardar "${event.fileName}".`);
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

function createSongRow(song: LibrarySong): HTMLLIElement {
  const { title, fileName, artist, instruments, timesPlayed, secondsPlayed, lastPlayedAt } = song;
  const row = document.createElement('li');
  row.append(
    createElementWithText('strong', title || fileName),
    createElementWithText('span', artist || UNKNOWN_ARTIST),
    createElementWithText('span', instruments.map((instrument) => INSTRUMENT_NAMES[instrument]).join(', ')),
    createElementWithText('span', timesPlayed === 1 ? '1 vez' : `${timesPlayed} veces`),
    createElementWithText('span', durationText(secondsPlayed)),
    createElementWithText('span', lastPlayedAt === null ? 'Nunca' : shortDate.format(lastPlayedAt)),
  );
  return row;
}

/** Como «45 s», «3 min» o «1 h 5 min», sin redondear hacia arriba. */
function durationText(seconds: number): string {
  if (seconds < 60) return `${Math.floor(seconds)} s`;
  const minutes = Math.floor(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}
