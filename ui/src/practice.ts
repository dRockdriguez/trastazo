import { durationOf, repeats } from './player';
import type { Transport } from './sound-bridge';

export interface Practice {
  /** Recibe cada orden del reproductor. */
  onTransport(transport: Transport): void;
  /** Segundos reales que la canción ha estado en marcha, sin pausas ni cuenta atrás. */
  seconds(): number;
}

/** Segundos reales que la canción se mueve desde que la orden toma efecto hasta `time`. */
function movingSeconds(transport: Transport, duration: number, time: number): number {
  const { startsAt, playing, seconds, countIn, loop, speed } = transport;
  if (!playing) return 0;
  // En segundos de la canción: lo que queda tras la cuenta atrás.
  const songTime = Math.max((time - startsAt) * speed - durationOf(countIn), 0);
  if (!repeats(seconds, loop)) return Math.min(songTime, duration - seconds) / speed;

  const firstPass = loop.to - seconds;
  if (songTime < firstPass) return songTime / speed;
  const length = loop.to - loop.from;
  const passDuration = durationOf(loop.countIn) + length;
  const afterFirst = songTime - firstPass;
  const fullPasses = Math.floor(afterFirst / passDuration);
  const lastPass = Math.max((afterFirst % passDuration) - durationOf(loop.countIn), 0);
  return (firstPass + fullPasses * length + lastPass) / speed;
}

/**
 * Cuenta lo practicado de una canción. `now` da la hora de la canción y `duration` es la suya, en segundos.
 * Todo se calcula por fórmula al preguntar, así que no depende de los fotogramas.
 */
export function createPractice(now: () => number, duration: number): Practice {
  /** La orden vigente y las pendientes, por orden de `startsAt`. */
  const transports: Transport[] = [];
  /** Lo que sumaron las órdenes ya sustituidas. */
  let past = 0;

  return {
    onTransport(transport) {
      transports.push(transport);
    },
    seconds() {
      const time = now();
      while (transports[1] && transports[1].startsAt <= time) {
        past += movingSeconds(transports[0]!, duration, transports[1].startsAt);
        transports.shift();
      }
      const current = transports[0];
      return past + (current ? movingSeconds(current, duration, time) : 0);
    },
  };
}
