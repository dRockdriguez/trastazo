import { describe, expect, it, vi } from 'vitest';
import type { LibraryCommand, LibrarySong } from '../src/library-bridge';
import { createFakeLibraryApp, type FakeLibraryApp } from './fake-library';
import { readTestScore } from './helpers';
import {
  button,
  click,
  createFakeHighway,
  disableCountIn,
  elapse,
  elapseMinimized,
  isVisible,
  preparation,
  root,
  select,
  setLead,
  startApp,
  textOf,
} from './screen-helpers';

vi.mock('../src/highway', async () => ({ createHighway: (await import('./screen-helpers')).createFakeHighway }));

/** `repeats.gp` dura 24 segundos. */
const SONG: LibrarySong = {
  id: 'repeticiones',
  fileName: 'repeats.gp',
  title: 'Con repeticiones',
  artist: 'Trastazo',
  instruments: ['guitar'],
  folderId: null,
  timesPlayed: 0,
  secondsPlayed: 0,
  lastPlayedAt: null,
  lastTrack: null,
};
const OTHER: LibrarySong = { ...SONG, id: 'quinteto', fileName: 'quintet.gp', title: 'Ejercicio de prueba' };

function startWithSongs(): FakeLibraryApp {
  const app = createFakeLibraryApp();
  startApp(createFakeHighway, null, null, app.environment);
  app.send({ type: 'library', folders: [], songs: [SONG, OTHER] });
  return app;
}

/** Elige la canción en la biblioteca y pasa al juego, sin cuenta atrás y en pausa. */
async function openInGame(app: FakeLibraryApp, song = SONG, track = 'Guitarra'): Promise<void> {
  click(song.title);
  const data = Buffer.from(readTestScore(song.fileName)).toString('base64');
  app.send({ type: 'songContent', id: song.id, data });
  await vi.waitFor(() => expect(preparation().querySelector('h1')?.textContent).toBe(song.title));
  select(track);
  if (button('Cuenta atrás').getAttribute('aria-pressed') === 'true') disableCountIn();
}

function backToLibrary(): void {
  click('Volver a la preparación');
  click('Volver a la biblioteca');
}

type Record = Extract<LibraryCommand, { type: 'recordPractice' }>;

const records = (app: FakeLibraryApp): Record[] =>
  app.commands().filter((command): command is Record => command.type === 'recordPractice');

/** Lo que la app de escritorio habría sumado a una canción. */
function total(app: FakeLibraryApp, song = SONG) {
  const own = records(app).filter(({ id }) => id === song.id);
  return {
    seconds: own.reduce((sum, { seconds }) => sum + seconds, 0),
    completed: own.reduce((sum, { completed }) => sum + completed, 0),
  };
}

const about = (seconds: number, completed = 0) => ({ seconds: expect.closeTo(seconds, 3), completed });

/** Pasan los segundos de uno en uno, con el temporizador sonando en cada uno. */
function playSeconds(app: FakeLibraryApp, count: number): void {
  for (let second = 0; second < count; second++) {
    elapse(1);
    app.tick();
  }
}

