import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createSoundBridge, type SoundCommand, type SoundState } from '../src/sound-bridge';

/** Los mismos ejemplos que leen los tests de `desktop/`, para que los dos lados no se separen. */
const readExample = (file: string): unknown =>
  JSON.parse(readFileSync(join(import.meta.dirname, '../../desktop/protocol', file), 'utf8'));

const STATE = readExample('sound-state.json') as SoundState;
const COMMANDS = readExample('sound-commands.json') as SoundCommand[];

/** Una ventana nueva por test, para que no queden escuchas de uno en otro. */
function openWindow(): Window {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  return frame.contentWindow!;
}

/** Una ventana con el puente de JUCE, y lo que haría la app al otro lado. */
function openAppWindow() {
  const target = openWindow();
  const listeners: { name: string; listener: (data: unknown) => void }[] = [];
  const sent: { name: string; data: unknown }[] = [];
  const app = {
    target,
    sent,
    /** Lo que hace la app al recibir un mensaje de la página. */
    onMessage: () => {},
    emit(name: string, data: unknown) {
      for (const entry of listeners.filter((other) => other.name === name)) entry.listener(data);
    },
    setVisibility(value: DocumentVisibilityState) {
      Object.defineProperty(target.document, 'visibilityState', { configurable: true, value });
      Object.defineProperty(target.document, 'hidden', { configurable: true, value: value === 'hidden' });
      target.document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    },
  };
  const backend = {
    addEventListener(name: string, listener: (data: unknown) => void) {
      listeners.push({ name, listener });
    },
    emitEvent(name: string, data: unknown) {
      sent.push({ name, data });
      app.onMessage();
    },
  };
  Object.assign(target, { __JUCE__: { backend } });
  return app;
}

const READY = { name: 'soundCommand', data: { type: 'ready' } };

afterEach(() => document.body.replaceChildren());

describe('Puente de sonido con la app de escritorio', () => {
  it('Página de prueba: en el navegador, sin la app, no hay puente', () => {
    expect(createSoundBridge(openWindow())).toBeNull();
  });

  it('recibe el estado completo cada vez que la app lo manda', () => {
    const app = openAppWindow();
    const received: SoundState[] = [];
    createSoundBridge(app.target)!.onState((state) => received.push(state));

    app.emit('soundState', STATE);
    app.emit('soundState', { ...STATE, guitarOn: true });

    expect(received).toEqual([STATE, { ...STATE, guitarOn: true }]);
  });

  it('Nivel de entrada: recibe cada valor, de 0 a 1', () => {
    const app = openAppWindow();
    const received: number[] = [];
    createSoundBridge(app.target)!.onInputLevel((peak) => received.push(peak));

    for (const peak of [0.25, 1, 0]) app.emit('inputLevel', { peak });

    expect(received).toEqual([0.25, 1, 0]);
  });

  it.each(COMMANDS)('manda la orden como en el ejemplo: %j', (command) => {
    const app = openAppWindow();

    createSoundBridge(app.target)!.send(command);

    expect(app.sent).toEqual([{ name: 'soundCommand', data: command }]);
  });

  it('al cargar pide el estado una vez, cuando la página ya escucha la respuesta', () => {
    const app = openAppWindow();
    const received: SoundState[] = [];
    app.onMessage = () => app.emit('soundState', STATE);
    const bridge = createSoundBridge(app.target)!;
    expect(app.sent).toEqual([]);

    bridge.onState((state) => received.push(state));

    expect(app.sent).toEqual([READY]);
    expect(received).toEqual([STATE]);
  });

  it('vuelve a pedir el estado cada vez que la página vuelve a estar visible, y no al ocultarse', () => {
    const app = openAppWindow();
    createSoundBridge(app.target)!.onState(() => {});
    app.sent.length = 0;

    app.setVisibility('hidden');
    expect(app.sent).toEqual([]);
    app.setVisibility('visible');
    expect(app.sent).toEqual([READY]);

    app.setVisibility('hidden');
    app.setVisibility('visible');
    expect(app.sent).toEqual([READY, READY]);
  });
});
