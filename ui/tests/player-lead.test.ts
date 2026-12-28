import { beforeEach, describe, expect, it } from 'vitest';
import { createPlayer } from '../src/player';
import type { Transport } from '../src/sound-bridge';

// 12 compases en 4/4 a 120.
const DURATION = 24;
const START = 1000;
// Las horas y los adelantos son fracciones de 2, para que las cuentas salgan exactas.
const LEAD = 0.125;

// La hora y el adelanto los mueve el test, en segundos.
let clock: number;
let lead: number;
let sent: Transport[];
let player: ReturnType<typeof createPlayer>;

/** A 120: en 4/4 hasta el segundo 12 y en 6/8 desde ahí. */
const countInAt = (seconds: number) =>
  seconds < 12 ? { beats: 4, secondsPerBeat: 0.5 } : { beats: 6, secondsPerBeat: 0.25 };

const NO_COUNT_IN = expect.objectContaining({ beats: 0 });

beforeEach(() => {
  clock = START;
  lead = LEAD;
  sent = [];
  player = createPlayer(() => clock, DURATION, countInAt, {
    lead: () => lead,
    onTransport: (transport) => sent.push(transport),
  });
});

function elapse(secondCount: number): void {
  clock += secondCount;
}

function state() {
  return { seconds: player.seconds(), isPlaying: player.isPlaying(), countIn: player.countIn() };
}

/** Deja la canción en marcha en ese segundo, sin órdenes pendientes ni transportes guardados. */
function playingAt(seconds: number): void {
  player.play();
  elapse(LEAD + seconds);
  sent = [];
}

/** Deja la canción en pausa en ese segundo, sin órdenes pendientes ni transportes guardados. */
function pausedAt(seconds: number): void {
  player.seek(seconds);
  elapse(LEAD);
  sent = [];
}

describe('Cada orden toma efecto en now() + lead()', () => {
  it('reproducir: el botón cambia al momento y la canción espera quieta', () => {
    player.play();
    expect(state()).toEqual({ seconds: 0, isPlaying: true, countIn: null });

    elapse(LEAD);
    expect(state()).toEqual({ seconds: 0, isPlaying: true, countIn: null });

    elapse(1);
    expect(state()).toEqual({ seconds: 1, isPlaying: true, countIn: null });
  });

  it('pausar: el botón cambia al momento y la canción avanza hasta que toma efecto', () => {
    playingAt(3);
    player.pause();
    expect(state()).toEqual({ seconds: 3, isPlaying: false, countIn: null });

    elapse(LEAD / 2);
    expect(state()).toEqual({ seconds: 3 + LEAD / 2, isPlaying: false, countIn: null });

    elapse(5);
    expect(state()).toEqual({ seconds: 3 + LEAD, isPlaying: false, countIn: null });
  });

  it.each([
    { name: 'saltar', order: () => player.seek(6), target: 6 },
    { name: 'volver al principio', order: () => player.restart(), target: 0 },
    { name: 'marcar un trozo con la canción fuera', order: () => player.setLoop(8, 12), target: 8 },
  ])('$name: hasta entonces sigue por donde iba', ({ order, target }) => {
    playingAt(3);
    order();
    expect(state()).toEqual({ seconds: 3, isPlaying: true, countIn: null });

    elapse(LEAD / 2);
    expect(player.seconds()).toBe(3 + LEAD / 2);

    elapse(LEAD / 2);
    expect(state()).toEqual({ seconds: target, isPlaying: true, countIn: null });

    elapse(1);
    expect(state()).toEqual({ seconds: target + 1, isPlaying: true, countIn: null });
  });

  it('marcar un trozo mira dónde estará la canción al tomar efecto, no dónde está al pedirlo', () => {
    playingAt(4 - LEAD / 2);
    player.setLoop(4, 10);
    elapse(LEAD);

    expect(player.seconds()).toBe(4 + LEAD / 2);
  });

  it('quitar el trozo: si antes de tomar efecto llega al final, todavía da la vuelta', () => {
    player.setLoop(4, 10);
    elapse(LEAD);
    playingAt(6 - LEAD / 2);
    player.clearLoop();
    elapse(LEAD);
    expect(player.seconds()).toBe(4 + LEAD / 2);

    elapse(7);
    expect(player.seconds()).toBe(11 + LEAD / 2);
  });

  it('cambiar la velocidad: hasta entonces va a la anterior', () => {
    playingAt(3);
    player.setSpeed(0.5);
    elapse(LEAD);
    expect(player.seconds()).toBe(3 + LEAD);

    elapse(2);
    expect(player.seconds()).toBe(4 + LEAD);
  });

  it('cuenta atrás: el primer número sale cuando toma efecto', () => {
    player.setCountInEnabled(true);
    elapse(LEAD);
    player.play();
    expect(state()).toEqual({ seconds: 0, isPlaying: true, countIn: null });

    elapse(LEAD);
    expect(state()).toEqual({ seconds: 0, isPlaying: true, countIn: 4 });

    elapse(2);
    expect(state()).toEqual({ seconds: 0, isPlaying: true, countIn: null });
  });

  it('pausar durante la cuenta: el número sigue hasta que toma efecto', () => {
    player.setCountInEnabled(true);
    elapse(LEAD);
    playingAt(0.5);
    player.pause();
    expect(state()).toEqual({ seconds: 0, isPlaying: false, countIn: 3 });

    elapse(LEAD);
    expect(state()).toEqual({ seconds: 0, isPlaying: false, countIn: null });
  });

  it('reproducir la canción terminada: el botón cambia al momento y la canción sigue al final hasta entonces', () => {
    playingAt(30);
    expect(state()).toEqual({ seconds: 24, isPlaying: false, countIn: null });

    player.play();
    expect(state()).toEqual({ seconds: 24, isPlaying: true, countIn: null });

    elapse(LEAD + 1);
    expect(state()).toEqual({ seconds: 1, isPlaying: true, countIn: null });
  });
});

