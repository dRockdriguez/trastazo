import { beforeEach, describe, expect, it } from 'vitest';
import { crearReproductor } from '../src/reproductor';

// Lo que dura repeticiones.gp: 12 compases tocados en 4/4 a 120.
const DURACION = 24;

// La hora la mueve el test, en segundos. No empieza en 0, como tampoco lo hace la del navegador.
let hora: number;
let reproductor: ReturnType<typeof crearReproductor>;

beforeEach(() => {
  hora = 1000;
  reproductor = crearReproductor(() => hora, DURACION);
});

function pasan(segundos: number): void {
  hora += segundos;
}

function estado() {
  return { segundo: reproductor.segundo(), enMarcha: reproductor.enMarcha() };
}

describe('Reproducir y pausar', () => {
  it('empieza en el segundo 0 y en pausa, aunque pase el tiempo', () => {
    expect(estado()).toEqual({ segundo: 0, enMarcha: false });

    pasan(5);

    expect(estado()).toEqual({ segundo: 0, enMarcha: false });
  });

  it('al reproducir avanza con la hora', () => {
    pasan(5);
    reproductor.reproducir();
    expect(estado()).toEqual({ segundo: 0, enMarcha: true });

    pasan(2);
    expect(estado()).toEqual({ segundo: 2, enMarcha: true });

    pasan(1.5);
    expect(estado()).toEqual({ segundo: 3.5, enMarcha: true });
  });

  it('Pausar y seguir: pausa en 3, espera 10 segundos sin moverse y un segundo después de seguir está en 4', () => {
    reproductor.reproducir();
    pasan(3);
    reproductor.pausar();
    expect(estado()).toEqual({ segundo: 3, enMarcha: false });

    pasan(10);
    expect(estado()).toEqual({ segundo: 3, enMarcha: false });

    reproductor.reproducir();
    expect(estado()).toEqual({ segundo: 3, enMarcha: true });

    pasan(1);
    expect(estado()).toEqual({ segundo: 4, enMarcha: true });
  });

  it('reproducir dos veces no cambia nada', () => {
    reproductor.reproducir();
    pasan(3);
    reproductor.reproducir();
    expect(estado()).toEqual({ segundo: 3, enMarcha: true });

    pasan(1);
    expect(estado()).toEqual({ segundo: 4, enMarcha: true });
  });

  it('pausar dos veces no cambia nada', () => {
    reproductor.reproducir();
    pasan(3);
    reproductor.pausar();
    pasan(2);
    reproductor.pausar();

    expect(estado()).toEqual({ segundo: 3, enMarcha: false });
  });
});

describe('Volver al principio', () => {
  it('Volver desde la mitad: en pausa en el segundo 9, queda en 0 y en pausa', () => {
    reproductor.reproducir();
    pasan(9);
    reproductor.pausar();
    reproductor.volverAlPrincipio();
    expect(estado()).toEqual({ segundo: 0, enMarcha: false });

    pasan(5);
    expect(estado()).toEqual({ segundo: 0, enMarcha: false });
  });

  it('en marcha, sigue en marcha desde 0', () => {
    reproductor.reproducir();
    pasan(9);
    reproductor.volverAlPrincipio();
    expect(estado()).toEqual({ segundo: 0, enMarcha: true });

    pasan(2);
    expect(estado()).toEqual({ segundo: 2, enMarcha: true });
  });
});

describe('Pararse al final', () => {
  it('Final de la canción: pasan 30 segundos de una de 24 y está parada en el segundo 24', () => {
    reproductor.reproducir();
    pasan(30);

    expect(reproductor.enMarcha()).toBe(false);
    expect(reproductor.segundo()).toBe(24);
  });

  it('se para justo al llegar al segundo 24', () => {
    reproductor.reproducir();
    pasan(23.5);
    expect(estado()).toEqual({ segundo: 23.5, enMarcha: true });

    pasan(0.5);
    expect(estado()).toEqual({ segundo: 24, enMarcha: false });
  });

  it('reproducir después del final empieza en 0', () => {
    reproductor.reproducir();
    pasan(30);
    reproductor.reproducir();
    expect(estado()).toEqual({ segundo: 0, enMarcha: true });

    pasan(1);
    expect(estado()).toEqual({ segundo: 1, enMarcha: true });
  });
});

