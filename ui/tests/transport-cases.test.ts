import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createPlayer } from '../src/player';

interface CountIn {
  /** Lo que falta de la cuenta: puede no ser entero. */
  beats: number;
  secondsPerBeat: number;
  /** Los pulsos de la cuenta completa. */
  total: number;
}

/** Un estado del transporte y dónde está la canción a cada hora. El motor de `desktop/` pasa los mismos. */
interface TransportCase {
  name: string;
  duration: number;
  transport: {
    startsAt: number;
    playing: boolean;
    seconds: number;
    countIn: CountIn;
    loop: { from: number; to: number; countIn: CountIn } | null;
    speed: number;
  };
  checks: { at: number; seconds: number; countIn: number | null; playing: boolean }[];
}

const CASES = JSON.parse(
  readFileSync(join(import.meta.dirname, '../../desktop/protocol/transport-cases.json'), 'utf8'),
) as TransportCase[];

/** Lleva el reproductor a ese estado con las órdenes de la página, dadas a la hora `startsAt`. */
function playerIn({ duration, transport }: TransportCase, now: () => number) {
  const { loop, seconds, countIn, speed, playing } = transport;
  const player = createPlayer(now, duration, (at) => (loop !== null && at === loop.from ? loop.countIn : countIn));
  player.setCountInEnabled(true);
  player.setSpeed(speed);
  if (loop) player.setLoop(loop.from, loop.to);
  player.seek(seconds);
  if (playing) player.play();
  return player;
}

describe('Casos de transporte compartidos con el motor', () => {
  it.each(CASES)('$name', (example) => {
    let clock = example.transport.startsAt;
    const player = playerIn(example, () => clock);

    for (const { at, seconds, countIn, playing } of example.checks) {
      clock = at;
      const when = `a la hora ${at}`;
      expect(player.seconds(), when).toBeCloseTo(seconds, 6);
      expect(player.countIn(), when).toBe(countIn);
      expect(player.isPlaying(), when).toBe(playing);
    }
  });
});
