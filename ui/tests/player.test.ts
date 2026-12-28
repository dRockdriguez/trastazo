import { beforeEach, describe, expect, it } from 'vitest';
import { createPlayer } from '../src/player';

// Lo que dura repeticiones.gp: 12 compases tocados en 4/4 a 120.
const DURATION = 24;

// La hora la mueve el test, en segundos. No empieza en 0, como tampoco lo hace la del navegador.
let clock: number;
let player: ReturnType<typeof createPlayer>;

beforeEach(() => {
  clock = 1000;
  player = createPlayer(() => clock, DURATION);
});

function elapse(secondCount: number): void {
  clock += secondCount;
}

function state() {
  return { seconds: player.seconds(), isPlaying: player.isPlaying() };
}

describe('Reproducir y pausar', () => {
  it('empieza en el segundo 0 y en pausa, aunque pase el tiempo', () => {
    expect(state()).toEqual({ seconds: 0, isPlaying: false });

    elapse(5);

    expect(state()).toEqual({ seconds: 0, isPlaying: false });
  });

  it('al reproducir avanza con la hora', () => {
    elapse(5);
    player.play();
    expect(state()).toEqual({ seconds: 0, isPlaying: true });

    elapse(2);
    expect(state()).toEqual({ seconds: 2, isPlaying: true });

    elapse(1.5);
    expect(state()).toEqual({ seconds: 3.5, isPlaying: true });
  });

  it('Pausar y seguir: pausa en 3, espera 10 segundos sin moverse y un segundo después de seguir está en 4', () => {
    player.play();
    elapse(3);
    player.pause();
    expect(state()).toEqual({ seconds: 3, isPlaying: false });

    elapse(10);
    expect(state()).toEqual({ seconds: 3, isPlaying: false });

    player.play();
    expect(state()).toEqual({ seconds: 3, isPlaying: true });

    elapse(1);
    expect(state()).toEqual({ seconds: 4, isPlaying: true });
  });

  it('reproducir dos veces no cambia nada', () => {
    player.play();
    elapse(3);
    player.play();
    expect(state()).toEqual({ seconds: 3, isPlaying: true });

    elapse(1);
    expect(state()).toEqual({ seconds: 4, isPlaying: true });
  });

  it('pausar dos veces no cambia nada', () => {
    player.play();
    elapse(3);
    player.pause();
    elapse(2);
    player.pause();

    expect(state()).toEqual({ seconds: 3, isPlaying: false });
  });
});

describe('Volver al principio', () => {
  it('Volver desde la mitad: en pausa en el segundo 9, queda en 0 y en pausa', () => {
    player.play();
    elapse(9);
    player.pause();
    player.restart();
    expect(state()).toEqual({ seconds: 0, isPlaying: false });

    elapse(5);
    expect(state()).toEqual({ seconds: 0, isPlaying: false });
  });

  it('en marcha, sigue en marcha desde 0', () => {
    player.play();
    elapse(9);
    player.restart();
    expect(state()).toEqual({ seconds: 0, isPlaying: true });

    elapse(2);
    expect(state()).toEqual({ seconds: 2, isPlaying: true });
  });
});

describe('Pararse al final', () => {
  it('Final de la canción: pasan 30 segundos de una de 24 y está parada en el segundo 24', () => {
    player.play();
    elapse(30);

    expect(player.isPlaying()).toBe(false);
    expect(player.seconds()).toBe(24);
  });

  it('se para justo al llegar al segundo 24', () => {
    player.play();
    elapse(23.5);
    expect(state()).toEqual({ seconds: 23.5, isPlaying: true });

    elapse(0.5);
    expect(state()).toEqual({ seconds: 24, isPlaying: false });
  });

  it('reproducir después del final empieza en 0', () => {
    player.play();
    elapse(30);
    player.play();
    expect(state()).toEqual({ seconds: 0, isPlaying: true });

    elapse(1);
    expect(state()).toEqual({ seconds: 1, isPlaying: true });
  });
});