/** Deja la canción en pausa en ese segundo, solo con reproducir y pausar. */
function enPausaEn(segundo: number): void {
  reproductor.reproducir();
  pasan(segundo);
  reproductor.pausar();
}

/** Deja la canción en marcha en ese segundo, solo con reproducir. */
function enMarchaEn(segundo: number): void {
  reproductor.reproducir();
  pasan(segundo);
}

describe('Saltar a un compás', () => {
  it('Saltar en pausa: del segundo 1 al 6, y sigue en pausa', () => {
    enPausaEn(1);
    reproductor.saltar(6);
    expect(estado()).toEqual({ segundo: 6, enMarcha: false });

    pasan(5);
    expect(estado()).toEqual({ segundo: 6, enMarcha: false });
  });

  it('Saltar en marcha: del segundo 1 al 6, y un segundo después está en 7 y en marcha', () => {
    enMarchaEn(1);
    reproductor.saltar(6);
    expect(estado()).toEqual({ segundo: 6, enMarcha: true });

    pasan(1);
    expect(estado()).toEqual({ segundo: 7, enMarcha: true });
  });

  it('saltar con la canción terminada la deja parada en el punto nuevo', () => {
    enMarchaEn(30);
    reproductor.saltar(6);
    pasan(1);

    expect(estado()).toEqual({ segundo: 6, enMarcha: false });
  });
});

describe('Repetir un trozo', () => {
  // 8 compases en 4/4 a 120.
  beforeEach(() => {
    reproductor = crearReproductor(() => hora, 16);
  });

  it('recién creado no hay ningún trozo', () => {
    expect(reproductor.trozo()).toBeNull();
  });

  it('Del compás 5 al 3: desde el segundo 4, 7 segundos después está en 5 y en marcha', () => {
    reproductor.marcarTrozo(4, 10);
    reproductor.reproducir();
    pasan(7);

    expect(estado()).toEqual({ segundo: 5, enMarcha: true });
    expect(reproductor.trozo()).toEqual({ desde: 4, hasta: 10 });
  });

  it('vuelve al principio justo al llegar al final', () => {
    reproductor.marcarTrozo(4, 10);
    reproductor.reproducir();
    pasan(5.5);
    expect(estado()).toEqual({ segundo: 9.5, enMarcha: true });

    pasan(0.5);
    expect(estado()).toEqual({ segundo: 4, enMarcha: true });
  });

  it('acierta el punto tras varias vueltas sin consultar', () => {
    reproductor.marcarTrozo(4, 10);
    reproductor.reproducir();
    pasan(3 * 6 + 1);

    expect(estado()).toEqual({ segundo: 5, enMarcha: true });
  });

  it('al pausar tras varias vueltas se queda en el punto y sigue desde él', () => {
    reproductor.marcarTrozo(4, 10);
    reproductor.reproducir();
    pasan(3 * 6 + 1);
    reproductor.pausar();
    pasan(10);
    expect(estado()).toEqual({ segundo: 5, enMarcha: false });

    reproductor.reproducir();
    pasan(6);
    expect(estado()).toEqual({ segundo: 5, enMarcha: true });
  });

  it('si se reproduce desde antes del trozo, entra en él y lo repite', () => {
    reproductor.marcarTrozo(4, 10);
    reproductor.saltar(1);
    reproductor.reproducir();
    pasan(10);

    expect(estado()).toEqual({ segundo: 5, enMarcha: true });
  });

  it('Trozo hasta el último compás: desde el segundo 12, 5 segundos después está en 13 y en marcha', () => {
    reproductor.marcarTrozo(12, 16);
    reproductor.reproducir();
    pasan(4);
    expect(estado()).toEqual({ segundo: 12, enMarcha: true });

    pasan(1);
    expect(estado()).toEqual({ segundo: 13, enMarcha: true });
  });

  it('Marcar con la canción fuera, en pausa: va al principio del trozo y sigue en pausa', () => {
    enPausaEn(1);
    reproductor.marcarTrozo(4, 10);
    pasan(1);

    expect(estado()).toEqual({ segundo: 4, enMarcha: false });
  });

  it('Marcar con la canción fuera, en marcha: va al principio del trozo y sigue en marcha', () => {
    enMarchaEn(1);
    reproductor.marcarTrozo(4, 10);
    expect(estado()).toEqual({ segundo: 4, enMarcha: true });

    pasan(1);
    expect(estado()).toEqual({ segundo: 5, enMarcha: true });
  });

  it('el final del trozo ya está fuera de él', () => {
    enPausaEn(10);
    reproductor.marcarTrozo(4, 10);

    expect(estado()).toEqual({ segundo: 4, enMarcha: false });
  });

  it('marcar con la canción terminada la deja parada al principio del trozo', () => {
    enMarchaEn(20);
    reproductor.marcarTrozo(4, 10);
    pasan(1);

    expect(estado()).toEqual({ segundo: 4, enMarcha: false });
  });

  it.each([true, false])('Marcar con la canción dentro no la mueve del segundo 5 (en marcha: %s)', (enMarcha) => {
    if (enMarcha) enMarchaEn(5);
    else enPausaEn(5);
    reproductor.marcarTrozo(4, 10);

    expect(estado()).toEqual({ segundo: 5, enMarcha });
    expect(reproductor.trozo()).toEqual({ desde: 4, hasta: 10 });
  });

  it('Saltar más allá del trozo: sigue hasta pararse en 16 y el trozo sigue marcado', () => {
    reproductor.marcarTrozo(4, 10);
    reproductor.reproducir();
    pasan(1);
    reproductor.saltar(12);
    pasan(3);
    expect(estado()).toEqual({ segundo: 15, enMarcha: true });

    pasan(5);
    expect(estado()).toEqual({ segundo: 16, enMarcha: false });
    expect(reproductor.trozo()).toEqual({ desde: 4, hasta: 10 });
  });

  it('un trozo de duración 0 se ignora', () => {
    enPausaEn(1);
    reproductor.marcarTrozo(6, 6);
    expect(reproductor.trozo()).toBeNull();
    expect(estado()).toEqual({ segundo: 1, enMarcha: false });

    reproductor.reproducir();
    pasan(7);
    expect(estado()).toEqual({ segundo: 8, enMarcha: true });
  });

  it('un trozo de duración 0 no quita el que ya había', () => {
    reproductor.marcarTrozo(4, 10);
    reproductor.marcarTrozo(12, 12);

    expect(reproductor.trozo()).toEqual({ desde: 4, hasta: 10 });
    expect(estado()).toEqual({ segundo: 4, enMarcha: false });
  });
});

