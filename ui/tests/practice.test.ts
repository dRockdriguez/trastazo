import { beforeEach, describe, expect, it } from 'vitest';
import { createPlayer, type PlayerOptions } from '../src/player';
import { createPractice } from '../src/practice';

const DURATION = 100;
/** Cuenta atrás de 2 segundos al 100 %. */
const COUNT_IN = { beats: 4, secondsPerBeat: 0.5 };

// La hora la mueve el test, en segundos. No empieza en 0, como tampoco lo hace la del navegador.
let clock: number;
let player: ReturnType<typeof createPlayer>;
let practice: ReturnType<typeof createPractice>;

function setUp(lead: PlayerOptions['lead'] = () => 0): void {
  clock = 1000;
  practice = createPractice(() => clock, DURATION);
  player = createPlayer(() => clock, DURATION, () => COUNT_IN, {
    lead,
    onTransport: (transport) => practice.onTransport(transport),
  });
}

beforeEach(() => setUp());

function elapse(secondCount: number): void {
  clock += secondCount;
}

describe('Contar el tiempo tocado', () => {
  it('Pausa y media velocidad: 10 s al 100 %, 30 s en pausa y 20 s al 50 % son 30 s tocados', () => {
    player.play();
    elapse(10);
    player.pause();
    elapse(30);
    player.setSpeed(0.5);
    player.play();
    elapse(20);
    player.pause();
    elapse(5);

    expect(practice.seconds()).toBeCloseTo(30);
  });

  it('Cuenta atrás y repetición: dos vueltas de un trozo de 6 s con cuenta de 2 s son 12 s', () => {
    player.setCountInEnabled(true);
    player.setLoop(0, 6);
    player.play();
    elapse(2 + 6 + 2 + 6);
    // La pausa llega durante la cuenta de la tercera vuelta.
    elapse(1);
    player.pause();

    expect(practice.seconds()).toBeCloseTo(12);
  });

  it('la cuenta atrás no suma tampoco a media velocidad, en la que dura el doble', () => {
    player.setCountInEnabled(true);
    player.setSpeed(0.5);
    player.play();
    elapse(3);
    expect(practice.seconds()).toBe(0);

    elapse(1 + 5);
    expect(practice.seconds()).toBeCloseTo(5);
  });

  it('suma mientras está en marcha, se pregunte las veces que se pregunte', () => {
    player.play();
    elapse(1);
    expect(practice.seconds()).toBeCloseTo(1);
    elapse(1);
    expect(practice.seconds()).toBeCloseTo(2);
    expect(practice.seconds()).toBeCloseTo(2);
  });

  it('sin preguntar entre medias, cuenta todas las vueltas de un trozo', () => {
    player.setLoop(10, 16);
    player.play();
    elapse(600);

    expect(practice.seconds()).toBeCloseTo(600);
  });

  it('saltar en marcha no suma el trozo saltado', () => {
    player.play();
    elapse(5);
    player.seek(80);
    elapse(5);
    player.pause();

    expect(practice.seconds()).toBeCloseTo(10);
  });

  it('deja de sumar al llegar al final', () => {
    player.seek(90);
    player.play();
    elapse(60);

    expect(practice.seconds()).toBeCloseTo(10);
  });

  it('cada orden cuenta desde que toma efecto, no desde que se da', () => {
    setUp(() => 0.25);
    player.play();
    expect(practice.seconds()).toBe(0);

    elapse(10);
    player.pause();
    elapse(5);

    expect(practice.seconds()).toBeCloseTo(10);
  });
});

/** Reproduce desde donde esté y deja pasar `secondCount` segundos. */
function playFor(secondCount: number): void {
  player.play();
  elapse(secondCount);
}

describe('Contar las veces tocada', () => {
  it('Canción entera: con pausas y a cualquier velocidad suma una vez, y solo una', () => {
    playFor(30);
    player.pause();
    elapse(10);
    player.setSpeed(0.5);
    playFor(40);
    player.setSpeed(2);
    elapse(26);

    expect(practice.completions()).toBe(1);
    elapse(60);
    player.pause();
    expect(practice.completions()).toBe(1);
  });

  it('no suma hasta llegar al final', () => {
    playFor(99);
    expect(practice.completions()).toBe(0);

    elapse(1);
    expect(practice.completions()).toBe(1);
  });

  it('Saltar casi al final: abrir, saltar al segundo 90 y dejarla terminar no suma', () => {
    player.seek(90);
    playFor(20);

    expect(practice.completions()).toBe(0);
  });

  it('Repetir un trozo y saltar al final: no suma ninguna vez y sí el tiempo', () => {
    player.setLoop(0, 10);
    playFor(105);
    player.clearLoop();
    player.seek(90);
    elapse(20);

    expect(practice.completions()).toBe(0);
    expect(practice.seconds()).toBeCloseTo(115);
  });

  it('no cuenta dos veces el mismo punto al volver atrás', () => {
    playFor(30);
    player.seek(1);
    elapse(30);
    player.seek(90);
    elapse(20);

    expect(practice.completions()).toBe(0);
  });

  it('suma los trozos distintos que han sonado aunque se salte entre ellos', () => {
    playFor(30);
    player.seek(70);
    elapse(40);

    expect(practice.completions()).toBe(1);
  });

  it('Salir antes de acabar: con el 90 % sonado no suma', () => {
    playFor(90);
    player.pause();
    elapse(60);

    expect(practice.completions()).toBe(0);
  });

  it('La mitad justa: saltar al segundo 50 y dejarla terminar suma una vez', () => {
    player.seek(50);
    playFor(60);

    expect(practice.completions()).toBe(1);
  });

  it('menos de la mitad no suma', () => {
    player.seek(51);
    playFor(60);

    expect(practice.completions()).toBe(0);
  });

  it('volver al principio empieza de nuevo: lo sonado antes no cuenta', () => {
    playFor(40);
    player.restart();
    elapse(5);
    player.seek(80);
    elapse(30);

    expect(practice.completions()).toBe(0);
  });

  it('volver al segundo 0 en pausa también empieza de nuevo', () => {
    playFor(40);
    player.pause();
    player.seek(0);
    player.seek(80);
    playFor(30);

    expect(practice.completions()).toBe(0);
  });

  it('la vuelta de un trozo al segundo 0 no empieza de nuevo', () => {
    player.setLoop(0, 60);
    playFor(65);
    player.clearLoop();
    player.seek(90);
    elapse(20);

    expect(practice.completions()).toBe(1);
  });

  it('al llegar al final lo sonado deja de contar para la vez siguiente', () => {
    playFor(110);
    player.seek(90);
    playFor(20);

    expect(practice.completions()).toBe(1);
  });

  it('reproducir después de terminar empieza de nuevo y puede sumar otra vez', () => {
    playFor(110);
    playFor(110);

    expect(practice.completions()).toBe(2);
  });
});