describe('Órdenes seguidas dentro del mismo lead', () => {
  it('reproducir y saltar se aplican en orden, cada una a su hora', () => {
    player.play();
    elapse(LEAD / 2);
    player.seek(6);
    elapse(LEAD / 2);
    expect(player.seconds()).toBe(0);

    elapse(LEAD / 4);
    expect(player.seconds()).toBe(LEAD / 4);

    elapse(LEAD / 4);
    expect(player.seconds()).toBe(6);
    expect(sent.map(({ startsAt, seconds }) => ({ startsAt, seconds }))).toEqual([
      { startsAt: START + LEAD, seconds: 0 },
      { startsAt: START + 1.5 * LEAD, seconds: 6 },
    ]);
  });

  it('pausar y reproducir: sigue desde donde la dejará la pausa', () => {
    playingAt(3);
    player.pause();
    elapse(LEAD / 2);
    player.play();
    expect(player.isPlaying()).toBe(true);

    elapse(LEAD);
    expect(player.seconds()).toBe(3 + LEAD);

    elapse(1);
    expect(player.seconds()).toBe(4 + LEAD);
  });

  it('dos órdenes a la misma hora: vale el estado que deja la segunda', () => {
    playingAt(3);
    player.setSpeed(0.5);
    player.seek(6);
    elapse(LEAD);
    expect(player.seconds()).toBe(6);

    elapse(2);
    expect(player.seconds()).toBe(7);
  });

  it('si el lead baja, la segunda no empieza antes que la primera', () => {
    playingAt(3);
    lead = 0.5;
    player.seek(6);
    elapse(0.125);
    lead = 0.0625;
    player.setSpeed(0.5);

    expect(sent.map(({ startsAt }) => startsAt)).toEqual([clock + 0.375, clock + 0.375]);
    elapse(0.25);
    expect(player.seconds()).toBe(3.375);

    elapse(0.125 + 2);
    expect(player.seconds()).toBe(7);
  });
});