describe('Quitar la repetición', () => {
  beforeEach(() => {
    reproductor = crearReproductor(() => hora, 16);
  });

  it('Quitar el trozo: en marcha en el segundo 9, no se mueve y 2 segundos después está en 11', () => {
    reproductor.marcarTrozo(4, 10);
    reproductor.reproducir();
    pasan(5);
    reproductor.quitarTrozo();
    expect(estado()).toEqual({ segundo: 9, enMarcha: true });
    expect(reproductor.trozo()).toBeNull();

    pasan(2);
    expect(estado()).toEqual({ segundo: 11, enMarcha: true });
  });

  it('quitarlo tras varias vueltas tampoco mueve la canción', () => {
    reproductor.marcarTrozo(4, 10);
    reproductor.reproducir();
    pasan(3 * 6 + 1);
    reproductor.quitarTrozo();

    expect(estado()).toEqual({ segundo: 5, enMarcha: true });
  });

  it('en pausa no mueve la canción', () => {
    enPausaEn(5);
    reproductor.marcarTrozo(4, 10);
    reproductor.quitarTrozo();

    expect(estado()).toEqual({ segundo: 5, enMarcha: false });
    expect(reproductor.trozo()).toBeNull();
  });
});

describe('Controles con un trozo marcado', () => {
  beforeEach(() => {
    reproductor = crearReproductor(() => hora, 16);
  });

  it('Volver con un trozo marcado: en pausa en el segundo 9, va a 0 y conserva el trozo', () => {
    enPausaEn(9);
    reproductor.marcarTrozo(4, 10);
    reproductor.volverAlPrincipio();

    expect(estado()).toEqual({ segundo: 0, enMarcha: false });
    expect(reproductor.trozo()).toEqual({ desde: 4, hasta: 10 });
  });

  it('volver en marcha va a 0, sigue en marcha y después repite el trozo', () => {
    enMarchaEn(9);
    reproductor.marcarTrozo(4, 10);
    reproductor.volverAlPrincipio();
    expect(estado()).toEqual({ segundo: 0, enMarcha: true });

    pasan(11);
    expect(estado()).toEqual({ segundo: 5, enMarcha: true });
  });

  it('Reproducir otra vez con un trozo: terminada la canción, empieza en el segundo 4', () => {
    reproductor.marcarTrozo(4, 10);
    reproductor.saltar(12);
    enMarchaEn(10);
    expect(estado()).toEqual({ segundo: 16, enMarcha: false });

    reproductor.reproducir();
    expect(estado()).toEqual({ segundo: 4, enMarcha: true });

    pasan(7);
    expect(estado()).toEqual({ segundo: 5, enMarcha: true });
  });

  it('Reproducir otra vez: terminada la canción y quitado el trozo, empieza en 0', () => {
    reproductor.marcarTrozo(4, 10);
    reproductor.saltar(12);
    enMarchaEn(10);
    reproductor.quitarTrozo();
    reproductor.reproducir();

    expect(estado()).toEqual({ segundo: 0, enMarcha: true });
  });
});