/** Deja la canción en pausa en ese segundo, solo con reproducir y pausar. */
function pausedAt(seconds: number): void {
  player.play();
  elapse(seconds);
  player.pause();
}

/** Deja la canción en marcha en ese segundo, solo con reproducir. */
function playingAt(seconds: number): void {
  player.play();
  elapse(seconds);
}

describe('Saltar a un compás', () => {
  it('Saltar en pausa: del segundo 1 al 6, y sigue en pausa', () => {
    pausedAt(1);
    player.seek(6);
    expect(state()).toEqual({ seconds: 6, isPlaying: false });

    elapse(5);
    expect(state()).toEqual({ seconds: 6, isPlaying: false });
  });

  it('Saltar en marcha: del segundo 1 al 6, y un segundo después está en 7 y en marcha', () => {
    playingAt(1);
    player.seek(6);
    expect(state()).toEqual({ seconds: 6, isPlaying: true });

    elapse(1);
    expect(state()).toEqual({ seconds: 7, isPlaying: true });
  });

  it('saltar con la canción terminada la deja parada en el punto nuevo', () => {
    playingAt(30);
    player.seek(6);
    elapse(1);

    expect(state()).toEqual({ seconds: 6, isPlaying: false });
  });
});

describe('Repetir un trozo', () => {
  // 8 compases en 4/4 a 120.
  beforeEach(() => {
    player = createPlayer(() => clock, 16);
  });

  it('recién creado no hay ningún trozo', () => {
    expect(player.loop()).toBeNull();
  });

  it('Del compás 5 al 3: desde el segundo 4, 7 segundos después está en 5 y en marcha', () => {
    player.setLoop(4, 10);
    player.play();
    elapse(7);

    expect(state()).toEqual({ seconds: 5, isPlaying: true });
    expect(player.loop()).toEqual({ from: 4, to: 10 });
  });

  it('vuelve al principio justo al llegar al final', () => {
    player.setLoop(4, 10);
    player.play();
    elapse(5.5);
    expect(state()).toEqual({ seconds: 9.5, isPlaying: true });

    elapse(0.5);
    expect(state()).toEqual({ seconds: 4, isPlaying: true });
  });

  it('acierta el punto tras varias vueltas sin consultar', () => {
    player.setLoop(4, 10);
    player.play();
    elapse(3 * 6 + 1);

    expect(state()).toEqual({ seconds: 5, isPlaying: true });
  });

  it('al pausar tras varias vueltas se queda en el punto y sigue desde él', () => {
    player.setLoop(4, 10);
    player.play();
    elapse(3 * 6 + 1);
    player.pause();
    elapse(10);
    expect(state()).toEqual({ seconds: 5, isPlaying: false });

    player.play();
    elapse(6);
    expect(state()).toEqual({ seconds: 5, isPlaying: true });
  });

  it('si se reproduce desde antes del trozo, entra en él y lo repite', () => {
    player.setLoop(4, 10);
    player.seek(1);
    player.play();
    elapse(10);

    expect(state()).toEqual({ seconds: 5, isPlaying: true });
  });

  it('Trozo hasta el último compás: desde el segundo 12, 5 segundos después está en 13 y en marcha', () => {
    player.setLoop(12, 16);
    player.play();
    elapse(4);
    expect(state()).toEqual({ seconds: 12, isPlaying: true });

    elapse(1);
    expect(state()).toEqual({ seconds: 13, isPlaying: true });
  });

  it('Marcar con la canción fuera, en pausa: va al principio del trozo y sigue en pausa', () => {
    pausedAt(1);
    player.setLoop(4, 10);
    elapse(1);

    expect(state()).toEqual({ seconds: 4, isPlaying: false });
  });

  it('Marcar con la canción fuera, en marcha: va al principio del trozo y sigue en marcha', () => {
    playingAt(1);
    player.setLoop(4, 10);
    expect(state()).toEqual({ seconds: 4, isPlaying: true });

    elapse(1);
    expect(state()).toEqual({ seconds: 5, isPlaying: true });
  });

  it('el final del trozo ya está fuera de él', () => {
    pausedAt(10);
    player.setLoop(4, 10);

    expect(state()).toEqual({ seconds: 4, isPlaying: false });
  });

  it('marcar con la canción terminada la deja parada al principio del trozo', () => {
    playingAt(20);
    player.setLoop(4, 10);
    elapse(1);

    expect(state()).toEqual({ seconds: 4, isPlaying: false });
  });

  it.each([true, false])('Marcar con la canción dentro no la mueve del segundo 5 (en marcha: %s)', (isPlaying) => {
    if (isPlaying) playingAt(5);
    else pausedAt(5);
    player.setLoop(4, 10);

    expect(state()).toEqual({ seconds: 5, isPlaying });
    expect(player.loop()).toEqual({ from: 4, to: 10 });
  });

  it('Saltar más allá del trozo: sigue hasta pararse en 16 y el trozo sigue marcado', () => {
    player.setLoop(4, 10);
    player.play();
    elapse(1);
    player.seek(12);
    elapse(3);
    expect(state()).toEqual({ seconds: 15, isPlaying: true });

    elapse(5);
    expect(state()).toEqual({ seconds: 16, isPlaying: false });
    expect(player.loop()).toEqual({ from: 4, to: 10 });
  });

  it('un trozo de duración 0 se ignora', () => {
    pausedAt(1);
    player.setLoop(6, 6);
    expect(player.loop()).toBeNull();
    expect(state()).toEqual({ seconds: 1, isPlaying: false });

    player.play();
    elapse(7);
    expect(state()).toEqual({ seconds: 8, isPlaying: true });
  });

  it('un trozo de duración 0 no quita el que ya había', () => {
    player.setLoop(4, 10);
    player.setLoop(12, 12);

    expect(player.loop()).toEqual({ from: 4, to: 10 });
    expect(state()).toEqual({ seconds: 4, isPlaying: false });
  });
});