describe('Cada orden da su estado completo para el motor', () => {
  const STOPPED = { playing: false, seconds: 0, countIn: NO_COUNT_IN, loop: null, speed: 1 };

  it('reproducir', () => {
    player.play();

    expect(sent).toEqual([{ ...STOPPED, startsAt: START + LEAD, playing: true }]);
  });

  it.each([
    { name: 'pausar', order: () => player.pause(), changes: { playing: false } },
    { name: 'saltar', order: () => player.seek(6), changes: { seconds: 6 } },
    { name: 'volver al principio', order: () => player.restart(), changes: { seconds: 0 } },
    {
      name: 'marcar un trozo con la canción fuera',
      order: () => player.setLoop(8, 12),
      changes: { seconds: 8, loop: { from: 8, to: 12, countIn: NO_COUNT_IN } },
    },
    {
      name: 'marcar un trozo con la canción dentro',
      order: () => player.setLoop(2, 12),
      changes: { loop: { from: 2, to: 12, countIn: NO_COUNT_IN } },
    },
    { name: 'cambiar la velocidad', order: () => player.setSpeed(0.5), changes: { speed: 0.5 } },
    { name: 'activar la cuenta atrás', order: () => player.setCountInEnabled(true), changes: {} },
  ])('$name, en marcha en el segundo 3: un solo estado, en el momento de la orden', ({ order, changes }) => {
    playingAt(3);
    order();

    expect(sent).toEqual([{ ...STOPPED, startsAt: clock + LEAD, playing: true, seconds: 3 + LEAD, ...changes }]);
  });

  it('quitar el trozo', () => {
    player.setLoop(2, 12);
    elapse(LEAD);
    sent = [];
    player.clearLoop();

    expect(sent).toEqual([{ ...STOPPED, startsAt: clock + LEAD, seconds: 2 }]);
  });

  it('la cuenta completa al reproducir, y la de cada vuelta con el compás del principio del trozo', () => {
    player.setLoop(12, 18);
    player.setCountInEnabled(true);
    player.seek(6);
    elapse(LEAD);
    sent = [];
    player.play();

    expect(sent).toEqual([
      {
        startsAt: clock + LEAD,
        playing: true,
        seconds: 6,
        countIn: { beats: 4, secondsPerBeat: 0.5, total: 4 },
        loop: { from: 12, to: 18, countIn: { beats: 6, secondsPerBeat: 0.25, total: 6 } },
        speed: 1,
      },
    ]);
  });

  it('una cuenta a medias lleva lo que falta y el total de la cuenta completa', () => {
    player.setCountInEnabled(true);
    elapse(LEAD);
    playingAt(0.5);
    player.setSpeed(0.5);

    expect(sent).toEqual([
      {
        startsAt: clock + LEAD,
        playing: true,
        seconds: 0,
        countIn: { beats: 2.75, secondsPerBeat: 0.5, total: 4 },
        loop: null,
        speed: 0.5,
      },
    ]);
  });

  it('desactivar la cuenta no corta la empezada, pero quita la de las vueltas', () => {
    player.setLoop(4, 10);
    player.setCountInEnabled(true);
    elapse(LEAD);
    playingAt(0.5);
    player.setCountInEnabled(false);

    expect(sent).toHaveLength(1);
    expect(sent[0]!.countIn).toEqual({ beats: 2.75, secondsPerBeat: 0.5, total: 4 });
    expect(sent[0]!.loop).toEqual({ from: 4, to: 10, countIn: NO_COUNT_IN });
  });

  it('con la canción terminada, saltar la deja parada', () => {
    playingAt(30);
    player.seek(6);

    expect(sent).toEqual([{ ...STOPPED, startsAt: clock + LEAD, seconds: 6 }]);
  });

  it('las órdenes que no cambian nada no dan ninguno', () => {
    pausedAt(3);
    player.pause();
    player.setLoop(6, 6);
    expect(sent).toEqual([]);

    player.play();
    player.play();
    expect(sent).toHaveLength(1);
  });

  it('con lead 0, el estado empieza a la hora de la orden', () => {
    lead = 0;
    player.play();
    elapse(3);
    player.pause();

    expect(sent).toEqual([
      { ...STOPPED, startsAt: START, playing: true },
      { ...STOPPED, startsAt: START + 3, seconds: 3 },
    ]);
  });
});