describe('Cambiar la velocidad', () => {
  beforeEach(() => {
    reproductor = crearReproductor(() => hora, 16);
  });

  it('Compás al 50 %: el compás 2, en el segundo 2, empieza a los 4 segundos', () => {
    reproductor.cambiarVelocidad(0.5);
    reproductor.reproducir();
    pasan(3);
    expect(estado()).toEqual({ segundo: 1.5, enMarcha: true });

    pasan(1);
    expect(estado()).toEqual({ segundo: 2, enMarcha: true });
  });

  it('Cambiar en marcha: sigue en el segundo 3 y 2 segundos después está en 4', () => {
    enMarchaEn(3);
    reproductor.cambiarVelocidad(0.5);
    expect(estado()).toEqual({ segundo: 3, enMarcha: true });

    pasan(2);
    expect(estado()).toEqual({ segundo: 4, enMarcha: true });
  });

  it('volver al 100 % en marcha tampoco mueve la canción', () => {
    reproductor.cambiarVelocidad(0.5);
    enMarchaEn(6);
    reproductor.cambiarVelocidad(1);
    expect(estado()).toEqual({ segundo: 3, enMarcha: true });

    pasan(2);
    expect(estado()).toEqual({ segundo: 5, enMarcha: true });
  });

  it('cambiar en pausa no mueve la canción, y al seguir va a la velocidad nueva', () => {
    enPausaEn(3);
    reproductor.cambiarVelocidad(0.5);
    pasan(10);
    expect(estado()).toEqual({ segundo: 3, enMarcha: false });

    reproductor.reproducir();
    pasan(2);
    expect(estado()).toEqual({ segundo: 4, enMarcha: true });
  });

  it('al 50 % una canción de 16 segundos se para a los 32', () => {
    reproductor.cambiarVelocidad(0.5);
    reproductor.reproducir();
    pasan(31);
    expect(estado()).toEqual({ segundo: 15.5, enMarcha: true });

    pasan(5);
    expect(estado()).toEqual({ segundo: 16, enMarcha: false });
  });

  it('las vueltas del trozo van a la velocidad elegida', () => {
    reproductor.cambiarVelocidad(0.5);
    reproductor.marcarTrozo(4, 10);
    reproductor.reproducir();
    pasan(11);
    expect(estado()).toEqual({ segundo: 9.5, enMarcha: true });

    pasan(3);
    expect(estado()).toEqual({ segundo: 5, enMarcha: true });

    pasan(2 * 12);
    expect(estado()).toEqual({ segundo: 5, enMarcha: true });
  });

  it('cambiarla tras varias vueltas del trozo no mueve la canción', () => {
    reproductor.marcarTrozo(4, 10);
    reproductor.reproducir();
    pasan(3 * 6 + 1);
    reproductor.cambiarVelocidad(0.5);
    expect(estado()).toEqual({ segundo: 5, enMarcha: true });

    pasan(12);
    expect(estado()).toEqual({ segundo: 5, enMarcha: true });
  });
});

