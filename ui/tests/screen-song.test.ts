import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { CountIn, SoundState, Transport } from '../src/sound-bridge';
import {
  chooseSpeed,
  click,
  correctClock,
  createFakeDesktopApp,
  damagedFile,
  disableCountIn,
  drag,
  elapse,
  goToPreparation,
  open,
  openFile,
  openQuintet,
  openRepeats,
  root,
  seconds,
  select,
  setLead,
  songClock,
  startApp,
  type FakeDesktopApp,
  type SongCommand,
} from './screen-helpers';

// El módulo real carga Three.js. La pantalla usa la autopista del entorno.
vi.mock('../src/highway', () => ({
  No3DError: class No3DError extends Error {},
  createHighway: () => {
    throw new Error('La pantalla tiene que usar la autopista del entorno');
  },
}));

const STATE = JSON.parse(
  readFileSync(join(import.meta.dirname, '../../desktop/protocol/sound-state.json'), 'utf8'),
) as SoundState;

const REPEATS_DURATION = 24;
const LEAD = 0.25;

const near = (value: number) => expect.closeTo(value, 4);
const NO_COUNT_IN = expect.objectContaining({ beats: 0 }) as CountIn;
const COUNT_IN: CountIn = { beats: 4, secondsPerBeat: near(0.5), total: 4 };

function startInDesktopApp(): FakeDesktopApp {
  const app = createFakeDesktopApp(STATE);
  startApp(undefined, app.bridge);
  app.sendState();
  return app;
}

const typesOf = (commands: SongCommand[]) => commands.map(({ type }) => type);

const songsIn = (commands: SongCommand[]) => commands.filter((command) => command.type === 'loadSong');

describe('Al abrir una partitura, el motor recibe la canción', () => {
  it('Cinco pistas: van todas, con su instrumento y sus notas, también las que no se tocan', async () => {
    const app = startInDesktopApp();

    await openQuintet();

    const [song] = songsIn(app.songCommands());
    expect(song).toBeDefined();
    expect(song!.tracks.map(({ percussion }) => percussion)).toEqual([false, false, true, false, false]);
    expect(song!.tracks.map(({ notes }) => notes.length)).toEqual([32, 32, 32, 32, 32]);
    // Inicio, duración, tono, intensidad y programa. La primera nota del compás 3 ya va a 90.
    expect(song!.tracks.map(({ notes }) => notes[0])).toEqual(
      [
        [64, 29],
        [43, 33],
        [35, 0],
        [60, 52],
        [60, 4],
      ].map(([key, program]) => [near(0), near(0.5), key, 95, program]),
    );
    expect(song!.tracks[1]!.notes[8]).toEqual([near(4), near(2 / 3), 43, 95, 33]);
  });

  it('De limpia a distorsión: cada nota va con el sonido que le toca', async () => {
    const app = startInDesktopApp();

    await open('sound-changes.gp', 'Cambios de sonido');

    const [song] = songsIn(app.songCommands());
    expect(song).toBeDefined();
    // Las notas de los segundos 3,500 y 4,000: la última del compás 2 y la primera del 3.
    expect(song!.tracks[0]!.notes.slice(7, 9)).toEqual([
      [near(3.5), near(0.5), 55, 95, 27],
      [near(4), near(0.5), 55, 95, 30],
    ]);
  });

  it('lleva la duración, con las repeticiones, y los clics del metrónomo', async () => {
    const app = startInDesktopApp();

    await openRepeats();

    const [song] = songsIn(app.songCommands());
    expect(song).toBeDefined();
    expect(song!.duration).toBeCloseTo(REPEATS_DURATION, 4);
    expect(song!.clicks).toHaveLength(48);
    expect(song!.clicks.slice(0, 5)).toEqual([
      [near(0), true],
      [near(0.5), false],
      [near(1), false],
      [near(1.5), false],
      [near(2), true],
    ]);
  });

  it('cada pista lleva el volumen que tiene en el archivo', async () => {
    const app = startInDesktopApp();

    await open('sounds.gp', 'Cómo suena cada nota');

    const [song] = songsIn(app.songCommands());
    expect(song).toBeDefined();
    // Las tres últimas pistas tienen volumen 0, 8 y 16.
    expect(song!.tracks.slice(-3).map(({ gain }) => gain)).toEqual([0, 0.5, 1]);
  });

  it('se manda una sola vez y antes que cualquier orden, aunque se cambie de pista', async () => {
    const app = startInDesktopApp();

    await openQuintet();
    select('Guitarra solista');
    click('Reproducir');
    select('Bajo');
    click('Reproducir');

    const types = typesOf(app.songCommands());
    expect(types[0]).toBe('loadSong');
    expect(types.slice(1)).toContain('setTransport');
    expect(types.slice(1)).not.toContain('loadSong');
  });

  it('Otra partitura: su canción va antes que sus órdenes, que conservan la velocidad', async () => {
    const app = startInDesktopApp();
    await openQuintet();
    select('Guitarra solista');
    disableCountIn();
    chooseSpeed(50);
    goToPreparation();
    const sentBefore = app.songCommands().length;

    await openRepeats();
    select('Guitarra');
    click('Reproducir');

    const sent = app.songCommands().slice(sentBefore);
    expect(typesOf(sent)[0]).toBe('loadSong');
    expect(songsIn(sent)).toHaveLength(1);
    expect(sent.at(-1)).toMatchObject({ type: 'setTransport', playing: true, seconds: 0, speed: 0.5, countIn: NO_COUNT_IN });
  });

  it('Archivo ilegible: no se manda nada y sigue la canción anterior', async () => {
    const app = startInDesktopApp();
    await openQuintet();
    const sentBefore = app.songCommands();
    expect(songsIn(sentBefore)).toHaveLength(1);

    openFile(damagedFile());
    await vi.waitFor(() => expect(root.querySelector('[role="alert"]')?.textContent).toContain('cortado.gp'));

    expect(app.songCommands()).toEqual(sentBefore);
  });
});

