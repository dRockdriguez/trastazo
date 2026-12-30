import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  openFile,
  openQuintet,
  openRepeats,
  highways,
  visibleHighways,
  button,
  findButton,
  near,
  visibleBar,
  disableCountIn,
  select,
  state,
  frame,
  startApp,
  minimap,
  playOption,
  elapse,
  click,
  root,
  isVisible,
  view,
  drumsView,
  damagedFile,
  foldingPanel,
  goToPreparation,
  play,
  trackSwitches,
} from './screen-helpers';

// El módulo real carga Three.js. Aquí solo hace falta la clase del error, la misma para la pantalla y el test.
const { No3DError } = vi.hoisted(() => ({ No3DError: class No3DError extends Error {} }));
vi.mock('../src/highway', () => ({
  No3DError,
  createHighway: () => {
    throw new Error('La pantalla tiene que usar la autopista del entorno');
  },
}));

beforeEach(() => startApp());

const visibleButtons = () =>
  ['Reproducir', 'Pausar', 'Volver al principio', 'Cuerda grave arriba'].filter((name) => findButton(name));

describe('4.1 Controles', () => {
  it.each(['Guitarra solista', 'Bajo'])(
    'los botones, el compás y la autopista aparecen al pasar al juego, no antes: %s',
    async (track) => {
      await openQuintet();
      expect(visibleButtons()).toEqual([]);
      expect(visibleBar()).toBeUndefined();
      expect(visibleHighways()).toEqual([]);

      playOption(track).click();
      frame();
      expect(visibleButtons()).toEqual([]);
      expect(visibleBar()).toBeUndefined();
      expect(visibleHighways()).toEqual([]);

      play();

      expect(visibleButtons()).toEqual(['Reproducir', 'Volver al principio', 'Cuerda grave arriba']);
      expect(state()).toEqual({ isPlaying: false, bar: 'Compás 1 de 8', nextNote: near(0) });
    },
  );

  it('Compás en una repetición: en los segundos 7, 9 y 17 se ven los compases 4, 1 y 5', async () => {
    await openRepeats();
    select('Guitarra');
    disableCountIn();
    click('Reproducir');

    elapse(7);
    expect(visibleBar()).toBe('Compás 4 de 8');
    elapse(2);
    expect(visibleBar()).toBe('Compás 1 de 8');
    elapse(8);
    expect(visibleBar()).toBe('Compás 5 de 8');
  });

  it('Pausar y seguir: pausa en 3, espera 10 segundos sin moverse y un segundo después de seguir está en 4', async () => {
    await openRepeats();
    select('Guitarra');
    disableCountIn();
    click('Reproducir');
    elapse(3);
    click('Pausar');
    const paused = { isPlaying: false, bar: 'Compás 2 de 8', nextNote: near(0) };
    expect(state()).toEqual(paused);
    const pausedNotes = view().notes;

    elapse(10);
    expect(state()).toEqual(paused);
    expect(view().notes).toEqual(pausedNotes);

    click('Reproducir');
    // El compás 3 empieza justo en el segundo 4,000.
    elapse(0.875);
    expect(state()).toEqual({ isPlaying: true, bar: 'Compás 2 de 8', nextNote: near(0.125) });
    elapse(0.125);
    expect(state()).toEqual({ isPlaying: true, bar: 'Compás 3 de 8', nextNote: near(0) });
  });

  it('Volver desde la mitad: en pausa en el segundo 9, queda en 0, en el compás 1 y en pausa', async () => {
    await openQuintet();
    select('Guitarra solista');
    disableCountIn();
    click('Reproducir');
    elapse(9);
    click('Pausar');
    expect(state()).toEqual({ isPlaying: false, bar: 'Compás 4 de 8', nextNote: near(1 / 3) });

    click('Volver al principio');

    const atStart = { isPlaying: false, bar: 'Compás 1 de 8', nextNote: near(0) };
    expect(state()).toEqual(atStart);
    elapse(3.25);
    expect(state()).toEqual(atStart);
  });

  it('Volver mientras se reproduce: en el segundo 9, sigue reproduciéndose desde 0', async () => {
    await openQuintet();
    select('Guitarra solista');
    disableCountIn();
    click('Reproducir');
    elapse(9);

    click('Volver al principio');

    expect(state()).toEqual({ isPlaying: true, bar: 'Compás 1 de 8', nextNote: near(0) });
    // El compás 2 empieza justo en el segundo 2,000.
    elapse(1.875);
    expect(state()).toEqual({ isPlaying: true, bar: 'Compás 1 de 8', nextNote: near(0.125) });
    elapse(0.125);
    expect(visibleBar()).toBe('Compás 2 de 8');
  });

  it('Final de la canción: dura 24 segundos y a los 30 está parada en el último compás', async () => {
    await openRepeats();
    select('Guitarra');
    disableCountIn();
    click('Reproducir');
    elapse(23.875);
    expect(state()).toEqual({ isPlaying: true, bar: 'Compás 8 de 8', nextNote: null });

    elapse(6.125);

    expect(visibleButtons()).toContain('Reproducir');
    expect(state()).toEqual({ isPlaying: false, bar: 'Compás 8 de 8', nextNote: null });
  });

  it('Reproducir otra vez: después del final empieza de nuevo desde el segundo 0', async () => {
    await openRepeats();
    select('Guitarra');
    disableCountIn();
    click('Reproducir');
    elapse(30);

    click('Reproducir');

    expect(state()).toEqual({ isPlaying: true, bar: 'Compás 1 de 8', nextNote: near(0) });
    elapse(2.25);
    expect(state()).toEqual({ isPlaying: true, bar: 'Compás 2 de 8', nextNote: near(0.25) });
  });
});

