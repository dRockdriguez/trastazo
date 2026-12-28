import { beforeEach, describe, expect, it } from 'vitest';
import { createSongClock } from '../src/song-clock';
import type { AudioClock } from '../src/sound-bridge';

// Lo que tarda en llegar cada mensaje, en segundos. Se repite en este orden.
const DELAYS = [0.04, 0.013, 0.027, 0.002, 0.035, 0.019, 0.008, 0.031];
const MESSAGE_SECONDS = 0.06;
const PAGE_START = 1000;
// La hora del motor tiene otro origen.
const ENGINE_START = 5000;

/** La hora de la página, en segundos. Solo la mueve el test. */
let page: number;
let send: (message: AudioClock) => void;
let clock: ReturnType<typeof createSongClock>;

beforeEach(() => {
  page = PAGE_START;
  const listeners: ((message: AudioClock) => void)[] = [];
  clock = createSongClock({ onAudioClock: (listener) => void listeners.push(listener) }, () => page);
  send = (message) => listeners.forEach((listener) => listener(message));
});

const message = (seconds: number, changes: Partial<AudioClock> = {}): AudioClock => ({
  seconds,
  lead: 0.05,
  running: true,
  ...changes,
});

/**
 * Manda los mensajes de esos segundos, cada uno con su retraso, y mira la hora al recibir cada uno y
 * justo antes. `heard` da la hora que se oye cuando han pasado esos segundos.
 */
function run(from: number, to: number, heard: (elapsed: number) => number) {
  const readings: { elapsed: number; now: number; error: number }[] = [];
  const read = (elapsed: number) => {
    page = PAGE_START + elapsed;
    const now = clock.now();
    readings.push({ elapsed, now, error: Math.abs(now - heard(elapsed)) });
  };
  const count = Math.round((to - from) / MESSAGE_SECONDS);
  for (let index = 0; index < count; index++) {
    const sentAt = from + index * MESSAGE_SECONDS;
    const receivedAt = sentAt + DELAYS[index % DELAYS.length]!;
    if (index > 0) read(receivedAt);
    page = PAGE_START + receivedAt;
    send(message(heard(sentAt)));
    read(receivedAt);
  }
  read(to);
  return readings;
}

const largestError = (readings: { error: number }[]) => Math.max(...readings.map(({ error }) => error));

function expectNeverBack(readings: { now: number }[]): void {
  const steps = readings.slice(1).map(({ now }, index) => now - readings[index]!.now);
  expect(Math.min(...steps)).toBeGreaterThanOrEqual(0);
}

describe('Cada nota suena al llegar a la línea: el reloj de la app', () => {
  it('Tras cinco minutos: con mensajes de 2 a 40 ms tarde y un audio que se adelanta 30 ms, el error es de 10 ms o menos', () => {
    const readings = run(0, 300, (elapsed) => ENGINE_START + elapsed * (1 + 0.03 / 300));

    expect(readings.at(-1)!.elapsed).toBe(300);
    // Los dos primeros segundos son los que tarda en reunir mensajes.
    expect(largestError(readings.filter(({ elapsed }) => elapsed > 2))).toBeLessThanOrEqual(0.01);
    expectNeverBack(readings);
  });

  it('un salto de más de 50 ms hacia delante se sigue desde el primer mensaje', () => {
    run(0, 3, (elapsed) => ENGINE_START + elapsed);

    page = PAGE_START + 3.1;
    send(message(ENGINE_START + 3.1 + 0.2));

    expect(clock.now()).toBeCloseTo(ENGINE_START + 3.3, 6);
  });

  it('un salto de más de 50 ms hacia atrás lo reinicia: espera quieto y sigue con la hora nueva', () => {
    run(0, 3, (elapsed) => ENGINE_START + elapsed);
    const before = clock.now();

    for (let elapsed = 3; elapsed < 3.19; elapsed += MESSAGE_SECONDS) {
      page = PAGE_START + elapsed;
      send(message(ENGINE_START + elapsed - 0.5));
    }
    const waiting = clock.now();
    expect(waiting).toBeGreaterThanOrEqual(before);
    page = PAGE_START + 3.3;
    expect(clock.now()).toBe(waiting);

    page = PAGE_START + 4;
    expect(clock.now()).toBeCloseTo(ENGINE_START + 3.5, 6);
  });

  it('si la página se atasca y llegan juntos varios mensajes atrasados, la hora no cambia', () => {
    run(0, 3, (elapsed) => ENGINE_START + elapsed);
    page = PAGE_START + 3.25;
    const expected = clock.now();

    for (const sentAt of [3, 3.06, 3.12, 3.18]) send(message(ENGINE_START + sentAt));

    expect(clock.now()).toBe(expected);
    page += 0.1;
    expect(clock.now()).toBeCloseTo(expected + 0.1, 6);
  });

  it('una corrección hacia atrás de menos de 50 ms no lo hace retroceder, y acaba en la hora nueva', () => {
    const before = run(0, 3, (elapsed) => ENGINE_START + elapsed);
    const after = run(3, 8, (elapsed) => ENGINE_START + elapsed - 0.03);

    expectNeverBack([...before, ...after]);
    expect(largestError(after.filter(({ elapsed }) => elapsed > 5.5))).toBeLessThanOrEqual(0.01);
  });

  it('sin mensajes nuevos sigue avanzando', () => {
    run(0, 3, (elapsed) => ENGINE_START + elapsed);
    const before = clock.now();

    page += 10;

    expect(clock.now() - before).toBeCloseTo(10, 6);
  });

  it('la antelación es la del último mensaje, y 0 sin mensajes o sin aparato', () => {
    expect(clock.lead()).toBe(0);

    send(message(ENGINE_START, { lead: 0.047 }));
    expect(clock.lead()).toBe(0.047);

    send(message(ENGINE_START, { lead: 0, running: false }));
    expect(clock.lead()).toBe(0);
  });
});