describe('Quitar la repetición', () => {
  beforeEach(() => {
    player = createPlayer(() => clock, 16);
  });

  it('Quitar el trozo: en marcha en el segundo 9, no se mueve y 2 segundos después está en 11', () => {
    player.setLoop(4, 10);
    player.play();
    elapse(5);
    player.clearLoop();
    expect(state()).toEqual({ seconds: 9, isPlaying: true });
    expect(player.loop()).toBeNull();

    elapse(2);
    expect(state()).toEqual({ seconds: 11, isPlaying: true });
  });

  it('quitarlo tras varias vueltas tampoco mueve la canción', () => {
    player.setLoop(4, 10);
    player.play();
    elapse(3 * 6 + 1);
    player.clearLoop();

    expect(state()).toEqual({ seconds: 5, isPlaying: true });
  });

  it('en pausa no mueve la canción', () => {
    pausedAt(5);
    player.setLoop(4, 10);
    player.clearLoop();

    expect(state()).toEqual({ seconds: 5, isPlaying: false });
    expect(player.loop()).toBeNull();
  });
});

describe('Controles con un trozo marcado', () => {
  beforeEach(() => {
    player = createPlayer(() => clock, 16);
  });

  it('Volver con un trozo marcado: en pausa en el segundo 9, va a 0 y conserva el trozo', () => {
    pausedAt(9);
    player.setLoop(4, 10);
    player.restart();

    expect(state()).toEqual({ seconds: 0, isPlaying: false });
    expect(player.loop()).toEqual({ from: 4, to: 10 });
  });

  it('volver en marcha va a 0, sigue en marcha y después repite el trozo', () => {
    playingAt(9);
    player.setLoop(4, 10);
    player.restart();
    expect(state()).toEqual({ seconds: 0, isPlaying: true });

    elapse(11);
    expect(state()).toEqual({ seconds: 5, isPlaying: true });
  });

  it('Reproducir otra vez con un trozo: terminada la canción, empieza en el segundo 4', () => {
    player.setLoop(4, 10);
    player.seek(12);
    playingAt(10);
    expect(state()).toEqual({ seconds: 16, isPlaying: false });

    player.play();
    expect(state()).toEqual({ seconds: 4, isPlaying: true });

    elapse(7);
    expect(state()).toEqual({ seconds: 5, isPlaying: true });
  });

  it('Reproducir otra vez: terminada la canción y quitado el trozo, empieza en 0', () => {
    player.setLoop(4, 10);
    player.seek(12);
    playingAt(10);
    player.clearLoop();
    player.play();

    expect(state()).toEqual({ seconds: 0, isPlaying: true });
  });
});