describe('Cuenta atrás', () => {
  // A 120: en 4/4 hasta el segundo 12 y en 6/8 desde ahí.
  const cuentaEn = (segundo: number) =>
    segundo < 12 ? { pulsos: 4, segundosPorPulso: 0.5 } : { pulsos: 6, segundosPorPulso: 0.25 };

  beforeEach(() => {
    reproductor = crearReproductor(() => hora, 16, cuentaEn);
    reproductor.activarCuenta(true);
  });

  function estadoConCuenta() {
    return { ...estado(), cuenta: reproductor.cuenta() };
  }

  it('recién creado no cuenta', () => {
    reproductor = crearReproductor(() => hora, 16, cuentaEn);
    reproductor.reproducir();
    expect(estadoConCuenta()).toEqual({ segundo: 0, enMarcha: true, cuenta: null });

    pasan(1);
    expect(estadoConCuenta()).toEqual({ segundo: 1, enMarcha: true, cuenta: null });
  });

  it('activarla en pausa no muestra nada hasta reproducir', () => {
    pasan(5);

    expect(estadoConCuenta()).toEqual({ segundo: 0, enMarcha: false, cuenta: null });
  });

  it('Empezar un 4/4: 4, 3, 2 y 1, medio segundo cada uno, quieta en 0, y a los 3 segundos está en 1', () => {
    reproductor.reproducir();
    for (const numero of [4, 3, 2, 1]) {
      expect(estadoConCuenta()).toEqual({ segundo: 0, enMarcha: true, cuenta: numero });
      pasan(0.25);
      expect(estadoConCuenta()).toEqual({ segundo: 0, enMarcha: true, cuenta: numero });
      pasan(0.25);
    }
    expect(estadoConCuenta()).toEqual({ segundo: 0, enMarcha: true, cuenta: null });

    pasan(1);
    expect(estadoConCuenta()).toEqual({ segundo: 1, enMarcha: true, cuenta: null });
  });

  it('reproducir otra vez durante la cuenta no la empieza de nuevo', () => {
    reproductor.reproducir();
    pasan(1);
    reproductor.reproducir();

    expect(estadoConCuenta()).toEqual({ segundo: 0, enMarcha: true, cuenta: 2 });
  });

  it('Seguir con cuenta atrás: 2 segundos quieta en 3 y a los 3 segundos está en 4', () => {
    reproductor.saltar(3);
    reproductor.reproducir();
    expect(estadoConCuenta()).toEqual({ segundo: 3, enMarcha: true, cuenta: 4 });

    pasan(1.75);
    expect(estadoConCuenta()).toEqual({ segundo: 3, enMarcha: true, cuenta: 1 });

    pasan(1.25);
    expect(estadoConCuenta()).toEqual({ segundo: 4, enMarcha: true, cuenta: null });
  });

  it('Compás de 6/8: cuenta de 6 a 1, 0,25 segundos cada número, y dura 1,5', () => {
    reproductor.saltar(12);
    reproductor.reproducir();
    for (const numero of [6, 5, 4, 3, 2, 1]) {
      expect(estadoConCuenta()).toEqual({ segundo: 12, enMarcha: true, cuenta: numero });
      pasan(0.25);
    }
    expect(estadoConCuenta()).toEqual({ segundo: 12, enMarcha: true, cuenta: null });

    pasan(1);
    expect(estadoConCuenta()).toEqual({ segundo: 13, enMarcha: true, cuenta: null });
  });

  it.each([
    { velocidad: 1, dura: 2.667 },
    { velocidad: 0.5, dura: 5.333 },
  ])('Tempo y velocidad: a 90 y velocidad $velocidad, la cuenta dura $dura segundos', ({ velocidad, dura }) => {
    reproductor = crearReproductor(() => hora, 16, () => ({ pulsos: 4, segundosPorPulso: 60 / 90 }));
    reproductor.activarCuenta(true);
    reproductor.cambiarVelocidad(velocidad);
    reproductor.saltar(4);
    reproductor.reproducir();
    pasan(dura - 0.01);
    expect(estadoConCuenta()).toEqual({ segundo: 4, enMarcha: true, cuenta: 1 });

    pasan(0.02);
    expect(reproductor.cuenta()).toBeNull();
    expect(reproductor.segundo()).toBeCloseTo(4 + 0.01 * velocidad, 2);
  });

  it('cambiar la velocidad durante la cuenta afecta a lo que queda de ella', () => {
    reproductor.reproducir();
    pasan(1);
    reproductor.cambiarVelocidad(0.5);
    expect(estadoConCuenta()).toEqual({ segundo: 0, enMarcha: true, cuenta: 2 });

    pasan(1);
    expect(estadoConCuenta()).toEqual({ segundo: 0, enMarcha: true, cuenta: 1 });

    pasan(1);
    expect(estadoConCuenta()).toEqual({ segundo: 0, enMarcha: true, cuenta: null });

    pasan(2);
    expect(estadoConCuenta()).toEqual({ segundo: 1, enMarcha: true, cuenta: null });
  });

  it('Pausar durante la cuenta: desaparece, queda en 5 y al reproducir empieza en 4', () => {
    reproductor.saltar(5);
    reproductor.reproducir();
    pasan(1);
    expect(reproductor.cuenta()).toBe(2);

    reproductor.pausar();
    pasan(10);
    expect(estadoConCuenta()).toEqual({ segundo: 5, enMarcha: false, cuenta: null });

    reproductor.reproducir();
    expect(estadoConCuenta()).toEqual({ segundo: 5, enMarcha: true, cuenta: 4 });
  });

  it('Reproducir sin cuenta: desactivada, un segundo después está en 1', () => {
    reproductor.activarCuenta(false);
    reproductor.reproducir();
    expect(estadoConCuenta()).toEqual({ segundo: 0, enMarcha: true, cuenta: null });

    pasan(1);
    expect(estadoConCuenta()).toEqual({ segundo: 1, enMarcha: true, cuenta: null });
  });

  it('al reproducir la canción terminada cuenta en el punto donde empieza', () => {
    reproductor.marcarTrozo(4, 10);
    reproductor.saltar(14);
    reproductor.reproducir();
    pasan(10);
    expect(estadoConCuenta()).toEqual({ segundo: 16, enMarcha: false, cuenta: null });

    reproductor.reproducir();
    expect(estadoConCuenta()).toEqual({ segundo: 4, enMarcha: true, cuenta: 4 });
  });

  describe('en las vueltas del trozo', () => {
    /** Reproduce el trozo del segundo 4 al 10 y llega a su final: 2 segundos de cuenta y 6 de canción. */
    function hastaElFinalDelTrozo(): void {
      reproductor.marcarTrozo(4, 10);
      reproductor.reproducir();
      pasan(2 + 6);
    }

    it('Vuelta del trozo: 4, 3, 2 y 1 quieta en 4, y 3 segundos después del final está en 5', () => {
      hastaElFinalDelTrozo();
      for (const numero of [4, 3, 2, 1]) {
        expect(estadoConCuenta()).toEqual({ segundo: 4, enMarcha: true, cuenta: numero });
        pasan(0.5);
      }
      expect(estadoConCuenta()).toEqual({ segundo: 4, enMarcha: true, cuenta: null });

      pasan(1);
      expect(estadoConCuenta()).toEqual({ segundo: 5, enMarcha: true, cuenta: null });
    });

    it('acierta la cuenta y el punto tras varias vueltas sin consultar', () => {
      hastaElFinalDelTrozo();
      pasan(3 * 8 + 1);
      expect(estadoConCuenta()).toEqual({ segundo: 4, enMarcha: true, cuenta: 2 });

      pasan(3 * 8 + 2);
      expect(estadoConCuenta()).toEqual({ segundo: 5, enMarcha: true, cuenta: null });
    });

    it('la vuelta cuenta con el compás del principio del trozo, no con el del punto de partida', () => {
      reproductor.marcarTrozo(12, 16);
      reproductor.saltar(10);
      reproductor.reproducir();
      expect(reproductor.cuenta()).toBe(4);

      pasan(2 + 6);
      expect(estadoConCuenta()).toEqual({ segundo: 12, enMarcha: true, cuenta: 6 });

      pasan(1.5);
      expect(estadoConCuenta()).toEqual({ segundo: 12, enMarcha: true, cuenta: null });
    });

    it('al 50 % la cuenta de la vuelta dura el doble', () => {
      reproductor.cambiarVelocidad(0.5);
      reproductor.marcarTrozo(4, 10);
      reproductor.reproducir();
      pasan(4 + 12);
      expect(estadoConCuenta()).toEqual({ segundo: 4, enMarcha: true, cuenta: 4 });

      pasan(3.5);
      expect(estadoConCuenta()).toEqual({ segundo: 4, enMarcha: true, cuenta: 1 });

      pasan(2.5);
      expect(estadoConCuenta()).toEqual({ segundo: 5, enMarcha: true, cuenta: null });
    });

    it('quitar el trozo no corta la cuenta ya empezada, y después la canción sigue más allá', () => {
      hastaElFinalDelTrozo();
      pasan(0.5);
      reproductor.quitarTrozo();
      expect(estadoConCuenta()).toEqual({ segundo: 4, enMarcha: true, cuenta: 3 });

      pasan(1.5);
      expect(estadoConCuenta()).toEqual({ segundo: 4, enMarcha: true, cuenta: null });

      pasan(7);
      expect(estadoConCuenta()).toEqual({ segundo: 11, enMarcha: true, cuenta: null });
    });

    it('desactivar la cuenta no corta la ya empezada, pero la vuelta siguiente no cuenta', () => {
      hastaElFinalDelTrozo();
      pasan(0.5);
      reproductor.activarCuenta(false);
      expect(estadoConCuenta()).toEqual({ segundo: 4, enMarcha: true, cuenta: 3 });

      pasan(1.5 + 6);
      expect(estadoConCuenta()).toEqual({ segundo: 4, enMarcha: true, cuenta: null });

      pasan(1);
      expect(estadoConCuenta()).toEqual({ segundo: 5, enMarcha: true, cuenta: null });
    });
  });

  describe('con la canción ya en marcha', () => {
    /** Deja la canción en marcha en el segundo 1, con la cuenta ya terminada. */
    beforeEach(() => {
      reproductor.reproducir();
      pasan(2 + 1);
    });

    it('Saltar en marcha: no hay cuenta y un segundo después está en 7', () => {
      reproductor.saltar(6);
      expect(estadoConCuenta()).toEqual({ segundo: 6, enMarcha: true, cuenta: null });

      pasan(1);
      expect(estadoConCuenta()).toEqual({ segundo: 7, enMarcha: true, cuenta: null });
    });

    it('volver al principio no cuenta', () => {
      reproductor.volverAlPrincipio();
      expect(estadoConCuenta()).toEqual({ segundo: 0, enMarcha: true, cuenta: null });

      pasan(1);
      expect(estadoConCuenta()).toEqual({ segundo: 1, enMarcha: true, cuenta: null });
    });

    it('marcar un trozo con la canción fuera no cuenta hasta la primera vuelta', () => {
      reproductor.marcarTrozo(4, 10);
      expect(estadoConCuenta()).toEqual({ segundo: 4, enMarcha: true, cuenta: null });

      pasan(5);
      expect(estadoConCuenta()).toEqual({ segundo: 9, enMarcha: true, cuenta: null });

      pasan(1);
      expect(estadoConCuenta()).toEqual({ segundo: 4, enMarcha: true, cuenta: 4 });
    });

    it('activar la cuenta no para la canción', () => {
      reproductor.activarCuenta(false);
      reproductor.activarCuenta(true);
      expect(estadoConCuenta()).toEqual({ segundo: 1, enMarcha: true, cuenta: null });

      pasan(1);
      expect(estadoConCuenta()).toEqual({ segundo: 2, enMarcha: true, cuenta: null });
    });
  });

  describe('órdenes durante la cuenta', () => {
    it('saltar la empieza de nuevo en el punto nuevo, con su compás', () => {
      reproductor.reproducir();
      pasan(1);
      reproductor.saltar(12);
      expect(estadoConCuenta()).toEqual({ segundo: 12, enMarcha: true, cuenta: 6 });

      pasan(1.5);
      expect(estadoConCuenta()).toEqual({ segundo: 12, enMarcha: true, cuenta: null });
    });

    it('volver al principio la empieza de nuevo en 0, con su compás', () => {
      reproductor.saltar(12);
      reproductor.reproducir();
      pasan(1);
      reproductor.volverAlPrincipio();
      expect(estadoConCuenta()).toEqual({ segundo: 0, enMarcha: true, cuenta: 4 });

      pasan(2);
      expect(estadoConCuenta()).toEqual({ segundo: 0, enMarcha: true, cuenta: null });
    });

    it('desactivar la cuenta no corta la ya empezada', () => {
      reproductor.reproducir();
      pasan(0.5);
      reproductor.activarCuenta(false);
      expect(estadoConCuenta()).toEqual({ segundo: 0, enMarcha: true, cuenta: 3 });

      pasan(2.5);
      expect(estadoConCuenta()).toEqual({ segundo: 1, enMarcha: true, cuenta: null });
    });
  });
});
