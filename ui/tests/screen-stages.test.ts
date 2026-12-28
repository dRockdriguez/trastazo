import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  button,
  chooseSpeed,
  click,
  countIn,
  damagedFile,
  disableCountIn,
  drag,
  elapse,
  findButton,
  foldingPanel,
  game,
  goToPreparation,
  highways,
  isVisible,
  loopBlocks,
  open,
  openFile,
  openQuintet,
  openRepeats,
  play,
  playOption,
  preparation,
  root,
  seconds,
  select,
  speed,
  startApp,
  statusMessage,
  textOf,
  trackSwitch,
  trackSwitches,
  view,
  visibleBar,
  visibleHighways,
} from './screen-helpers';

// El módulo real carga Three.js. La pantalla usa la autopista del entorno.
vi.mock('../src/highway', () => ({
  No3DError: class No3DError extends Error {},
  createHighway: () => {
    throw new Error('La pantalla tiene que usar la autopista del entorno');
  },
}));

beforeEach(() => startApp());

/** Lo que dura `repeats.gp`, en segundos. */
const REPEATS = 24;

const visibleStages = () => ({ preparation: isVisible(preparation()), game: isVisible(game()) });
const ONLY_PREPARATION = { preparation: true, game: false };
const ONLY_GAME = { preparation: false, game: true };

const state = () => ({ seconds: seconds(), isPlaying: findButton('Pausar') !== undefined });
const pausedAt = (expected: number) => ({ seconds: expect.closeTo(expected, 3), isPlaying: false });

describe('2.1 Paso entre pantallas', () => {
  it('Abrir la app: se ve la preparación, con abrir partitura y «Tocar», y no la autopista ni sus controles', () => {
    expect(visibleStages()).toEqual(ONLY_PREPARATION);
    const fileInput = preparation().querySelector<HTMLInputElement>('input[type="file"]')!;
    expect(textOf(fileInput.labels![0]!)).toBe('Abrir partitura');
    expect(preparation().contains(button('Tocar'))).toBe(true);

    expect(visibleHighways()).toEqual([]);
    expect([...root.querySelectorAll('[role="slider"]')].filter(isVisible)).toEqual([]);
    expect(findButton('Reproducir')).toBeUndefined();
    expect(findButton('Volver a la preparación')).toBeUndefined();
  });

  it('Ir al juego y volver: solo se ve una pantalla, y al volver siguen la partitura y la pista elegida', async () => {
    await openQuintet();
    playOption('Guitarra solista').click();
    expect(visibleStages()).toEqual(ONLY_PREPARATION);

    click('Tocar');

    expect(visibleStages()).toEqual(ONLY_GAME);
    expect(document.activeElement).toBe(game());
    expect(game().contains(visibleHighways()[0]!.container)).toBe(true);
    expect(view().stringCount).toBe(6);
    expect(visibleBar()).toBe('Compás 1 de 8');

    click('Volver a la preparación');

    expect(visibleStages()).toEqual(ONLY_PREPARATION);
    expect(document.activeElement).toBe(preparation());
    expect(visibleHighways()).toEqual([]);
    const title = preparation().querySelector('h1')!;
    expect(isVisible(title)).toBe(true);
    expect(textOf(title)).toBe('Ejercicio de prueba');
    expect(playOption('Guitarra solista').checked).toBe(true);
  });

  it('Ir al juego y volver: la autopista se crea al pasar al juego, ya a la vista, y es la misma al volver a él', async () => {
    await openQuintet();
    playOption('Guitarra solista').click();
    // Oculta no tendría tamaño.
    expect(highways).toEqual([]);

    play();
    goToPreparation();
    play();

    expect(highways).toHaveLength(1);
    expect(visibleHighways()).toHaveLength(1);
  });
});

describe('2.2 Qué falta para tocar', () => {
  const OPEN_SCORE = /abr\w+ una partitura/i;
  const CHOOSE_TRACK = /el[ei][gj]\w+ (la|una) pista/i;
  const NO_PLAYABLE_TRACKS = /ninguna pista que se pueda tocar/i;

  it('Sin partitura: «Tocar» está desactivado y dice que falta abrir una partitura', () => {
    expect(button('Tocar').disabled).toBe(true);
    expect(statusMessage()).toMatch(OPEN_SCORE);
  });

  it('Sin pista elegida: dice que falta elegirla y, al elegir la guitarra, «Tocar» se activa y el texto se va', async () => {
    await openQuintet();
    expect(button('Tocar').disabled).toBe(true);
    expect(statusMessage()).toMatch(CHOOSE_TRACK);
    expect(statusMessage()).not.toMatch(OPEN_SCORE);

    playOption('Guitarra solista').click();

    expect(button('Tocar').disabled).toBe(false);
    expect(statusMessage()).toBe('');
  });

  it('Sin pista elegida: al abrir otra partitura hay que elegir la pista otra vez', async () => {
    await openQuintet();
    playOption('Guitarra solista').click();
    expect(button('Tocar').disabled).toBe(false);

    await openRepeats();

    expect(button('Tocar').disabled).toBe(true);
    expect(statusMessage()).toMatch(CHOOSE_TRACK);
  });

  it('Partitura que no se puede tocar: con solo voz y teclado, «Tocar» está desactivado y dice por qué', async () => {
    await open('no-playable-tracks.gp', 'Solo voz y teclado');

    expect(button('Tocar').disabled).toBe(true);
    expect(statusMessage()).toMatch(NO_PLAYABLE_TRACKS);
    expect(statusMessage()).not.toMatch(CHOOSE_TRACK);
  });

  it('Archivo ilegible con otra partitura abierta: avisa y «Tocar» sigue activado', async () => {
    await openQuintet();
    playOption('Guitarra solista').click();

    openFile(damagedFile());

    await vi.waitFor(() => expect(root.querySelector('[role="alert"]')?.textContent).toContain('cortado.gp'));
    expect(isVisible(root.querySelector('[role="alert"]')!)).toBe(true);
    expect(button('Tocar').disabled).toBe(false);
    expect(statusMessage()).toBe('');
  });
});