describe('Cambiar la velocidad', () => {
  beforeEach(() => {
    player = createPlayer(() => clock, 16);
  });

  it('Compás al 50 %: el compás 2, en el segundo 2, empieza a los 4 segundos', () => {
    player.setSpeed(0.5);
    player.play();
    elapse(3);
    expect(state()).toEqual({ seconds: 1.5, isPlaying: true });

    elapse(1);
    expect(state()).toEqual({ seconds: 2, isPlaying: true });
  });

  it('Cambiar en marcha: sigue en el segundo 3 y 2 segundos después está en 4', () => {
    playingAt(3);
    player.setSpeed(0.5);
    expect(state()).toEqual({ seconds: 3, isPlaying: true });

    elapse(2);
    expect(state()).toEqual({ seconds: 4, isPlaying: true });
  });

  it('volver al 100 % en marcha tampoco mueve la canción', () => {
    player.setSpeed(0.5);
    playingAt(6);
    player.setSpeed(1);
    expect(state()).toEqual({ seconds: 3, isPlaying: true });

    elapse(2);
    expect(state()).toEqual({ seconds: 5, isPlaying: true });
  });

  it('cambiar en pausa no mueve la canción, y al seguir va a la velocidad nueva', () => {
    pausedAt(3);
    player.setSpeed(0.5);
    elapse(10);
    expect(state()).toEqual({ seconds: 3, isPlaying: false });

    player.play();
    elapse(2);
    expect(state()).toEqual({ seconds: 4, isPlaying: true });
  });

  it('al 50 % una canción de 16 segundos se para a los 32', () => {
    player.setSpeed(0.5);
    player.play();
    elapse(31);
    expect(state()).toEqual({ seconds: 15.5, isPlaying: true });

    elapse(5);
    expect(state()).toEqual({ seconds: 16, isPlaying: false });
  });

  it('las vueltas del trozo van a la velocidad elegida', () => {
    player.setSpeed(0.5);
    player.setLoop(4, 10);
    player.play();
    elapse(11);
    expect(state()).toEqual({ seconds: 9.5, isPlaying: true });

    elapse(3);
    expect(state()).toEqual({ seconds: 5, isPlaying: true });

    elapse(2 * 12);
    expect(state()).toEqual({ seconds: 5, isPlaying: true });
  });

  it('cambiarla tras varias vueltas del trozo no mueve la canción', () => {
    player.setLoop(4, 10);
    player.play();
    elapse(3 * 6 + 1);
    player.setSpeed(0.5);
    expect(state()).toEqual({ seconds: 5, isPlaying: true });

    elapse(12);
    expect(state()).toEqual({ seconds: 5, isPlaying: true });
  });
});

