/** La app de escritorio al otro lado del puente de JUCE, puesta en `target`. */
export function openAppWindow(target: Window = window) {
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
    close: () => void delete (target as Window & { __JUCE__?: unknown }).__JUCE__,
  };
}
