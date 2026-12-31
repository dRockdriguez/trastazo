import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LibrarySong } from '../src/library-bridge';
import type { SoundState } from '../src/sound-bridge';
import { createFakeLibraryApp } from './fake-library';
import { readTestScore } from './helpers';
import {
  accessibleName,
  button,
  click,
  createFakeDesktopApp,
  createFakeHighway,
  focused,
  isVisible,
  key,
  openQuintet,
  openSound,
  playOption,
  preparation,
  select,
  startApp,
  startAppInBrowser,
  textOf,
} from './screen-helpers';

vi.mock('../src/highway', async () => ({ createHighway: (await import('./screen-helpers')).createFakeHighway }));

const DEVICE = { id: 'codec', name: 'Interfaz' };

const SOUND: SoundState = {
  system: 'mac',
  input: { selected: DEVICE, connected: true, options: [DEVICE] },
  output: { selected: DEVICE, connected: true, options: [DEVICE] },
  drums: { selected: null, connected: false, options: [] },
  drumsOn: false,
  drumLearning: null,
  plugins: [],
  plugin: { selected: null, status: 'none' },
  canListen: true,
  guitarOn: false,
  volume: 50,
  masterVolume: 100,
  metronomeVolume: 50,
  tracksPanelOpen: true,
  noteSpacing: 150,
  notices: [],
};

const SONG: LibrarySong = {
  id: 'quinteto',
  fileName: 'quintet.gp',
  title: 'Ejercicio de prueba',
  artist: 'Trastazo',
  instruments: ['guitar'],
  folderId: null,
  timesPlayed: 0,
  secondsPlayed: 0,
  lastPlayedAt: null,
  lastTrack: null,
};

// jsdom no desplaza nada.
beforeEach(() => {
  HTMLElement.prototype.scrollIntoView = () => {};
});

/** La app con biblioteca y sonido, en la preparación del quinteto. */
async function startInPreparation(changes: Partial<SoundState> = {}): Promise<void> {
  const app = createFakeDesktopApp({ ...SOUND, ...changes });
  const library = createFakeLibraryApp();
  startApp(createFakeHighway, app.bridge, null, library.environment);
  app.sendState();
  library.send({ type: 'library', folders: [], songs: [SONG] });
  click(SONG.title);
  const data = Buffer.from(readTestScore(SONG.fileName)).toString('base64');
  library.send({ type: 'songContent', id: SONG.id, data });
  await vi.waitFor(() => expect(isVisible(preparation())).toBe(true));
}

/** Aprieta Tab donde esté el foco. jsdom no lo mueve solo: si cambia, lo ha movido la página. */
const tab = (init: KeyboardEventInit = {}) => key('keydown', { key: 'Tab', code: 'Tab', ...init });

const name = () => {
  const element = focused() as HTMLElement;
  return accessibleName(element) || textOf(element);
};

/** Los nombres de lo que recibe el foco al pulsar Tab tantas veces. */
function walk(times: number, init: KeyboardEventInit = {}): string[] {
  return Array.from({ length: times }, () => {
    expect(tab(init).defaultPrevented).toBe(true);
    return name();
  });
}

const CLOSED = ['Volver a la biblioteca', 'Tocar Guitarra solista', 'Afinar', 'Sonido', 'Tocar'];

describe('Tabulador en la preparación', () => {
  it('pasa por los botones en el orden del documento, con las pistas como una sola parada, y da la vuelta', async () => {
    await startInPreparation();
    playOption('Guitarra solista').click();

    expect(walk(6)).toEqual([...CLOSED, CLOSED[0]]);
  });

  it('con Mayúsculas va al revés y también da la vuelta', async () => {
    await startInPreparation();
    playOption('Guitarra solista').click();

    expect(walk(6, { shiftKey: true })).toEqual([...[...CLOSED].reverse(), 'Tocar']);
  });

  it('la parada de las pistas es la elegida, y lo desactivado no cuenta', async () => {
    await startInPreparation();
    expect(walk(5)).toEqual([
      'Volver a la biblioteca',
      'Tocar Guitarra solista',
      'Afinar',
      'Sonido',
      'Volver a la biblioteca',
    ]);

    playOption('Bajo').click();
    button('Volver a la biblioteca').focus();

    expect(walk(1)).toEqual(['Tocar Bajo']);
  });

  it('recorre los controles del panel Sonido abierto y los avisos con botón', async () => {
    await startInPreparation({ canListen: true, notices: [{ code: 'deviceFailed', name: 'Interfaz' }] });
    playOption('Bajo').click();
    openSound();
    button('Volver a la biblioteca').focus();

    expect(walk(12)).toEqual([
      'Tocar Bajo',
      'Afinar',
      'Sonido',
      'Volver a intentarlo',
      'Cerrar',
      'Entrada',
      'Salida',
      'Plugin',
      'Volumen principal',
      'Escuchar mi guitarra',
      'Volumen de mi instrumento',
      'Batería',
    ]);
    expect(walk(2)).toEqual(['Tocar', 'Volver a la biblioteca']);
  });

  it('desde el panel, sin ningún control enfocado, sigue por el primero de dentro', async () => {
    await startInPreparation();
    openSound();
    preparation().querySelector<HTMLElement>('section[aria-label="Sonido"]')!.focus();

    expect(walk(1)).toEqual(['Cerrar']);
  });

  it('en el navegador pasa por «Abrir partitura», la pista y «Tocar»', async () => {
    startAppInBrowser();
    await openQuintet();
    playOption('Bajo').click();

    expect(walk(4)).toEqual(['Abrir partitura', 'Tocar Bajo', 'Tocar', 'Abrir partitura']);
  });

  it('en el juego, en la biblioteca, con un diálogo abierto o con Ctrl, Tab hace lo del navegador', async () => {
    await startInPreparation();
    expect(tab({ ctrlKey: true }).defaultPrevented).toBe(false);
    const dialog = document.createElement('dialog');
    dialog.open = true;
    document.body.append(dialog);
    expect(tab().defaultPrevented).toBe(false);
    dialog.remove();

    select('Bajo');
    expect(tab().defaultPrevented).toBe(false);

    click('Volver a la preparación');
    click('Volver a la biblioteca');
    expect(tab().defaultPrevented).toBe(false);
  });
});
