import { createButton, createElementWithText } from './elements';
import type { LibraryInstrument, LibrarySong } from './library-bridge';
import { createConfirmDialog } from './library-dialog';
import { songName } from './library-list';
import { UNKNOWN_ARTIST } from './preparation';
import type { Score } from './score-reader';

const INSTRUMENT_NAMES: Record<LibraryInstrument, string> = { guitar: 'Guitarra', bass: 'Bajo', drums: 'Batería' };

const shortDate = new Intl.DateTimeFormat('es', { dateStyle: 'short' });

export interface SongDetails {
  title: string;
  artist: string;
  instruments: LibraryInstrument[];
}

/** Lo que la biblioteca guarda de una partitura para enseñarla en la lista. */
export function songDetails(score: Score): SongDetails {
  const instruments = score.tracks.map(({ kind }) => kind).filter((kind) => kind !== 'other');
  return { title: score.title.trim(), artist: score.artist.trim(), instruments: [...new Set(instruments)] };
}

/** La confirmación antes de quitar una canción. */
export function createRemovalDialog(onConfirm: (id: string) => void): {
  element: HTMLDialogElement;
  ask(song: LibrarySong): void;
} {
  const dialog = createConfirmDialog(
    'removal-question',
    'Quitar',
    'Se borran su copia y sus datos. El archivo original no se toca.',
  );
  return {
    element: dialog.element,
    ask: (song) => dialog.ask(`¿Quitar "${songName(song)}"?`, () => onConfirm(song.id)),
  };
}

interface SongRowOptions {
  marked: boolean;
  onMark(marked: boolean): void;
  onChoose(): void;
  onRemove(): void;
}

export function createSongRow(song: LibrarySong, { marked, onMark, onChoose, onRemove }: SongRowOptions): HTMLLIElement {
  const { artist, instruments, timesPlayed, secondsPlayed, lastPlayedAt } = song;
  const mark = document.createElement('input');
  mark.type = 'checkbox';
  mark.checked = marked;
  mark.setAttribute('aria-label', `Marcar ${songName(song)}`);
  mark.addEventListener('change', () => onMark(mark.checked));
  const choose = createButton(songName(song));
  choose.addEventListener('click', onChoose);
  const remove = createButton('Quitar');
  remove.setAttribute('aria-label', `Quitar ${songName(song)}`);
  remove.addEventListener('click', onRemove);
  const row = document.createElement('li');
  row.dataset.id = song.id;
  row.append(
    mark,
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
