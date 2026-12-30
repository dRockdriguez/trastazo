import type { JuceWindow } from './sound-bridge';

export type VideoCommand =
  /** Borra lo que hubiera. */
  | { type: 'reset' }
  | { type: 'arm'; on: boolean }
  /** `from`, en la hora del motor. */
  | { type: 'start'; id: number; from: number }
  /** `data`, en base64. */
  | { type: 'write'; id: number; position: number; data: string }
  | { type: 'finish'; id: number }
  | { type: 'save'; id: number }
  | { type: 'discard'; id: number };

export type VideoEvent =
  /** `seconds` es la hora en la que se oye la primera muestra; `data`, estéreo intercalado, float de 32 bits, en base64. */
  | { type: 'sound'; seconds: number; sampleRate: number; data: string }
  | { type: 'written'; id: number; position: number }
  | { type: 'failed'; id: number; reason: 'diskFull' | 'writeFailed' }
  | { type: 'ready'; id: number; url: string }
  | { type: 'saved'; id: number }
  | { type: 'saveCancelled'; id: number }
  | { type: 'saveFailed'; id: number }
  | { type: 'discarded'; id: number }
  /** Se ha elegido «Guardar» al cerrar la app mientras se graba. */
  | { type: 'finishRequested' };

/** Mensajes del vídeo con la app de escritorio. */
export interface VideoBridge {
  /** Además, manda `reset`, porque si la página se ha recargado la app sigue con lo de antes. */
  onEvent(listener: (event: VideoEvent) => void): void;
  send(command: VideoCommand): void;
}

/** Devuelve `null` en el navegador, donde no hay app al otro lado. */
export function createVideoBridge(target: Window): VideoBridge | null {
  const backend = (target as JuceWindow).__JUCE__?.backend;
  if (!backend) return null;

  const send = (command: VideoCommand) => backend.emitEvent('videoCommand', command);

  return {
    onEvent(listener) {
      backend.addEventListener('videoEvent', (data) => listener(data as VideoEvent));
      send({ type: 'reset' });
    },
    send,
  };
}
