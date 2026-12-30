/** Todas las horas van en segundos. `from` es la hora en la que se pulsó «Reproducir»: el cero del vídeo. */

export const FRAME_PERIOD = 1 / 60;
/** Lo que puede adelantarse una imagen a su turno, porque la pantalla no pinta a intervalos exactos. */
const EARLY_MARGIN = FRAME_PERIOD / 4;
/** Lo que se guarda la autopista, como mucho, para esperar a la cámara. */
const MAX_CAMERA_DELAY = 0.15;

export interface FrameTimes {
  /** Hora en el vídeo de una imagen pintada a esa hora, o `null` si no se graba. */
  next(now: number): number | null;
}

/** Elige qué imágenes se graban: 60 por segundo como mucho, y siempre hacia delante. */
export function createFrameTimes(from: number): FrameTimes {
  let due = -Infinity;
  let last = -Infinity;

  return {
    next(now) {
      if (now < from || now <= last || now < due - EARLY_MARGIN) return null;
      // Tras una pausa se cuenta desde ahora, para no grabar de más recuperándola.
      const base = now - due > FRAME_PERIOD ? now : due;
      due = base + FRAME_PERIOD;
      last = now;
      return now - from;
    },
  };
}

/** En muestras. Primero va el silencio y después, `take` muestras del trozo, sin las `skip` primeras. */
export interface SoundPiece {
  silence: number;
  skip: number;
  take: number;
}

export interface SoundTimes {
  /** Coloca un trozo de `count` muestras que empieza a oírse en `seconds`. */
  place(seconds: number, count: number, end?: number): SoundPiece;
  /** Las muestras de silencio que faltan para llegar al final. */
  silenceUntil(end: number): number;
}

/** Coloca el sonido en el vídeo: rellena los huecos y recorta lo que se solapa o queda fuera. */
export function createSoundTimes(from: number, sampleRate: number): SoundTimes {
  let written = 0;
  const sampleAt = (seconds: number) => Math.round((seconds - from) * sampleRate);

  return {
    place(seconds, count, end = Infinity) {
      const first = sampleAt(seconds);
      const start = Math.max(first, written);
      const stop = Math.min(first + count, sampleAt(end));
      if (stop <= start) return { silence: 0, skip: 0, take: 0 };
      const silence = start - written;
      written = stop;
      return { silence, skip: start - first, take: stop - start };
    },
    silenceUntil: (end) => Math.max(sampleAt(end) - written, 0),
  };
}

/** Lo que ha tardado en llegar una imagen de la cámara. Algunos sistemas no dicen cuándo se tomó. */
export function cameraDelay(captured: number | undefined, now: number): number {
  if (captured === undefined) return 0;
  return Math.min(Math.max(now - captured, 0), MAX_CAMERA_DELAY);
}

/**
 * Índice de la autopista guardada que va con la cámara: la última pintada hace `delay` o más.
 * Si no hay ninguna tan antigua, la más antigua; -1 si no hay ninguna. `times` va en orden.
 */
export function highwayFor(times: number[], now: number, delay: number): number {
  const next = times.findIndex((time) => time > now - delay);
  return next === -1 ? times.length - 1 : Math.max(next - 1, 0);
}