/** Cuerdas del instrumento y cuerdas en las que hay notas a la vista. */
const visibleStrings = () => ({
  ofInstrument: view().stringCount,
  withNotes: [...new Set(view().notes.map(({ string }) => string))],
});

describe('4.2 Cambios de pista y de archivo', () => {
  it('De guitarra a bajo: en pausa en el segundo 5, se ven las notas del bajo en el mismo punto', async () => {
    await openQuintet();
    select('Guitarra solista');
    disableCountIn();
    click('Reproducir');
    elapse(5);
    click('Pausar');
    const atSecond5 = { isPlaying: false, bar: 'Compás 3 de 8', nextNote: near(1 / 3) };
    expect(state()).toEqual(atSecond5);
    expect(visibleStrings()).toEqual({ ofInstrument: 6, withNotes: [6] });

    select('Bajo');

    expect(visibleStrings()).toEqual({ ofInstrument: 4, withNotes: [4] });
    expect(state()).toEqual(atSecond5);
    // El compás 4 empieza en el segundo 6,667.
    click('Reproducir');
    elapse(1.6);
    expect(visibleBar()).toBe('Compás 3 de 8');
    elapse(0.1);
    expect(visibleBar()).toBe('Compás 4 de 8');
  });

  it('De guitarra a batería y volver: ve los golpes en pausa en el segundo 5, y al volver está en 6,5', async () => {
    await openQuintet();
    select('Guitarra solista');
    disableCountIn();
    click('Reproducir');
    elapse(5);

    select('Batería');

    expect(state()).toEqual({ isPlaying: false, bar: 'Compás 3 de 8', nextNote: near(1 / 3) });
    expect(new Set(drumsView().hits.map(({ piece }) => piece))).toEqual(new Set(['kick']));
    expect(root.textContent).not.toMatch(/aún no existe/i);
    expect(visibleButtons()).toEqual(expect.arrayContaining(['Reproducir', 'Volver al principio']));
    expect(trackSwitches()).toHaveLength(5);
    expect(root.querySelector('section[aria-label="Pista que tocas"]')?.textContent).toContain('Batería');

    click('Reproducir');
    elapse(1.5);
    select('Guitarra solista');

    expect(visibleStrings()).toEqual({ ofInstrument: 6, withNotes: [6] });
    expect(state()).toEqual({ isPlaying: false, bar: 'Compás 3 de 8', nextNote: near(1 / 6) });
  });

  it('Otra partitura: al abrirla en el segundo 5 de otra, está en el segundo 0 y en pausa', async () => {
    await openQuintet();
    select('Guitarra solista');
    disableCountIn();
    click('Reproducir');
    elapse(5);

    await openRepeats();
    select('Guitarra');

    const atStart = { isPlaying: false, bar: 'Compás 1 de 8', nextNote: near(0) };
    expect(state()).toEqual(atStart);
    elapse(3.25);
    expect(state()).toEqual(atStart);
  });

  it('Otra partitura: la autopista de la anterior se destruye y no quedan botones hasta volver al juego', async () => {
    await openQuintet();
    select('Guitarra solista');
    expect(visibleHighways()).toHaveLength(1);

    await openRepeats();

    expect(highways.every(({ destroyed }) => destroyed)).toBe(true);
    expect(visibleButtons()).toEqual([]);
    expect(visibleBar()).toBeUndefined();
  });

  it('Archivo ilegible: avisa, y al volver al juego la canción sigue en el segundo 5, en pausa y con la misma pista', async () => {
    await openQuintet();
    select('Guitarra solista');
    disableCountIn();
    click('Reproducir');
    elapse(5);

    openFile(damagedFile());
    await vi.waitFor(() => expect(root.querySelector('[role="alert"]')?.textContent).toContain('cortado.gp'));
    frame();

    expect(playOption('Guitarra solista').checked).toBe(true);
    play();
    expect(visibleStrings()).toEqual({ ofInstrument: 6, withNotes: [6] });
    expect(state()).toEqual({ isPlaying: false, bar: 'Compás 3 de 8', nextNote: near(1 / 3) });
    click('Reproducir');
    elapse(1.5);
    expect(state()).toEqual({ isPlaying: true, bar: 'Compás 3 de 8', nextNote: near(1 / 6) });
  });
});

const lowOnTop = () => ({
  highway: view().lowOnTop,
  button: button('Cuerda grave arriba').getAttribute('aria-pressed'),
});
const DOWN = { highway: false, button: 'false' };
const UP = { highway: true, button: 'true' };
/** Altura de cada nota a la vista, sin repetir: 0 es la de abajo. */
const levels = () => [...new Set(view().notes.map(({ level }) => level))];
const colors = () => [...new Set(view().notes.map(({ color }) => color))];

