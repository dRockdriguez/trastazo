import { describe, expect, it } from 'vitest';
import type { LibrarySong } from '../src/library-bridge';
import { searchSongs, sortSongs, type SongOrder } from '../src/library-list';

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

describe('Ordenar', () => {
  const ids = (songs: LibrarySong[]) => songs.map(({ id }) => id);

  const THREE = [
    song({ id: 'beta', title: 'Beta', artist: 'Mar', timesPlayed: 5 }),
    song({ id: 'gamma', title: 'Gamma', artist: 'Ana', timesPlayed: 3, lastPlayedAt: 300 }),
    song({ id: 'alfa', title: 'Alfa', artist: 'Zoe', timesPlayed: 1, lastPlayedAt: 200 }),
  ];

  it.each<[SongOrder, string[]]>([
    ['title', ['alfa', 'beta', 'gamma']],
    ['artist', ['gamma', 'beta', 'alfa']],
    ['timesPlayed', ['beta', 'gamma', 'alfa']],
    ['lastPlayed', ['gamma', 'alfa', 'beta']],
  ])('Cada orden: por «%s», sin cambiar la lista que recibe', (order, expected) => {
    expect(ids(sortSongs(THREE, order))).toEqual(expected);
    expect(ids(THREE)).toEqual(['beta', 'gamma', 'alfa']);
  });

  it('el título se ordena en español: las tildes y las mayúsculas no mandan y la ñ va detrás de la n', () => {
    const titles = ['Zeta', 'oso', 'ñu', 'Árbol', 'nube', 'barco'];
    const songs = titles.map((title) => song({ id: title, title }));

    expect(ids(sortSongs(songs, 'title'))).toEqual(['Árbol', 'barco', 'nube', 'ñu', 'oso', 'Zeta']);
  });

  it('el artista también se ordena en español', () => {
    const songs = ['Zoe', 'ana', 'Ángel'].map((artist) => song({ id: artist, artist }));

    expect(ids(sortSongs(songs, 'artist'))).toEqual(['ana', 'Ángel', 'Zoe']);
  });

  it('una canción sin título se ordena por el nombre de su archivo, que es el que se ve', () => {
    const songs = [song({ id: 'c', title: 'Cima' }), song({ id: 'b' }), song({ id: 'a', title: 'Alba' })];

    expect(ids(sortSongs(songs, 'title'))).toEqual(['a', 'b', 'c']);
  });

  it.each<SongOrder>(['artist', 'timesPlayed', 'lastPlayed'])('los empates de «%s» se ordenan por título', (order) => {
    const tied = { artist: 'Ana', timesPlayed: 2, lastPlayedAt: 100 };
    const songs = ['Gamma', 'Alfa', 'Beta'].map((title) => song({ id: title, title, ...tied }));

    expect(ids(sortSongs(songs, order))).toEqual(['Alfa', 'Beta', 'Gamma']);
  });

  it('las de «Nunca» van al final por última vez, ordenadas entre sí por título', () => {
    const songs = [
      song({ id: 'z', title: 'Zeta' }),
      song({ id: 'vieja', title: 'Vieja', lastPlayedAt: 1 }),
      song({ id: 'a', title: 'Alba' }),
    ];

    expect(ids(sortSongs(songs, 'lastPlayed'))).toEqual(['vieja', 'a', 'z']);
  });
});