describe('Contar lo practicado en el juego', () => {
  it('cada segundo manda lo tocado desde el envío anterior, sin pedir que se escriba ya', async () => {
    const app = startWithSongs();
    await openInGame(app);
    click('Reproducir');

    playSeconds(app, 3);

    const second = { type: 'recordPractice', id: SONG.id, seconds: expect.closeTo(1, 3), completed: 0, flush: false };
    expect(records(app)).toEqual([second, second, second]);
  });

  it('con la ventana minimizada se sigue contando', async () => {
    const app = startWithSongs();
    await openInGame(app);
    click('Reproducir');

    elapseMinimized(7);
    app.tick();

    expect(total(app)).toEqual(about(7));
  });

  it('sin haber tocado nada no suma nada', async () => {
    const app = startWithSongs();
    await openInGame(app);

    playSeconds(app, 3);
    backToLibrary();

    expect(total(app)).toEqual(about(0));
  });

  it('al pausar manda al momento lo que falta y pide escribirlo, y en pausa no suma más', async () => {
    const app = startWithSongs();
    await openInGame(app);
    click('Reproducir');
    playSeconds(app, 2);
    elapse(0.5);

    click('Pausar');

    expect(records(app).at(-1)).toMatchObject({ id: SONG.id, seconds: expect.closeTo(0.5, 3), flush: true });
    playSeconds(app, 30);
    expect(total(app)).toEqual(about(2.5));
  });

  it('al pausar pide escribir aunque el último segundo ya se hubiera mandado', async () => {
    const app = startWithSongs();
    await openInGame(app);
    click('Reproducir');
    playSeconds(app, 2);

    click('Pausar');

    expect(records(app).at(-1)).toMatchObject({ id: SONG.id, flush: true });
    expect(total(app)).toEqual(about(2));
  });

  it('con una orden que tarda en tomar efecto, tampoco se pierde lo que suena mientras', async () => {
    const app = startWithSongs();
    await openInGame(app);
    setLead(0.2);
    click('Reproducir');
    elapse(2.2);
    click('Pausar');

    playSeconds(app, 2);

    expect(total(app)).toEqual(about(2.2));
  });

  it('Canción entera: al terminar manda una vez tocada y pide escribirlo, sin volver a sumarla', async () => {
    const app = startWithSongs();
    await openInGame(app);
    click('Reproducir');

    playSeconds(app, 30);

    expect(total(app)).toEqual(about(24, 1));
    const flushed = records(app).filter(({ flush }) => flush);
    expect(flushed).toHaveLength(1);
    expect(records(app).slice(records(app).indexOf(flushed[0]!) + 1)).toEqual([]);
  });

  it('terminar con la ventana minimizada también se manda y se pide escribir', async () => {
    const app = startWithSongs();
    await openInGame(app);
    click('Reproducir');

    elapseMinimized(30);
    app.tick();

    expect(total(app)).toEqual(about(24, 1));
    expect(records(app).at(-1)).toMatchObject({ flush: true });
  });

  it('al volver a la preparación en marcha manda lo que falta y pide escribirlo; al seguir no lo repite', async () => {
    const app = startWithSongs();
    await openInGame(app);
    click('Reproducir');
    elapse(2.5);

    click('Volver a la preparación');

    expect(records(app).at(-1)).toMatchObject({ id: SONG.id, seconds: expect.closeTo(2.5, 3), flush: true });
    playSeconds(app, 5);
    expect(total(app)).toEqual(about(2.5));

    click('Tocar');
    click('Reproducir');
    playSeconds(app, 1);
    expect(total(app)).toEqual(about(3.5));
  });

  it('al volver a la biblioteca la pide otra vez, después de mandar lo tocado, y muestra los datos nuevos', async () => {
    const app = startWithSongs();
    await openInGame(app);
    click('Reproducir');
    playSeconds(app, 30);
    const before = app.commands().length;

    backToLibrary();

    const commands = app.commands();
    const requested = commands.map(({ type }) => type).lastIndexOf('requestLibrary');
    expect(requested).toBeGreaterThanOrEqual(before);
    expect(requested).toBeGreaterThan(commands.map(({ type }) => type).lastIndexOf('recordPractice'));

    app.send({ type: 'library', folders: [], songs: [{ ...SONG, timesPlayed: 1, secondsPlayed: 24 }, OTHER] });
    const row = [...root.querySelectorAll('[aria-label="Canciones"] li')]
      .filter(isVisible)
      .map(textOf)
      .find((text) => text.includes(SONG.title));
    expect(row).toContain('1 vez');
    expect(row).toContain('24 s');
  });

  it('cada canción que se abre cuenta lo suyo, sin arrastrar lo de la anterior', async () => {
    const app = startWithSongs();
    await openInGame(app);
    click('Reproducir');
    playSeconds(app, 10);
    backToLibrary();

    await openInGame(app, OTHER, 'Guitarra solista');
    playSeconds(app, 3);
    expect(total(app, OTHER)).toEqual(about(0));
    click('Reproducir');
    playSeconds(app, 2);

    expect(total(app, OTHER)).toEqual(about(2));
    expect(total(app)).toEqual(about(10));
  });

  it('abrir otra vez la misma canción empieza a contar de cero, sin repetir lo ya mandado', async () => {
    const app = startWithSongs();
    await openInGame(app);
    click('Reproducir');
    playSeconds(app, 10);
    backToLibrary();

    await openInGame(app);
    playSeconds(app, 3);
    click('Reproducir');
    playSeconds(app, 2);

    expect(total(app)).toEqual(about(12));
  });
});
