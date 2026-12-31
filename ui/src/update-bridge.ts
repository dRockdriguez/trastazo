import type { JuceWindow } from './sound-bridge';

export type UpdateCommand = { type: 'requestUpdateState' } | { type: 'showUpdate' };

export interface UpdateState {
  /** La versión más nueva publicada, o `null` si no la hay. */
  version: string | null;
  /** La app está abierta fuera de Aplicaciones y así no se puede actualizar. */
  needsMove: boolean;
}

/** Mensajes de las actualizaciones con la app de escritorio. */
export interface UpdateBridge {
  /** Además, pide el estado, porque la app puede saberlo desde antes de cargar la página. */
  onState(listener: (state: UpdateState) => void): void;
  send(command: UpdateCommand): void;
}

/** Devuelve `null` en el navegador, donde no hay app al otro lado. */
export function createUpdateBridge(target: Window): UpdateBridge | null {
  const backend = (target as JuceWindow).__JUCE__?.backend;
  if (!backend) return null;

  const send = (command: UpdateCommand) => backend.emitEvent('updateCommand', command);

  return {
    onState(listener) {
      backend.addEventListener('updateState', (data) => listener(data as UpdateState));
      send({ type: 'requestUpdateState' });
    },
    send,
  };
}
