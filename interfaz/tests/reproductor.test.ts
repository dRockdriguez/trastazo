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
