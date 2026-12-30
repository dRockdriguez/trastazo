import { createElementWithText } from './elements';
import type { LibraryBridge, LibraryInstrument, LibrarySong } from './library-bridge';
import { UNKNOWN_ARTIST } from './preparation';

const INSTRUMENT_NAMES: Record<LibraryInstrument, string> = { guitar: 'Guitarra', bass: 'Bajo', drums: 'Batería' };

const shortDate = new Intl.DateTimeFormat('es', { dateStyle: 'short' });

/** La pantalla con las canciones guardadas en la app de escritorio. */
export function createLibrary(bridge: LibraryBridge): HTMLElement {
  const selector = document.createElement('input');
  selector.type = 'file';
  selector.accept = '.gp3,.gp4,.gp5,.gpx,.gp';

  const label = createElementWithText('label', 'Añadir canciones');
  label.className = 'add-songs';
  label.append(selector);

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
  element.append(label, emptyExplanation, songList);

  bridge.onEvent((event) => {
    if (event.type !== 'library') return;
    emptyExplanation.hidden = event.songs.length > 0;
    songList.replaceChildren(...event.songs.map(createSongRow));
  });
  bridge.send({ type: 'requestLibrary' });

  return element;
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
