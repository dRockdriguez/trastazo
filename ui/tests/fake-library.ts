import type { LibraryCommand, LibraryEvent } from '../src/library-bridge';
import type { LibraryEnvironment } from '../src/playback-panel';
import { frame } from './screen-helpers';

/** Lo que haría la app de escritorio al otro lado del puente de la biblioteca. */
export interface FakeLibraryApp {
  environment: LibraryEnvironment;
  /** Las órdenes que ha mandado la página. */
  commands(): LibraryCommand[];
  send(event: LibraryEvent): void;
}

export function createFakeLibraryApp(): FakeLibraryApp {
  const listeners: ((event: LibraryEvent) => void)[] = [];
  const sent: LibraryCommand[] = [];
  return {
    environment: {
      bridge: {
        onEvent: (listener) => void listeners.push(listener),
        send: (command) => void sent.push(command),
      },
      onEverySecond: () => {},
    },
    commands: () => [...sent],
    send(event) {
      // Cada mensaje llega como un objeto nuevo.
      for (const listener of listeners) listener(structuredClone(event));
      frame();
    },
  };
}