// Con otra pista, otro archivo o uno ilegible: «4.2 Cambios de pista y de archivo», en screen-playback.test.ts.
describe('2.3 Volver a la preparación sin perder el punto', () => {
  it('Volver con la canción en marcha: 10 segundos después sigue en el 5, en pausa, al 70 % y con el trozo', async () => {
    await openRepeats();
    select('Guitarra');
    disableCountIn();
    chooseSpeed(70);
    // Del compás 3 al 5: del segundo 4,000 al 10,000.
    drag(5, 9, REPEATS);
    click('Reproducir');
    elapse(1 / 0.7);
    expect(state()).toEqual({ ...pausedAt(5), isPlaying: true });

    goToPreparation();
    elapse(10);
    play();

    expect(state()).toEqual(pausedAt(5));
    expect(speed().value).toBe('70');
    expect(loopBlocks()).toEqual([2, 3, 4]);
    click('Reproducir');
    elapse(1 / 0.7);
    expect(seconds()).toBeCloseTo(6, 3);
  });

  it('Volver durante la cuenta atrás: la canción sigue en el segundo 5, en pausa y sin cuenta a la vista', async () => {
    await openRepeats();
    select('Guitarra');
    disableCountIn();
    click('Reproducir');
    elapse(5);
    click('Pausar');
    click('Cuenta atrás');
    click('Reproducir');
    elapse(1.25);
    expect(countIn()).toBe('2');

    goToPreparation();
    elapse(10);
    play();

    expect(countIn()).toBeNull();
    expect(state()).toEqual(pausedAt(5));
  });

  it('Volver sin cambiar de archivo: siguen activadas las mismas pistas', async () => {
    await openQuintet();
    select('Guitarra solista');
    trackSwitch('Bajo').click();

    goToPreparation();
    play();

    expect(trackSwitches().map(({ checked }) => checked)).toEqual([true, false, true, true, true]);
  });
});

// Sin 3D: «4.5 Avisos en el lugar de la autopista», en screen-playback.test.ts.
describe('2.4 Panel de pistas', () => {
  const panel = () => foldingPanel('Pistas');
  const switches = () => trackSwitches().map((control) => [control.getAttribute('aria-label'), control.checked]);

  it('Partitura recién abierta: el panel está en el juego, desplegado y con los cinco interruptores activados', async () => {
    await openQuintet();
    expect(preparation().querySelectorAll('input[type="checkbox"]')).toHaveLength(0);

    select('Guitarra solista');

    expect(game().contains(panel())).toBe(true);
    expect(isVisible(panel())).toBe(true);
    expect(panel().open).toBe(true);
    expect(switches()).toEqual([
      ['Activar Guitarra solista', true],
      ['Activar Bajo', true],
      ['Activar Batería', true],
      ['Activar Voz', true],
      ['Activar Teclado', true],
    ]);
  });

  it('Plegar y desplegar: solo el bajo sigue desactivado', async () => {
    await openQuintet();
    select('Guitarra solista');
    trackSwitch('Bajo').click();

    panel().open = false;
    // Los interruptores están dentro del panel: plegado, el navegador no los enseña.
    expect(root.querySelectorAll('input[type="checkbox"]')).toHaveLength(trackSwitches().length);
    panel().open = true;

    expect(trackSwitches().map(({ checked }) => checked)).toEqual([true, false, true, true, true]);
  });

  it('Otra pantalla y otro archivo: el panel sigue plegado, también con otra pista', async () => {
    await openQuintet();
    select('Guitarra solista');
    panel().open = false;

    goToPreparation();
    play();
    expect(panel().open).toBe(false);

    select('Bajo');
    expect(panel().open).toBe(false);

    await openRepeats();
    select('Guitarra');
    expect(panel().open).toBe(false);
    expect(switches()).toEqual([['Activar Guitarra', true]]);
  });
});
