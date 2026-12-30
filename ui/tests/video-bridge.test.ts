import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createVideoBridge, type VideoCommand, type VideoEvent } from '../src/video-bridge';

/** Los mismos ejemplos que leen los tests de `desktop/`, para que los dos lados no se separen. */
const readExample = (file: string): unknown =>
  JSON.parse(readFileSync(join(import.meta.dirname, '../../desktop/protocol', file), 'utf8'));

/** Los mensajes, escritos con los tipos de la página para comprobar que son los del ejemplo. */
const COMMANDS: VideoCommand[] = [
  { type: 'reset' },
  { type: 'arm', on: true },
  { type: 'arm', on: false },
  { type: 'start', id: 3, from: 1234.5 },
  { type: 'write', id: 3, position: 0, data: 'AAEC/f7/EA==' },
  { type: 'write', id: 3, position: 5_000_000_000, data: 'AAEC/f7/EA==' },
  { type: 'finish', id: 3 },
  { type: 'save', id: 3 },
  { type: 'discard', id: 3 },
];

const EVENTS: VideoEvent[] = [
  { type: 'sound', seconds: 1234.5, sampleRate: 48000, data: 'AAAAAAAAAD8AAAC/AACAPw==' },
  { type: 'written', id: 3, position: 5_000_000_000 },
  { type: 'failed', id: 3, reason: 'diskFull' },
  { type: 'failed', id: 3, reason: 'writeFailed' },
  { type: 'ready', id: 3, url: 'http://127.0.0.1:49152/0123456789abcdef0123456789abcdef' },
  { type: 'saved', id: 3 },
  { type: 'saveCancelled', id: 3 },
  { type: 'saveFailed', id: 3 },
  { type: 'discarded', id: 3 },
  { type: 'finishRequested' },
];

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
  const backend = {
    addEventListener(name: string, listener: (data: unknown) => void) {
      listeners.push({ name, listener });
    },
    emitEvent(name: string, data: unknown) {
      sent.push({ name, data });
    },
  };
  Object.assign(target, { __JUCE__: { backend } });
  return {
    target,
    sent,
    emit(name: string, data: unknown) {
      for (const entry of listeners.filter((other) => other.name === name)) entry.listener(data);
    },
  };
}

afterEach(() => document.body.replaceChildren());

describe('Puente de vídeo con la app de escritorio', () => {
  it('En el navegador: sin la app, no hay puente', () => {
    expect(createVideoBridge(openWindow())).toBeNull();
  });

  it('las órdenes y los avisos son los de los ejemplos', () => {
    expect(readExample('video-commands.json')).toEqual(COMMANDS);
    expect(readExample('video-events.json')).toEqual(EVENTS);
  });

  it.each(COMMANDS)('manda la orden como en el ejemplo: %j', (command) => {
    const app = openAppWindow();

    createVideoBridge(app.target)!.send(command);

    expect(app.sent).toEqual([{ name: 'videoCommand', data: command }]);
  });

  it('recibe todos los avisos de la app, en orden', () => {
    const app = openAppWindow();
    const received: VideoEvent[] = [];
    createVideoBridge(app.target)!.onEvent((event) => received.push(event));

    for (const event of EVENTS) app.emit('videoEvent', event);

    expect(received).toEqual(EVENTS);
  });

  it('al cargar, también si es una recarga, manda reset una vez para borrar lo que hubiera', () => {
    const app = openAppWindow();
    const bridge = createVideoBridge(app.target)!;
    expect(app.sent).toEqual([]);

    bridge.onEvent(() => {});

    expect(app.sent).toEqual([{ name: 'videoCommand', data: { type: 'reset' } }]);
  });
});