describe('Cada orden del juego manda su estado al motor', () => {
  const PLAYING: Transport = {
    startsAt: 0,
    playing: true,
    seconds: 3,
    countIn: NO_COUNT_IN,
    loop: null,
    speed: 1,
  };

  /** Deja `repeats.gp` en el juego, en pausa en el segundo 0 y sin cuenta atrás. */
  async function openInGame(): Promise<FakeDesktopApp> {
    const app = startInDesktopApp();
    // La hora de la canción no es la de la página.
    correctClock(5);
    await openRepeats();
    select('Guitarra');
    disableCountIn();
    return app;
  }

  /** Lo que manda `order`. */
  function sentBy(app: FakeDesktopApp, order: () => void): SongCommand[] {
    const sentBefore = app.songCommands().length;
    order();
    return app.songCommands().slice(sentBefore);
  }

  const transport = (changes: Partial<Transport>) => {
    const expected = { ...PLAYING, startsAt: songClock(), ...changes };
    return { type: 'setTransport', ...expected, startsAt: near(expected.startsAt), seconds: near(expected.seconds) };
  };

  it('reproducir', async () => {
    const app = await openInGame();

    expect(sentBy(app, () => click('Reproducir'))).toEqual([transport({ seconds: 0 })]);
  });

  it('reproducir con cuenta atrás: lleva la cuenta entera', async () => {
    const app = await openInGame();
    click('Cuenta atrás');

    expect(sentBy(app, () => click('Reproducir'))).toEqual([transport({ seconds: 0, countIn: COUNT_IN })]);
  });

  it.each<{ name: string; order: () => void; changes: Partial<Transport> }>([
    { name: 'pausar', order: () => click('Pausar'), changes: { playing: false } },
    { name: 'volver al principio', order: () => click('Volver al principio'), changes: { seconds: 0 } },
    { name: 'saltar a otro compás', order: () => drag(6.5, 6.5, REPEATS_DURATION), changes: { seconds: 6 } },
    {
      name: 'marcar un trozo',
      order: () => drag(8.5, 11.5, REPEATS_DURATION),
      changes: { seconds: 8, loop: { from: near(8), to: near(12), countIn: NO_COUNT_IN } },
    },
    { name: 'cambiar la velocidad', order: () => chooseSpeed(70), changes: { speed: 0.7 } },
    { name: 'activar la cuenta atrás', order: () => click('Cuenta atrás'), changes: {} },
    { name: 'volver a la preparación', order: goToPreparation, changes: { playing: false } },
  ])('$name, en marcha en el segundo 3', async ({ order, changes }) => {
    const app = await openInGame();
    click('Reproducir');
    elapse(3);

    expect(sentBy(app, order)).toEqual([transport(changes)]);
  });

  it('quitar el trozo', async () => {
    const app = await openInGame();
    drag(2.5, 5.5, REPEATS_DURATION);

    expect(sentBy(app, () => click('Quitar repetición'))).toEqual([transport({ playing: false, seconds: 2 })]);
  });

  it('la orden toma efecto pasado el adelanto que pide la app, en el motor y en la autopista', async () => {
    const app = await openInGame();
    setLead(LEAD);

    expect(sentBy(app, () => click('Reproducir'))).toEqual([transport({ seconds: 0, startsAt: songClock() + LEAD })]);
    elapse(LEAD);
    expect(seconds()).toBeCloseTo(0, 3);
    elapse(1);
    expect(seconds()).toBeCloseTo(1, 3);
  });
});

describe('Navegador sin apartado Sonido', () => {
  it('sin la app de escritorio, la canción se abre y se reproduce sin mandar nada', async () => {
    startApp();
    await openRepeats();
    select('Guitarra');
    disableCountIn();

    click('Reproducir');
    elapse(3);

    expect(seconds()).toBeCloseTo(3, 3);
  });
});
