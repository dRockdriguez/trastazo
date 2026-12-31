import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UpdateState } from '../src/update-bridge';
import { createFakeLibraryApp } from './fake-library';
import {
  button,
  click,
  createFakeHighway,
  findButton,
  game,
  goToPreparation,
  isVisible,
  openQuintet,
  play,
  playOption,
  preparation,
  startApp,
  statusMessage,
} from './screen-helpers';
import { openAppWindow } from './update-helpers';

// El módulo real carga Three.js. La pantalla usa la autopista del entorno.
vi.mock('../src/highway', () => ({
  No3DError: class No3DError extends Error {},
  createHighway: () => {
    throw new Error('La pantalla tiene que usar la autopista del entorno');
  },
}));

const AVAILABLE = 'Está disponible la versión 0.3.0.';

let app: ReturnType<typeof openAppWindow>;

const receive = (state: Partial<UpdateState>) =>
  app.emit('updateState', { version: null, needsMove: false, ...state } satisfies UpdateState);

const commands = () => app.sent.filter(({ name }) => name === 'updateCommand').map(({ data }) => data);

/** La preparación, con la canción abierta y la pista elegida. */
async function openSong(): Promise<void> {
  startApp();
  await openQuintet();
  playOption('Guitarra solista').click();
}

describe('Aviso de versión nueva', () => {
  beforeEach(() => {
    app = openAppWindow();
  });
  afterEach(() => app.close());

  it('Hay una versión más nueva: la preparación dice su número y tiene «Actualizar», que manda showUpdate', async () => {
    await openSong();
    receive({ version: '0.3.0' });

    expect(statusMessage()).toContain(AVAILABLE);
    expect(preparation().contains(button('Actualizar'))).toBe(true);

    click('Actualizar');
    expect(commands()).toEqual([{ type: 'requestUpdateState' }, { type: 'showUpdate' }]);
  });
  it('Ya está la última: no se ve ningún aviso de versión', async () => {
    await openSong();
    expect(statusMessage()).not.toContain('versión');

    receive({ version: null });

    expect(statusMessage()).not.toContain('versión');
    expect(findButton('Actualizar')).toBeUndefined();
  });

  it('Página en el navegador: no hay aviso de versión', async () => {
    app.close();
    await openSong();

    expect(findButton('Actualizar')).toBeUndefined();
  });

  it('La respuesta llega con el juego abierto: en el juego no aparece nada y al volver se ve el aviso', async () => {
    await openSong();
    play();

    receive({ version: '0.3.0' });
    expect(isVisible(game())).toBe(true);
    expect(statusMessage()).not.toContain(AVAILABLE);
    expect(findButton('Actualizar')).toBeUndefined();

    goToPreparation();
    expect(statusMessage()).toContain(AVAILABLE);
    expect(findButton('Actualizar')).toBeDefined();
  });

  it('Abierta desde el instalador: la preparación dice que la arrastre a Aplicaciones y puede tocar igual', async () => {
    await openSong();
    receive({ needsMove: true });

    expect(statusMessage()).toContain(
      'Para poder actualizar Trastazo, arrástralo a Aplicaciones y ábrelo desde allí.',
    );
    expect(statusMessage()).not.toContain('versión');
    expect(findButton('Actualizar')).toBeUndefined();
    play();
    expect(isVisible(game())).toBe(true);
  });

  it('Hay una versión más nueva: la biblioteca también lo avisa, con «Actualizar», que manda showUpdate', () => {
    startApp(createFakeHighway, null, null, createFakeLibraryApp().environment);
    receive({ version: '0.3.0' });

    expect(isVisible(preparation())).toBe(false);
    expect(statusMessage()).toContain(AVAILABLE);
    click('Actualizar');
    expect(commands().at(-1)).toEqual({ type: 'showUpdate' });
  });

  it('Abierta desde el instalador: la biblioteca también dice que la arrastre a Aplicaciones', () => {
    startApp(createFakeHighway, null, null, createFakeLibraryApp().environment);
    receive({ needsMove: true });

    expect(statusMessage()).toContain(
      'Para poder actualizar Trastazo, arrástralo a Aplicaciones y ábrelo desde allí.',
    );
    expect(findButton('Actualizar')).toBeUndefined();
  });
});
