import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AudioClock } from '../src/sound-bridge';

vi.mock('../src/highway', () => ({
  No3DError: class extends Error {},
  createHighway: () => ({ draw() {}, destroy() {} }),
}));

/** Lo que daría `performance.now()`, en segundos. */
let page: number;
let nextFrame: (() => void)[];
let screen: typeof import('./screen-helpers');

beforeEach(() => {
  page = 1000;
  nextFrame = [];
  vi.spyOn(performance, 'now').mockImplementation(() => page * 1000);
  vi.stubGlobal('requestAnimationFrame', (draw: () => void) => nextFrame.push(draw));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(window, '__JUCE__');
});

function draw(): void {
  const callbacks = nextFrame;
  nextFrame = [];
  callbacks.forEach((callback) => callback());
}

/** Abre la página con su entorno real, que se crea al cargar el módulo, y deja una canción en el juego. */
async function startInGame(): Promise<void> {
  vi.resetModules();
  screen = await import('./screen-helpers');
  screen.startAppInBrowser();
  await screen.openQuintet();
  screen.select('Guitarra solista');
  screen.disableCountIn();
  draw();
}

/** Lo que JUCE pone en la ventana. */
function installDesktopApp() {
  const listeners: { name: string; listener: (data: unknown) => void }[] = [];
  const sent: unknown[] = [];
  Object.assign(window, {
    __JUCE__: {
      backend: {
        addEventListener: (name: string, listener: (data: unknown) => void) => listeners.push({ name, listener }),
        emitEvent: (_name: string, data: unknown) => sent.push(data),
      },
    },
  });
  return {
    sent,
    sendClock(clock: AudioClock): void {
      for (const { name, listener } of listeners) if (name === 'audioClock') listener(clock);
    },
  };
}

// Los compases 2 y 3 de quintet.gp empiezan en los segundos 2,000 y 4,000.
describe('El reloj de la canción', () => {
  it('en la app, la canción sigue la hora del audio y las imágenes se miden con la de la página', async () => {
    const app = installDesktopApp();
    await startInGame();
    app.sendClock({ seconds: 5000, lead: 0, running: true });
    screen.click('Reproducir');
    draw();

    page += 1;
    app.sendClock({ seconds: 5002.5, lead: 0, running: true });
    draw();

    expect(screen.visibleBar()).toBe('Compás 2 de 8');
    expect(app.sent).toContainEqual({ type: 'reportFrames', frames: 1, milliseconds: 1000, slowFrames: 1 });
  });

  it('en el navegador, la canción empieza al momento y sigue la hora de la página', async () => {
    await startInGame();
    screen.click('Reproducir');

    page += 1.999;
    draw();
    expect(screen.visibleBar()).toBe('Compás 1 de 8');

    page += 0.002;
    draw();
    expect(screen.visibleBar()).toBe('Compás 2 de 8');
  });
});
