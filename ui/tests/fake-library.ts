import type { LibraryCommand, LibraryEvent } from '../src/library-bridge';
import type { LibraryEnvironment } from '../src/playback-panel';
import { frame } from './screen-helpers';

/** Lo que haría la app de escritorio al otro lado del puente de la biblioteca. */
export interface FakeLibraryApp {
  environment: LibraryEnvironment;
  /** Las órdenes que ha mandado la página. */
  commands(): LibraryCommand[];
  send(event: LibraryEvent): void;
  /** Lo que hace el temporizador de la app una vez por segundo, también con la ventana minimizada. */
  tick(): void;
}

export function createFakeLibraryApp(): FakeLibraryApp {
  const listeners: ((event: LibraryEvent) => void)[] = [];
  const sent: LibraryCommand[] = [];
  const timers: (() => void)[] = [];
  return {
    environment: {
      bridge: {
        onEvent: (listener) => void listeners.push(listener),
        send: (command) => void sent.push(command),
      },
      onEverySecond: (tick) => void timers.push(tick),
    },
    commands: () => [...sent],
    tick: () => timers.forEach((tick) => tick()),
    send(event) {
      // Cada mensaje llega como un objeto nuevo.
      for (const listener of listeners) listener(structuredClone(event));
      frame();
    },
  };
}
