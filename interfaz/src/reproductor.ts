import type { Cuenta } from './linea-de-tiempo';

/** Parte de la canción que se repite, en segundos: `desde` está dentro y `hasta` ya no. */
export interface Trozo {
  desde: number;
  hasta: number;
}

export interface Reproductor {
  /** Punto de la canción, en segundos de la partitura al 100 %. */
  segundo(): number;
  /** También durante la cuenta atrás. */
  enMarcha(): boolean;
  /** Número de la cuenta atrás que toca mostrar, o null si no se está contando. */
  cuenta(): number | null;
  trozo(): Trozo | null;
  /** Si la canción ha terminado, empieza desde el principio del trozo o, si no hay, de la canción. */
  reproducir(): void;
  /** Cancela la cuenta atrás. */
  pausar(): void;
  /** Si está en marcha, sigue en marcha. Durante la cuenta atrás, la empieza de nuevo en el punto nuevo. */
  saltar(segundo: number): void;
  /** Como saltar al segundo 0. Conserva el trozo. */
  volverAlPrincipio(): void;
  /** Si la canción está fuera del trozo, salta a su principio. Un trozo de duración 0 se ignora. */
  marcarTrozo(desde: number, hasta: number): void;
  quitarTrozo(): void;
  /** 1 es el 100 %. */
  cambiarVelocidad(velocidad: number): void;
  /** No corta una cuenta ya empezada. */
  activarCuenta(activa: boolean): void;
}

interface Estado {
  punto: number;
  /** Lo que falta de la cuenta atrás. Sus pulsos pueden no ser enteros. */
  cuenta: Cuenta;
}

const SIN_CUENTA: Cuenta = { pulsos: 0, segundosPorPulso: 0 };

function duracionDe(cuenta: Cuenta): number {
  return cuenta.pulsos * cuenta.segundosPorPulso;
}

/**
 * `ahora` da la hora en segundos, desde cualquier origen. `duracion` es la de la canción, también en segundos.
 * `cuentaEn` da la cuenta atrás que toca en un segundo de la canción.
 */
export function crearReproductor(
  ahora: () => number,
  duracion: number,
  cuentaEn: (segundo: number) => Cuenta = () => SIN_CUENTA,
): Reproductor {
  /** Estado en el que se dio la última orden. */
  let partida: Estado = { punto: 0, cuenta: SIN_CUENTA };
  /** Hora a la que se dio la última orden, o null si está en pausa. */
  let horaDePartida: number | null = null;
  let trozo: Trozo | null = null;
  let velocidad = 1;
  let cuentaActiva = false;

  function empezarEn(punto: number): Estado {
    return { punto, cuenta: cuentaActiva ? cuentaEn(punto) : SIN_CUENTA };
  }

  /** El tiempo, ya a la velocidad elegida, gasta primero la cuenta y luego la canción. */
  function avanzar({ punto, cuenta }: Estado, tiempo: number): Estado {
    const tiempoDeCancion = tiempo - duracionDe(cuenta);
    if (tiempoDeCancion < 0) {
      return { punto, cuenta: { ...cuenta, pulsos: cuenta.pulsos - tiempo / cuenta.segundosPorPulso } };
    }

    const destino = punto + tiempoDeCancion;
    if (trozo === null || punto >= trozo.hasta || destino < trozo.hasta) {
      return { punto: Math.min(destino, duracion), cuenta: SIN_CUENTA };
    }

    const vuelta = empezarEn(trozo.desde);
    const duracionDeVuelta = duracionDe(vuelta.cuenta) + trozo.hasta - trozo.desde;
    return avanzar(vuelta, (destino - trozo.hasta) % duracionDeVuelta);
  }

  function estado(hora = ahora()): Estado {
    return horaDePartida === null ? partida : avanzar(partida, (hora - horaDePartida) * velocidad);
  }

  function enMarcha(): boolean {
    return horaDePartida !== null && estado().punto < duracion;
  }

  /** Toma el estado actual como nueva partida, para que el cambio que venga después no mueva la canción. */
  function fijarPartida(): void {
    const hora = ahora();
    partida = estado(hora);
    if (horaDePartida !== null) horaDePartida = partida.punto < duracion ? hora : null;
  }

  function saltar(segundo: number): void {
    fijarPartida();
    partida = partida.cuenta.pulsos > 0 ? empezarEn(segundo) : { punto: segundo, cuenta: SIN_CUENTA };
  }

  return {
    segundo: () => estado().punto,
    enMarcha,
    cuenta: () => Math.ceil(estado().cuenta.pulsos) || null,
    trozo: () => trozo,
    reproducir() {
      if (enMarcha()) return;
      const { punto } = estado();
      partida = empezarEn(punto < duracion ? punto : (trozo?.desde ?? 0));
      horaDePartida = ahora();
    },
    pausar() {
      partida = { punto: estado().punto, cuenta: SIN_CUENTA };
      horaDePartida = null;
    },
    saltar,
    volverAlPrincipio: () => saltar(0),
    marcarTrozo(desde, hasta) {
      if (desde === hasta) return;
      fijarPartida();
      trozo = { desde, hasta };
      if (partida.punto < desde || partida.punto >= hasta) saltar(desde);
    },
    quitarTrozo() {
      fijarPartida();
      trozo = null;
    },
    cambiarVelocidad(nueva) {
      fijarPartida();
      velocidad = nueva;
    },
    activarCuenta(activa) {
      fijarPartida();
      cuentaActiva = activa;
    },
  };
}