describe('4.3 Orden de las cuerdas', () => {
  it('Cambiar el orden: la grave pasa arriba, los colores no cambian y la canción sigue en el segundo 5', async () => {
    await openQuintet();
    select('Guitarra solista');
    disableCountIn();
    click('Reproducir');
    elapse(5);
    click('Pausar');
    expect(lowOnTop()).toEqual(DOWN);
    // Las notas van en la cuerda más aguda.
    expect(levels()).toEqual([5]);
    const positionBefore = state();
    const previousColors = colors();

    click('Cuerda grave arriba');

    expect(lowOnTop()).toEqual(UP);
    expect(levels()).toEqual([0]);
    expect(colors()).toEqual(previousColors);
    expect(state()).toEqual(positionBefore);

    click('Cuerda grave arriba');

    expect(lowOnTop()).toEqual(DOWN);
    expect(levels()).toEqual([5]);
  });

  it('Cambiar de pista y de archivo: la grave sigue arriba en los dos casos', async () => {
    await openQuintet();
    select('Guitarra solista');
    click('Cuerda grave arriba');

    select('Bajo');
    expect(lowOnTop()).toEqual(UP);
    expect(levels()).toEqual([0]);

    await openRepeats();
    select('Guitarra');
    expect(lowOnTop()).toEqual(UP);
    expect(levels()).toEqual([0]);
  });
});

describe('4.5 Avisos en el lugar de la autopista', () => {
  const NO_3D = /autopista no se puede mostrar en este navegador/i;

  it('Navegador sin 3D: avisa y se ve el panel de pistas, y en la preparación, la partitura y la pista elegida', async () => {
    startApp(() => {
      throw new No3DError();
    });
    await openQuintet();
    expect(root.textContent).not.toMatch(NO_3D);

    select('Guitarra solista');

    expect(root.textContent).toMatch(NO_3D);
    expect(isVisible(foldingPanel('Pistas'))).toBe(true);
    expect(trackSwitches()).toHaveLength(5);

    goToPreparation();

    const title = root.querySelector('h1')!;
    expect(isVisible(title)).toBe(true);
    expect(title.textContent).toBe('Ejercicio de prueba');
    expect(playOption('Guitarra solista').checked).toBe(true);
    const data = root.querySelector('section[aria-label="Pista que tocas"]')?.textContent;
    expect(data).toContain('8 compases');
    expect(data).toContain('Mi La Re Sol Si Mi');
  });
});

it('las rayas de compás se acercan con las notas, también al repetir', async () => {
  await openRepeats();
  select('Guitarra');
  disableCountIn();
  click('Reproducir');
  expect(view().barBoundaries).toEqual([0, 2]);

  elapse(7.5);
  expect(view().barBoundaries).toEqual([0.5, 2.5].map((timeLeft) => expect.closeTo(timeLeft, 3)));

  elapse(15.5);
  expect(view().barBoundaries).toEqual([expect.closeTo(1, 3)]);
});

describe('Separación inicial, al 150 %', () => {
  /** El segundo 1,125 de una canción con una nota cada medio segundo y una raya en el 2,000 y en el 4,000. */
  async function openAtSecond1125(track: string): Promise<void> {
    await openQuintet();
    select(track);
    disableCountIn();
    click('Reproducir');
    elapse(1.125);
  }
  const last = (items: { timeLeft: number }[]) => Math.max(...items.map(({ timeLeft }) => timeLeft));

  it('Primera vez, con guitarra: se ven 2,667 segundos, y la mano sigue las notas de los próximos 3', async () => {
    await openAtSecond1125('Guitarra solista');

    expect(view().separation).toBe(1.5);
    expect(last(view().notes)).toBeCloseTo(2.375, 3);
    expect(view().barBoundaries).toEqual([near(0.875)]);
    expect(last(view().upcoming)).toBeCloseTo(2.875, 3);
  });

  it('Primera vez, con batería: se ven 2,667 segundos', async () => {
    await openAtSecond1125('Batería');

    expect(drumsView().separation).toBe(1.5);
    expect(last(drumsView().hits)).toBeCloseTo(2.375, 3);
    expect(drumsView().barBoundaries).toEqual([near(0.875)]);
  });
});

describe('Minimapa de la canción', () => {
  it('muestra los compases en el orden en que se tocan y avanza con la canción', async () => {
    await openRepeats();
    select('Guitarra');
    disableCountIn();
    expect(minimap().querySelectorAll('rect')).toHaveLength(12);

    click('Reproducir');
    elapse(12);
    expect(minimap().getAttribute('aria-valuenow')).toBe('7');
    click('Volver al principio');
    expect(minimap().getAttribute('aria-valuenow')).toBe('1');
  });

  it('se ve también con la batería', async () => {
    await openQuintet();
    select('Guitarra solista');
    expect(isVisible(minimap())).toBe(true);
    select('Batería');
    expect(isVisible(minimap())).toBe(true);
  });
});
