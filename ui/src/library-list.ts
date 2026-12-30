import type { LibrarySong } from './library-bridge';

/** El nombre con el que se ve la canción: su título o, si no tiene, el nombre del archivo. */
export const songName = ({ title, fileName }: LibrarySong) => title || fileName;

/** Para comparar sin mayúsculas ni tildes, también si la tilde llega como carácter aparte. */
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Las canciones cuyo nombre o artista contiene `text`. */
export function searchSongs(songs: LibrarySong[], text: string): LibrarySong[] {
  const wanted = plain(text);
  return songs.filter((song) => [songName(song), song.artist].some((field) => plain(field).includes(wanted)));
}

export type SongOrder = 'title' | 'artist' | 'timesPlayed' | 'lastPlayed';

const collator = new Intl.Collator('es');

type Comparison = (a: LibrarySong, b: LibrarySong) => number;

const byTitle: Comparison = (a, b) => collator.compare(songName(a), songName(b));

const COMPARISONS: Record<SongOrder, Comparison> = {
  title: byTitle,
  // Las que no tienen artista, al final.
  artist: (a, b) => Number(!a.artist) - Number(!b.artist) || collator.compare(a.artist, b.artist),
  timesPlayed: (a, b) => b.timesPlayed - a.timesPlayed,
  // Las de «Nunca» no tienen fecha y cuentan como las más antiguas.
  lastPlayed: (a, b) => (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0),
};

/** Una copia ordenada. Los empates se ordenan por título. */
export function sortSongs(songs: LibrarySong[], order: SongOrder): LibrarySong[] {
  return [...songs].sort((a, b) => COMPARISONS[order](a, b) || byTitle(a, b));
}
