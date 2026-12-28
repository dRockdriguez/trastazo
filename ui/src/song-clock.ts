import type { SoundBridge } from './sound-bridge';

const WINDOW_SECONDS = 2;
const JUMP_SECONDS = 0.05;

export interface SongClock {
  /** Hora de lo que se está oyendo, en segundos. Desde el primer mensaje, nunca retrocede. */
  now(): number;
  /** Segundos de antelación con los que hay que mandar las órdenes al motor. */
  lead(): number;
}

/** Sigue el reloj del audio con los mensajes de la app. Hasta el primero, da la hora de `frameNow`. */
export function createSongClock(bridge: Pick<SoundBridge, 'onAudioClock'>, frameNow: () => number): SongClock {
  /** Lo que el audio se separa de la página, según cada mensaje reciente. */
  let samples: { receivedAt: number; offset: number }[] = [];
  /** El mayor desfase, porque un mensaje solo puede llegar tarde. */
  let offset: number | null = null;
  let latest = -Infinity;
  let lead = 0;

  bridge.onAudioClock((clock) => {
    const receivedAt = frameNow();
    const sample = { receivedAt, offset: clock.seconds - receivedAt };
    const jumped = offset !== null && Math.abs(sample.offset - offset) > JUMP_SECONDS;
    const recent = jumped ? [] : samples.filter((previous) => receivedAt - previous.receivedAt <= WINDOW_SECONDS);
    samples = [...recent, sample];
    offset = Math.max(...samples.map((each) => each.offset));
    lead = clock.lead;
  });

  return {
    now() {
      if (offset === null) return frameNow();
      latest = Math.max(latest, frameNow() + offset);
      return latest;
    },
    lead: () => lead,
  };
}
