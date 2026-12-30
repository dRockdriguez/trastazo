import { describe, expect, it } from 'vitest';
import type { LibrarySong } from '../src/library-bridge';
import { searchSongs } from '../src/library-list';

const song = (changes: Partial<LibrarySong> & Pick<LibrarySong, 'id'>): LibrarySong => ({
  fileName: `${changes.id}.gp`,
  title: '',
  artist: '',
  instruments: ['guitar'],
  folderId: null,
  timesPlayed: 0,
  secondsPlayed: 0,
  lastPlayedAt: null,
  lastTrack: null,
  ...changes,
});

const SONGS = [
  song({ id: 'arbol', title: 'Canción del Árbol', artist: 'Los Ejemplos', folderId: 'rock' }),
  song({ id: 'rio', title: 'El río', artist: 'Peña Índigo' }),
  song({ id: 'ensayo' }),
];

const found = (text: string) => searchSongs(SONGS, text).map(({ id }) => id);

describe('Buscar', () => {
  it.each(['cancion del arbol', 'ÁRBOL', 'Árbol', 'arbol', 'CANCIÓN'])(
    'Con tildes y en otra carpeta: «%s» encuentra «Canción del Árbol»',
    (text) => {
      expect(found(text)).toEqual(['arbol']);
    },
  );

  it.each(['ejemplos', 'LOS EJEMPLOS'])('busca también en el artista: «%s»', (text) => {
    expect(found(text)).toEqual(['arbol']);
  });

  it('no distingue tildes tampoco en las del artista, escritas o no', () => {
    expect(found('indigo')).toEqual(['rio']);
    expect(found('rió')).toEqual(['rio']);
  });

  it('da lo mismo que el texto llegue con la tilde como carácter aparte', () => {
    expect(found('árbol'.normalize('NFD'))).toEqual(['arbol']);
  });

  it('una canción sin título se busca por el nombre de su archivo, que es el que se ve', () => {
    expect(found('ensayo')).toEqual(['ensayo']);
  });

  it('sin texto están todas, y sin coincidencias, ninguna', () => {
    expect(found('')).toEqual(['arbol', 'rio', 'ensayo']);
    expect(found('zzz')).toEqual([]);
  });
});
