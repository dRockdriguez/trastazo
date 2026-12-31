import type { LibraryFolder, LibrarySong } from './library-bridge';

/** El nombre con el que se ve la canción: su título o, si no tiene, el nombre del archivo. */
export const songName = ({ title, fileName }: LibrarySong) => title || fileName;

/** Para comparar sin mayúsculas ni tildes, también si la tilde llega como carácter aparte. */
export const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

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

/** Los dos apartados de la lista que no son carpetas. */
export const ALL_SONGS_NAME = 'Todas';
export const UNFILED_NAME = 'Sin carpeta';

/** `name` llega sin espacios sobrantes. No puede estar vacío ni repetir, sin mayúsculas ni tildes, otro de la lista. */
export function isValidFolderName(name: string, otherFolders: LibraryFolder[]): boolean {
  const taken = [ALL_SONGS_NAME, UNFILED_NAME, ...otherFolders.map((folder) => folder.name)];
  return name !== '' && !taken.some((other) => plain(other) === plain(name));
}

/** Las carpetas que cuelgan directamente de `parentId`, o las del primer nivel con `null`, en orden alfabético. */
export const childFolders = (folders: LibraryFolder[], parentId: string | null) =>
  folders.filter((folder) => folder.parentId === parentId).sort((a, b) => collator.compare(a.name, b.name));

/** La carpeta `id` precedida de todas las que la contienen, desde el primer nivel. Vacía si no existe. */
export function folderPath(folders: LibraryFolder[], id: string | null): LibraryFolder[] {
  const folder = folders.find((candidate) => candidate.id === id);
  return folder ? [...folderPath(folders, folder.parentId), folder] : [];
}

/** Todas, cada una seguida de sus subcarpetas. */
export const treeOrder = (folders: LibraryFolder[], parentId: string | null = null): LibraryFolder[] =>
  childFolders(folders, parentId).flatMap((folder) => [folder, ...treeOrder(folders, folder.id)]);
