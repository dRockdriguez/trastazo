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