describe('El motor, con los estados recibidos, va por el mismo punto', () => {
  /**
   * Dónde está la canción a esa hora según un estado. Lo calcula un reproductor sin `lead`, que ya pasa los casos
   * compartidos con el motor (`transport-cases.test.ts`).
   */
  function engineAt(transport: Transport, at: number) {
    let engineClock = transport.startsAt;
    let starting = false;
    const { loop, countIn } = transport;
    const engine = createPlayer(
      () => engineClock,
      DURATION,
      () => (starting || loop === null ? countIn : loop.countIn),
    );
    engine.setSpeed(transport.speed);
    if (loop) engine.setLoop(loop.from, loop.to);
    engine.seek(transport.seconds);
    engine.setCountInEnabled(true);
    starting = true;
    if (transport.playing) engine.play();
    starting = false;
    engineClock = at;
    return { seconds: engine.seconds(), isPlaying: engine.isPlaying(), countIn: engine.countIn() };
  }

  /** Lo que se espera antes de la orden, el `lead` que hay al darla y la orden. */
  type Step = [wait: number, lead: number, order: () => void];

  const SCENARIOS: { name: string; steps: Step[] }[] = [
    {
      name: 'órdenes seguidas dentro del mismo lead',
      steps: [
        [0, 0.25, () => player.play()],
        [0.0625, 0.25, () => player.seek(6)],
        [0.0625, 0.25, () => player.setSpeed(0.5)],
        [0, 0.25, () => player.setLoop(8, 12)],
        [0.0625, 0.25, () => player.pause()],
        [0.0625, 0.25, () => player.play()],
      ],
    },
    {
      name: 'cambio de velocidad en mitad de una cuenta',
      steps: [
        [0, 0.125, () => player.setCountInEnabled(true)],
        [0, 0.125, () => player.play()],
        [0.75, 0.125, () => player.setSpeed(0.5)],
        [1, 0.125, () => player.setSpeed(0.75)],
      ],
    },
    {
      name: 'cambio de velocidad en mitad de un trozo, tras varias vueltas con cuenta',
      steps: [
        [0, 0.125, () => player.setLoop(4, 10)],
        [0, 0.125, () => player.setCountInEnabled(true)],
        [0, 0.125, () => player.play()],
        [19, 0.125, () => player.setSpeed(0.5)],
        [17, 0.125, () => player.setSpeed(1)],
        [3, 0.125, () => player.setCountInEnabled(false)],
        [9, 0.125, () => player.clearLoop()],
      ],
    },
    {
      name: 'lead que varía de una orden a otra',
      steps: [
        [0, 0, () => player.play()],
        [2, 0.5, () => player.seek(8)],
        [0.125, 0.0625, () => player.setSpeed(0.5)],
        [0.0625, 0.25, () => player.restart()],
        [3, 0.03125, () => player.setLoop(4, 10)],
        [14, 0.75, () => player.pause()],
        [0.25, 0, () => player.play()],
      ],
    },
  ];

  it.each(SCENARIOS)('$name', ({ steps }) => {
    /** Compara cada 1/32 de segundo, también justo en cada cambio. */
    function compareFor(secondCount: number): void {
      const end = clock + secondCount;
      for (; clock < end; clock += 1 / 32) compare();
    }

    function compare(): void {
      const when = `a la hora ${clock}`;
      const current = sent.filter(({ startsAt }) => startsAt <= clock).at(-1);
      const engine = current ? engineAt(current, clock) : { seconds: 0, isPlaying: false, countIn: null };
      expect(player.seconds(), when).toBeCloseTo(engine.seconds, 6);
      expect(player.countIn(), when).toBe(engine.countIn);
      // Con una orden pendiente el botón ya ha cambiado y el motor aún no.
      if (current === sent.at(-1)) expect(player.isPlaying(), when).toBe(engine.isPlaying);
    }

    for (const [wait, stepLead, order] of steps) {
      compareFor(wait);
      lead = stepLead;
      order();
    }
    compareFor(30);

    expect(sent).toHaveLength(steps.length);
    const startTimes = sent.map(({ startsAt }) => startsAt);
    expect(startTimes).toEqual([...startTimes].sort((a, b) => a - b));
  });
});
