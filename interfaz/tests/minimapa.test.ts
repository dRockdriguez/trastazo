import { describe, expect, it } from 'vitest';
import type { Evento } from '../src/linea-de-tiempo';
import { crearMinimapa, resumirCompases } from '../src/minimapa';

const eventos = (...inicios: number[]): Evento[] =>
  inicios.map((inicio) => ({ inicio, duracion: 0.1, cuerda: 1, traste: 1, muerta: false }));

describe('Resumen de los compases', () => {
  it('la altura es la cantidad de ataques por segundo, comparada con la del compás más cargado', () => {
    expect(resumirCompases([0, 2, 4, 8], eventos(0, 0.5, 1, 1.5, 2, 3, 4, 5, 6, 7))).toEqual([
      { inicio: 0, duracion: 2, altura: 1 },
      { inicio: 2, duracion: 2, altura: 0.5 },
      { inicio: 4, duracion: 4, altura: 0.5 },
    ]);
  });

  it('un acorde cuenta como un solo ataque y un compás sin notas queda a cero', () => {
    const alturas = resumirCompases([0, 2, 4, 6], eventos(0, 0, 0, 2, 3)).map(({ altura }) => altura);
    expect(alturas).toEqual([0.5, 1, 0]);
  });

  it('un compás sin duración, como una anacrusa vacía, no estropea los demás', () => {
    expect(resumirCompases([0, 0, 2, 4], eventos(0, 1, 2)).map(({ altura }) => altura)).toEqual([0, 1, 0.5]);
  });

  it('una pista sin notas queda toda a cero', () => {
    expect(resumirCompases([0, 2], []).map(({ altura }) => altura)).toEqual([0]);
  });

  it('un adorno antes del primer compás cuenta en el primero', () => {
    expect(resumirCompases([0.1, 2.1, 4.1], eventos(0, 0.1, 2.1)).map(({ altura }) => altura)).toEqual([1, expect.closeTo(0.5, 6)]);
  });
});

describe('Minimapa', () => {
  it('pinta un bloque por compás y marca por dónde va', () => {
    const minimapa = crearMinimapa();
    minimapa.mostrar([0, 2, 4, 8], eventos(0, 2, 4));
    minimapa.avanzar(2, 'Compás 2 de 3');

    const { elemento } = minimapa;
    expect(elemento.querySelectorAll('rect')).toHaveLength(3);
    expect(elemento.style.getPropertyValue('--avance')).toBe('25%');
    expect(elemento.getAttribute('role')).toBe('progressbar');
    expect(elemento.getAttribute('aria-valuenow')).toBe('25');
    expect(elemento.getAttribute('aria-valuetext')).toBe('Compás 2 de 3');
    expect([...elemento.querySelectorAll('rect')].map((bloque) => bloque.classList.contains('actual'))).toEqual([
      false,
      true,
      false,
    ]);
  });
});
