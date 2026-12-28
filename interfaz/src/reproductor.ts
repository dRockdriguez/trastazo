export interface Reproductor {
  /** Punto de la canción, en segundos. */
  segundo(): number;
  enMarcha(): boolean;
  /** Si la canción ha terminado, empieza desde el principio. */
  reproducir(): void;
  pausar(): void;
  /** Si está en marcha, sigue en marcha. */
  volverAlPrincipio(): void;
}

/** `ahora` da la hora en segundos, desde cualquier origen. `duracion` es la de la canción, también en segundos. */
export function crearReproductor(ahora: () => number, duracion: number): Reproductor {
  /** Segundo de la canción en el que se empezó a reproducir o se pausó. */
  let punto = 0;
  /** Hora a la que se empezó a reproducir desde `punto`, o null si está en pausa. */
  let horaDeInicio: number | null = null;

  function segundo(): number {
    return horaDeInicio === null ? punto : Math.min(punto + ahora() - horaDeInicio, duracion);
  }

  function enMarcha(): boolean {
    return horaDeInicio !== null && segundo() < duracion;
  }

  return {
    segundo,
    enMarcha,
    reproducir() {
      if (enMarcha()) return;
      punto = segundo() < duracion ? punto : 0;
      horaDeInicio = ahora();
    },
    pausar() {
      punto = segundo();
      horaDeInicio = null;
    },
    volverAlPrincipio() {
      horaDeInicio = enMarcha() ? ahora() : null;
      punto = 0;
    },
  };
}
