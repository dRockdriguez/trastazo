import type { CountIn, Transport } from './sound-bridge';
import type { CountIn as FullCountIn } from './timeline';

/** Parte de la canción que se repite, en segundos: `from` está dentro y `to` ya no. */
export interface Loop {
  from: number;
  to: number;
}

export interface Player {
  /** Punto de la canción, en segundos de la partitura al 100 %. */
  seconds(): number;
  /** También durante la cuenta atrás. */
  isPlaying(): boolean;
  /** Número de la cuenta atrás que toca mostrar, o null si no se está contando. */
  countIn(): number | null;
  loop(): Loop | null;
  /** Hora de `now` a la que la canción se para, según la última orden, o null si repite un trozo. */
  songEnd(): number | null;
  /** Si la canción ha terminado, empieza desde el principio del trozo o, si no hay, de la canción. */
  play(): void;
  /** Cancela la cuenta atrás. */
  pause(): void;
  /** Si está en marcha, sigue en marcha. Durante la cuenta atrás, la empieza de nuevo en el punto nuevo. */
  seek(seconds: number): void;
  /** Como saltar al segundo 0. Conserva el trozo. */
  restart(): void;
  /** Si la canción está fuera del trozo, salta a su principio. Un trozo de duración 0 se ignora. */
  setLoop(from: number, to: number): void;
  clearLoop(): void;
  /** 1 es el 100 %. */
  setSpeed(speed: number): void;
  /** No corta una cuenta ya empezada. */
  setCountInEnabled(on: boolean): void;
}

/** Dónde está la canción en un instante. */
type State = Pick<Transport, 'playing' | 'seconds' | 'countIn'>;

export interface PlayerOptions {
  /** Con cuántos segundos de antelación se da cada orden: toma efecto en `now() + lead()`. */
  lead: () => number;
  /** Recibe el estado completo que deja cada orden. */
  onTransport: (transport: Transport) => void;
}

const NO_COUNT_IN: CountIn = { beats: 0, secondsPerBeat: 0, total: 0 };

export function durationOf(countIn: CountIn): number {
  return countIn.beats * countIn.secondsPerBeat;
}

/** Pasado el final del trozo, la canción sigue sin repetirlo. */
export function repeats(seconds: number, loop: Transport['loop']): loop is NonNullable<Transport['loop']> {
  return loop !== null && seconds < loop.to;
}

/**
 * `now` da la hora en segundos, desde cualquier origen. `duration` es la de la canción, también en segundos.
 * `countInAt` da la cuenta atrás que toca en un segundo de la canción.
 */
export function createPlayer(
  now: () => number,
  duration: number,
  countInAt: (seconds: number) => FullCountIn = () => NO_COUNT_IN,
  { lead, onTransport }: PlayerOptions = { lead: () => 0, onTransport: () => {} },
): Player {
  // Lo que ha pedido la última orden, aunque aún no haya tomado efecto.
  let loop: Transport['loop'] = null;
  let speed = 1;
  let countInEnabled = false;
  /** El estado vigente y los pendientes, por orden de `startsAt`. */
  let transports: Transport[] = [
    { startsAt: -Infinity, playing: false, seconds: 0, countIn: NO_COUNT_IN, loop, speed },
  ];

  let songEnd: number | null = -Infinity;

  function fullCountInAt(seconds: number): CountIn {
    if (!countInEnabled) return NO_COUNT_IN;
    const { beats, secondsPerBeat } = countInAt(seconds);
    return { beats, secondsPerBeat, total: beats };
  }

  /** El tiempo, ya a la velocidad elegida, gasta primero la cuenta y luego la canción. */
  function advance(
    { seconds, countIn }: Omit<State, 'playing'>,
    loop: Transport['loop'],
    time: number,
  ): Omit<State, 'playing'> {
    const songTime = time - durationOf(countIn);
    if (songTime < 0) {
      return { seconds, countIn: { ...countIn, beats: countIn.beats - time / countIn.secondsPerBeat } };
    }

    const target = seconds + songTime;
    if (!repeats(seconds, loop) || target < loop.to) {
      return { seconds: Math.min(target, duration), countIn: NO_COUNT_IN };
    }

    // Las demás vueltas empiezan al acabar la anterior, sin cuenta.
    const next = loop.from + ((target - loop.to) % (loop.to - loop.from));
    // La suma puede redondear hasta el final, y desde ahí el trozo dejaría de repetirse.
    return { seconds: next < loop.to ? next : loop.from, countIn: NO_COUNT_IN };
  }

  function songEndAfter({ startsAt, playing, seconds, countIn, loop, speed }: Transport): number | null {
    // Puede haber acabado antes de que la orden tome efecto.
    if (!playing) return Math.min(songEnd ?? Infinity, startsAt);
    if (repeats(seconds, loop)) return null;
    return startsAt + (durationOf(countIn) + duration - seconds) / speed;
  }

  function stateOf(transport: Transport, clock: number): State {
    const { startsAt, playing, seconds, countIn } = transport;
    if (!playing) return { playing, seconds, countIn };
    const advanced = advance(transport, transport.loop, (clock - startsAt) * transport.speed);
    return { ...advanced, playing: advanced.seconds < duration };
  }

  function transportAt(clock: number): Transport {
    return transports.filter(({ startsAt }) => startsAt <= clock).at(-1) ?? transports[0]!;
  }

  function state(): State {
    const clock = now();
    return stateOf(transportAt(clock), clock);
  }

  /** Según la última orden, aunque aún no haya tomado efecto. */
  function isPlaying(): boolean {
    const last = transports.at(-1)!;
    return stateOf(last, Math.max(now(), last.startsAt)).playing;
  }

  /** `change` recibe el estado que habrá cuando la orden tome efecto. Sin él, la canción no se mueve. */
  function schedule(change: (state: State) => State = (state) => state): void {
    const clock = now();
    const last = transports.at(-1)!;
    const startsAt = Math.max(clock + lead(), last.startsAt);
    const transport: Transport = {
      startsAt,
      ...change(stateOf(last, startsAt)),
      loop,
      speed,
    };
    transports = [...transports.slice(transports.indexOf(transportAt(clock))), transport];
    songEnd = songEndAfter(transport);
    onTransport(transport);
  }

  function moveTo(seconds: number, { playing, countIn }: State): State {
    return { playing, seconds, countIn: countIn.beats > 0 ? fullCountInAt(seconds) : NO_COUNT_IN };
  }

  function seek(seconds: number): void {
    schedule((state) => moveTo(seconds, state));
  }

  return {
    seconds: () => state().seconds,
    isPlaying,
    countIn: () => Math.ceil(state().countIn.beats) || null,
    loop: () => loop && { ...loop },
    songEnd: () => songEnd,
    play() {
      if (isPlaying()) return;
      schedule((state) => {
        const seconds = state.seconds < duration ? state.seconds : (loop?.from ?? 0);
        return { playing: true, seconds, countIn: fullCountInAt(seconds) };
      });
    },
    pause() {
      if (!isPlaying()) return;
      schedule(({ seconds }) => ({ playing: false, seconds, countIn: NO_COUNT_IN }));
    },
    seek,
    restart: () => seek(0),
    setLoop(from, to) {
      if (from === to) return;
      loop = { from, to };
      schedule((state) => (state.seconds < from || state.seconds >= to ? moveTo(from, state) : state));
    },
    clearLoop() {
      if (loop === null) return;
      loop = null;
      schedule();
    },
    setSpeed(newSpeed) {
      speed = newSpeed;
      schedule();
    },
    setCountInEnabled(on) {
      countInEnabled = on;
      schedule();
    },
  };
}
