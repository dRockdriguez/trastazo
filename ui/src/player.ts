import type { CountIn } from './timeline';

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

interface State {
  songPosition: number;
  /** Lo que falta de la cuenta atrás. Sus pulsos pueden no ser enteros. */
  countIn: CountIn;
}

const NO_COUNT_IN: CountIn = { beats: 0, secondsPerBeat: 0 };

function durationOf(countIn: CountIn): number {
  return countIn.beats * countIn.secondsPerBeat;
}

/**
 * `now` da la hora en segundos, desde cualquier origen. `duration` es la de la canción, también en segundos.
 * `countInAt` da la cuenta atrás que toca en un segundo de la canción.
 */
export function createPlayer(
  now: () => number,
  duration: number,
  countInAt: (seconds: number) => CountIn = () => NO_COUNT_IN,
): Player {
  /** Estado en el que se dio la última orden. */
  let startState: State = { songPosition: 0, countIn: NO_COUNT_IN };
  /** Hora a la que se dio la última orden, o null si está en pausa. */
  let startClock: number | null = null;
  let loop: Loop | null = null;
  let speed = 1;
  let countInEnabled = false;

  function startAt(songPosition: number): State {
    return { songPosition, countIn: countInEnabled ? countInAt(songPosition) : NO_COUNT_IN };
  }

  /** El tiempo, ya a la velocidad elegida, gasta primero la cuenta y luego la canción. */
  function advance({ songPosition, countIn }: State, time: number): State {
    const songTime = time - durationOf(countIn);
    if (songTime < 0) {
      return { songPosition, countIn: { ...countIn, beats: countIn.beats - time / countIn.secondsPerBeat } };
    }

    const target = songPosition + songTime;
    if (loop === null || songPosition >= loop.to || target < loop.to) {
      return { songPosition: Math.min(target, duration), countIn: NO_COUNT_IN };
    }

    const pass = startAt(loop.from);
    const passDuration = durationOf(pass.countIn) + loop.to - loop.from;
    return advance(pass, (target - loop.to) % passDuration);
  }

  function state(clock = now()): State {
    return startClock === null ? startState : advance(startState, (clock - startClock) * speed);
  }

  function isPlaying(): boolean {
    return startClock !== null && state().songPosition < duration;
  }

  /** Toma el estado actual como nueva partida, para que el cambio que venga después no mueva la canción. */
  function commitState(): void {
    const clock = now();
    startState = state(clock);
    if (startClock !== null) startClock = startState.songPosition < duration ? clock : null;
  }

  function seek(seconds: number): void {
    commitState();
    startState = startState.countIn.beats > 0 ? startAt(seconds) : { songPosition: seconds, countIn: NO_COUNT_IN };
  }

  return {
    seconds: () => state().songPosition,
    isPlaying,
    countIn: () => Math.ceil(state().countIn.beats) || null,
    loop: () => loop,
    play() {
      if (isPlaying()) return;
      const { songPosition } = state();
      startState = startAt(songPosition < duration ? songPosition : (loop?.from ?? 0));
      startClock = now();
    },
    pause() {
      startState = { songPosition: state().songPosition, countIn: NO_COUNT_IN };
      startClock = null;
    },
    seek,
    restart: () => seek(0),
    setLoop(from, to) {
      if (from === to) return;
      commitState();
      loop = { from, to };
      if (startState.songPosition < from || startState.songPosition >= to) seek(from);
    },
    clearLoop() {
      commitState();
      loop = null;
    },
    setSpeed(newSpeed) {
      commitState();
      speed = newSpeed;
    },
    setCountInEnabled(on) {
      commitState();
      countInEnabled = on;
    },
  };
}
