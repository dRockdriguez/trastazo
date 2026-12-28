import type { SoundCommand } from './sound-bridge';

const REPORT_SECONDS = 1;
const SLOW_FRAME_SECONDS = 0.025;

/** Cuenta las imágenes y manda la medida cada segundo. Hay que llamarla en cada una y decir si la canción avanza. */
export function createFrameReport(
  now: () => number,
  send: (command: SoundCommand) => void,
): (isSongMoving: boolean) => void {
  /** Hora de la imagen anterior, o null si la canción no avanzaba. */
  let previous: number | null = null;
  let frames = 0;
  let slowFrames = 0;
  let seconds = 0;

  return (isSongMoving) => {
    if (!isSongMoving) {
      previous = null;
      return;
    }
    const clock = now();
    if (previous !== null) {
      const interval = clock - previous;
      frames++;
      if (interval > SLOW_FRAME_SECONDS) slowFrames++;
      seconds += interval;
    }
    previous = clock;
    if (seconds < REPORT_SECONDS) return;
    send({ type: 'reportFrames', frames, milliseconds: seconds * 1000, slowFrames });
    frames = 0;
    slowFrames = 0;
    seconds = 0;
  };
}
