import { durationOf, type Loop, repeats } from './player';
import type { Transport } from './sound-bridge';

/** Margen para que los redondeos no dejen fuera «la mitad justa». */
const ROUNDING_SECONDS = 1e-6;

export interface Practice {
  /** Recibe cada orden del reproductor. */
  onTransport(transport: Transport): void;
  /** Segundos reales que la canción ha estado en marcha, sin pausas ni cuenta atrás. */
  seconds(): number;
  /** Veces que ha llegado al final habiendo sonado al menos la mitad desde que empezó. */
  completions(): number;
}

/** Lo que recorre la canción mientras una orden está vigente. */
interface Travel {
  /** Segundos reales en marcha. */
  seconds: number;
  /** Partes de la canción que han sonado, en segundos de la partitura. */
  stretches: Loop[];
  reachedEnd: boolean;
}

const NO_TRAVEL: Travel = { seconds: 0, stretches: [], reachedEnd: false };

/** Lo recorrido desde que la orden toma efecto hasta `time`. */
function travelOf(transport: Transport, duration: number, time: number): Travel {
  const { startsAt, playing, seconds, countIn, loop, speed } = transport;
  if (!playing) return NO_TRAVEL;
  // En segundos de la canción: lo que queda tras la cuenta atrás.
  const songTime = Math.max((time - startsAt) * speed - durationOf(countIn), 0);

  if (!repeats(seconds, loop)) {
    const moved = Math.min(songTime, duration - seconds);
    return {
      seconds: moved / speed,
      stretches: [{ from: seconds, to: seconds + moved }],
      reachedEnd: seconds + songTime >= duration,
    };
  }

  const firstPass = loop.to - seconds;
  if (songTime < firstPass) {
    return { seconds: songTime / speed, stretches: [{ from: seconds, to: seconds + songTime }], reachedEnd: false };
  }
  const length = loop.to - loop.from;
  const passDuration = durationOf(loop.countIn) + length;
  const afterFirst = songTime - firstPass;
  const fullPasses = Math.floor(afterFirst / passDuration);
  const lastPass = Math.max((afterFirst % passDuration) - durationOf(loop.countIn), 0);
  const repeated = fullPasses > 0 ? length : lastPass;
  return {
    seconds: (firstPass + fullPasses * length + lastPass) / speed,
    stretches: [
      { from: seconds, to: loop.to },
      { from: loop.from, to: loop.from + repeated },
    ],
    reachedEnd: false,
  };
}

/** Une los tramos que se tocan o se pisan, para no contar dos veces el mismo punto. */
function union(stretches: Loop[]): Loop[] {
  const merged: Loop[] = [];
  for (const { from, to } of [...stretches].sort((a, b) => a.from - b.from)) {
    const last = merged.at(-1);
    if (last && from <= last.to) last.to = Math.max(last.to, to);
    else merged.push({ from, to });
  }
  return merged;
}

function isHalfPlayed(covered: Loop[], duration: number): boolean {
  const played = covered.reduce((total, { from, to }) => total + to - from, 0);
  return played >= duration / 2 - ROUNDING_SECONDS;
}

/**
 * Cuenta lo practicado de una canción. `now` da la hora de la canción y `duration` es la suya, en segundos.
 * Todo se calcula por fórmula al preguntar, así que no depende de los fotogramas.
 */
export function createPractice(now: () => number, duration: number): Practice {
  /** La orden vigente y las pendientes, por orden de `startsAt`. */
  const transports: Transport[] = [];
  // Lo que sumaron las órdenes ya sustituidas.
  let pastSeconds = 0;
  let pastCompletions = 0;
  /** Lo que ha sonado desde la última vez que empezó. */
  let covered: Loop[] = [];

  /** Lo que queda al añadir un recorrido: llegar al final vacía lo sonado. */
  function after({ stretches, reachedEnd }: Travel): { covered: Loop[]; completed: boolean } {
    const total = union([...covered, ...stretches]);
    if (!reachedEnd) return { covered: total, completed: false };
    return { covered: [], completed: isHalfPlayed(total, duration) };
  }

  /** Da por hechas las órdenes ya sustituidas y devuelve lo recorrido con la vigente. */
  function currentTravel(): Travel {
    const time = now();
    while (transports[1] && transports[1].startsAt <= time) {
      const next = transports[1];
      const travel = travelOf(transports[0]!, duration, next.startsAt);
      const result = after(travel);
      pastSeconds += travel.seconds;
      if (result.completed) pastCompletions += 1;
      // Dejarla en el segundo 0 es empezar de nuevo.
      covered = next.seconds === 0 ? [] : result.covered;
      transports.shift();
    }
    const current = transports[0];
    return current ? travelOf(current, duration, time) : NO_TRAVEL;
  }

  return {
    onTransport(transport) {
      transports.push(transport);
    },
    seconds() {
      const travel = currentTravel();
      return pastSeconds + travel.seconds;
    },
    completions() {
      const travel = currentTravel();
      return pastCompletions + (after(travel).completed ? 1 : 0);
    },
  };
}
