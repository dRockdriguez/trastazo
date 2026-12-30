import type { LibraryBridge } from './library-bridge';

/** Margen para no mandar como tocado lo que solo es un redondeo. */
const ROUNDING_SECONDS = 1e-6;

/** Lo que lleva practicado una canción desde que se abrió. */
export interface Progress {
  seconds(): number;
  completions(): number;
  isPlaying(): boolean;
}

export interface PracticeReport {
  /** Desde ahora se cuenta lo de la canción `id`. Antes manda lo que faltara de la anterior. */
  start(id: string, progress: Progress): void;
  /** Manda lo tocado desde el envío anterior. Con la canción parada, pide además escribirlo ya. */
  send(): void;
}

export function createPracticeReport(send: LibraryBridge['send']): PracticeReport {
  let song: { id: string; progress: Progress; seconds: number; completed: number; unwritten: boolean } | null = null;

  function report(): void {
    if (!song) return;
    const { id, progress } = song;
    const seconds = progress.seconds();
    const completed = progress.completions();
    const flush = !progress.isPlaying();
    const added = { seconds: seconds - song.seconds, completed: completed - song.completed };
    const hasNews = added.seconds > ROUNDING_SECONDS || added.completed > 0;
    if (!hasNews && !(flush && song.unwritten)) return;
    send({ type: 'recordPractice', id, ...added, flush });
    song = { id, progress, seconds, completed, unwritten: !flush };
  }

  return {
    start(id, progress) {
      report();
      song = { id, progress, seconds: 0, completed: 0, unwritten: false };
    },
    send: report,
  };
}