describe('Cuenta atrás', () => {
  // A 120: en 4/4 hasta el segundo 12 y en 6/8 desde ahí.
  const countInAt = (seconds: number) =>
    seconds < 12 ? { beats: 4, secondsPerBeat: 0.5 } : { beats: 6, secondsPerBeat: 0.25 };

  beforeEach(() => {
    player = createPlayer(() => clock, 16, countInAt);
    player.setCountInEnabled(true);
  });

  function stateWithCountIn() {
    return { ...state(), countIn: player.countIn() };
  }

  it('recién creado no cuenta', () => {
    player = createPlayer(() => clock, 16, countInAt);
    player.play();
    expect(stateWithCountIn()).toEqual({ seconds: 0, isPlaying: true, countIn: null });

    elapse(1);
    expect(stateWithCountIn()).toEqual({ seconds: 1, isPlaying: true, countIn: null });
  });

  it('activarla en pausa no muestra nada hasta reproducir', () => {
    elapse(5);

    expect(stateWithCountIn()).toEqual({ seconds: 0, isPlaying: false, countIn: null });
  });

  it('Empezar un 4/4: 4, 3, 2 y 1, medio segundo cada uno, quieta en 0, y a los 3 segundos está en 1', () => {
    player.play();
    for (const number of [4, 3, 2, 1]) {
      expect(stateWithCountIn()).toEqual({ seconds: 0, isPlaying: true, countIn: number });
      elapse(0.25);
      expect(stateWithCountIn()).toEqual({ seconds: 0, isPlaying: true, countIn: number });
      elapse(0.25);
    }
    expect(stateWithCountIn()).toEqual({ seconds: 0, isPlaying: true, countIn: null });

    elapse(1);
    expect(stateWithCountIn()).toEqual({ seconds: 1, isPlaying: true, countIn: null });
  });

  it('reproducir otra vez durante la cuenta no la empieza de nuevo', () => {
    player.play();
    elapse(1);
    player.play();

    expect(stateWithCountIn()).toEqual({ seconds: 0, isPlaying: true, countIn: 2 });
  });

  it('Seguir con cuenta atrás: 2 segundos quieta en 3 y a los 3 segundos está en 4', () => {
    player.seek(3);
    player.play();
    expect(stateWithCountIn()).toEqual({ seconds: 3, isPlaying: true, countIn: 4 });

    elapse(1.75);
    expect(stateWithCountIn()).toEqual({ seconds: 3, isPlaying: true, countIn: 1 });

    elapse(1.25);
    expect(stateWithCountIn()).toEqual({ seconds: 4, isPlaying: true, countIn: null });
  });

  it('Compás de 6/8: cuenta de 6 a 1, 0,25 segundos cada número, y dura 1,5', () => {
    player.seek(12);
    player.play();
    for (const number of [6, 5, 4, 3, 2, 1]) {
      expect(stateWithCountIn()).toEqual({ seconds: 12, isPlaying: true, countIn: number });
      elapse(0.25);
    }
    expect(stateWithCountIn()).toEqual({ seconds: 12, isPlaying: true, countIn: null });

    elapse(1);
    expect(stateWithCountIn()).toEqual({ seconds: 13, isPlaying: true, countIn: null });
  });

  it.each([
    { speed: 1, lasts: 2.667 },
    { speed: 0.5, lasts: 5.333 },
  ])('Tempo y velocidad: a 90 y velocidad $speed, la cuenta dura $lasts segundos', ({ speed, lasts }) => {
    player = createPlayer(() => clock, 16, () => ({ beats: 4, secondsPerBeat: 60 / 90 }));
    player.setCountInEnabled(true);
    player.setSpeed(speed);
    player.seek(4);
    player.play();
    elapse(lasts - 0.01);
    expect(stateWithCountIn()).toEqual({ seconds: 4, isPlaying: true, countIn: 1 });

    elapse(0.02);
    expect(player.countIn()).toBeNull();
    expect(player.seconds()).toBeCloseTo(4 + 0.01 * speed, 2);
  });

  it('cambiar la velocidad durante la cuenta afecta a lo que queda de ella', () => {
    player.play();
    elapse(1);
    player.setSpeed(0.5);
    expect(stateWithCountIn()).toEqual({ seconds: 0, isPlaying: true, countIn: 2 });

    elapse(1);
    expect(stateWithCountIn()).toEqual({ seconds: 0, isPlaying: true, countIn: 1 });

    elapse(1);
    expect(stateWithCountIn()).toEqual({ seconds: 0, isPlaying: true, countIn: null });

    elapse(2);
    expect(stateWithCountIn()).toEqual({ seconds: 1, isPlaying: true, countIn: null });
  });

  it('Pausar durante la cuenta: desaparece, queda en 5 y al reproducir empieza en 4', () => {
    player.seek(5);
    player.play();
    elapse(1);
    expect(player.countIn()).toBe(2);

    player.pause();
    elapse(10);
    expect(stateWithCountIn()).toEqual({ seconds: 5, isPlaying: false, countIn: null });

    player.play();
    expect(stateWithCountIn()).toEqual({ seconds: 5, isPlaying: true, countIn: 4 });
  });

  it('Reproducir sin cuenta: desactivada, un segundo después está en 1', () => {
    player.setCountInEnabled(false);
    player.play();
    expect(stateWithCountIn()).toEqual({ seconds: 0, isPlaying: true, countIn: null });

    elapse(1);
    expect(stateWithCountIn()).toEqual({ seconds: 1, isPlaying: true, countIn: null });
  });

  it('al reproducir la canción terminada cuenta en el punto donde empieza', () => {
    player.setLoop(4, 10);
    player.seek(14);
    player.play();
    elapse(10);
    expect(stateWithCountIn()).toEqual({ seconds: 16, isPlaying: false, countIn: null });

    player.play();
    expect(stateWithCountIn()).toEqual({ seconds: 4, isPlaying: true, countIn: 4 });
  });

  describe('en las vueltas del trozo', () => {
    /** Reproduce el trozo del segundo 4 al 10 y llega a su final: 2 segundos de cuenta y 6 de canción. */
    function toLoopEnd(): void {
      player.setLoop(4, 10);
      player.play();
      elapse(2 + 6);
    }

    it('Vuelta del trozo: 4, 3, 2 y 1 quieta en 4, y 3 segundos después del final está en 5', () => {
      toLoopEnd();
      for (const number of [4, 3, 2, 1]) {
        expect(stateWithCountIn()).toEqual({ seconds: 4, isPlaying: true, countIn: number });
        elapse(0.5);
      }
      expect(stateWithCountIn()).toEqual({ seconds: 4, isPlaying: true, countIn: null });

      elapse(1);
      expect(stateWithCountIn()).toEqual({ seconds: 5, isPlaying: true, countIn: null });
    });

    it('acierta la cuenta y el punto tras varias vueltas sin consultar', () => {
      toLoopEnd();
      elapse(3 * 8 + 1);
      expect(stateWithCountIn()).toEqual({ seconds: 4, isPlaying: true, countIn: 2 });

      elapse(3 * 8 + 2);
      expect(stateWithCountIn()).toEqual({ seconds: 5, isPlaying: true, countIn: null });
    });

    it('la vuelta cuenta con el compás del principio del trozo, no con el del punto de partida', () => {
      player.setLoop(12, 16);
      player.seek(10);
      player.play();
      expect(player.countIn()).toBe(4);

      elapse(2 + 6);
      expect(stateWithCountIn()).toEqual({ seconds: 12, isPlaying: true, countIn: 6 });

      elapse(1.5);
      expect(stateWithCountIn()).toEqual({ seconds: 12, isPlaying: true, countIn: null });
    });

    it('al 50 % la cuenta de la vuelta dura el doble', () => {
      player.setSpeed(0.5);
      player.setLoop(4, 10);
      player.play();
      elapse(4 + 12);
      expect(stateWithCountIn()).toEqual({ seconds: 4, isPlaying: true, countIn: 4 });

      elapse(3.5);
      expect(stateWithCountIn()).toEqual({ seconds: 4, isPlaying: true, countIn: 1 });

      elapse(2.5);
      expect(stateWithCountIn()).toEqual({ seconds: 5, isPlaying: true, countIn: null });
    });

    it('quitar el trozo no corta la cuenta ya empezada, y después la canción sigue más allá', () => {
      toLoopEnd();
      elapse(0.5);
      player.clearLoop();
      expect(stateWithCountIn()).toEqual({ seconds: 4, isPlaying: true, countIn: 3 });

      elapse(1.5);
      expect(stateWithCountIn()).toEqual({ seconds: 4, isPlaying: true, countIn: null });

      elapse(7);
      expect(stateWithCountIn()).toEqual({ seconds: 11, isPlaying: true, countIn: null });
    });

    it('desactivar la cuenta no corta la ya empezada, pero la vuelta siguiente no cuenta', () => {
      toLoopEnd();
      elapse(0.5);
      player.setCountInEnabled(false);
      expect(stateWithCountIn()).toEqual({ seconds: 4, isPlaying: true, countIn: 3 });

      elapse(1.5 + 6);
      expect(stateWithCountIn()).toEqual({ seconds: 4, isPlaying: true, countIn: null });

      elapse(1);
      expect(stateWithCountIn()).toEqual({ seconds: 5, isPlaying: true, countIn: null });
    });
  });

  describe('con la canción ya en marcha', () => {
    /** Deja la canción en marcha en el segundo 1, con la cuenta ya terminada. */
    beforeEach(() => {
      player.play();
      elapse(2 + 1);
    });

    it('Saltar en marcha: no hay cuenta y un segundo después está en 7', () => {
      player.seek(6);
      expect(stateWithCountIn()).toEqual({ seconds: 6, isPlaying: true, countIn: null });

      elapse(1);
      expect(stateWithCountIn()).toEqual({ seconds: 7, isPlaying: true, countIn: null });
    });

    it('volver al principio no cuenta', () => {
      player.restart();
      expect(stateWithCountIn()).toEqual({ seconds: 0, isPlaying: true, countIn: null });

      elapse(1);
      expect(stateWithCountIn()).toEqual({ seconds: 1, isPlaying: true, countIn: null });
    });

    it('marcar un trozo con la canción fuera no cuenta hasta la primera vuelta', () => {
      player.setLoop(4, 10);
      expect(stateWithCountIn()).toEqual({ seconds: 4, isPlaying: true, countIn: null });

      elapse(5);
      expect(stateWithCountIn()).toEqual({ seconds: 9, isPlaying: true, countIn: null });

      elapse(1);
      expect(stateWithCountIn()).toEqual({ seconds: 4, isPlaying: true, countIn: 4 });
    });

    it('activar la cuenta no para la canción', () => {
      player.setCountInEnabled(false);
      player.setCountInEnabled(true);
      expect(stateWithCountIn()).toEqual({ seconds: 1, isPlaying: true, countIn: null });

      elapse(1);
      expect(stateWithCountIn()).toEqual({ seconds: 2, isPlaying: true, countIn: null });
    });
  });

  describe('órdenes durante la cuenta', () => {
    it('saltar la empieza de nuevo en el punto nuevo, con su compás', () => {
      player.play();
      elapse(1);
      player.seek(12);
      expect(stateWithCountIn()).toEqual({ seconds: 12, isPlaying: true, countIn: 6 });

      elapse(1.5);
      expect(stateWithCountIn()).toEqual({ seconds: 12, isPlaying: true, countIn: null });
    });

    it('volver al principio la empieza de nuevo en 0, con su compás', () => {
      player.seek(12);
      player.play();
      elapse(1);
      player.restart();
      expect(stateWithCountIn()).toEqual({ seconds: 0, isPlaying: true, countIn: 4 });

      elapse(2);
      expect(stateWithCountIn()).toEqual({ seconds: 0, isPlaying: true, countIn: null });
    });

    it('desactivar la cuenta no corta la ya empezada', () => {
      player.play();
      elapse(0.5);
      player.setCountInEnabled(false);
      expect(stateWithCountIn()).toEqual({ seconds: 0, isPlaying: true, countIn: 3 });

      elapse(2.5);
      expect(stateWithCountIn()).toEqual({ seconds: 1, isPlaying: true, countIn: null });
    });
  });
});
