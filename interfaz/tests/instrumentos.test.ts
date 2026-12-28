import { describe, expect, it } from 'vitest';
import { nombreDeInstrumento } from '../src/instrumentos';

describe('Mostrar los datos de la partitura: nombre visible del instrumento', () => {
  // Programas MIDI numerados desde 0, como en alphaTab.
  it.each([
    { programa: 0, nombre: 'Teclado' },
    { programa: 7, nombre: 'Teclado' },
    { programa: 24, nombre: 'Guitarra' },
    { programa: 31, nombre: 'Guitarra' },
    { programa: 32, nombre: 'Contrabajo' },
    { programa: 33, nombre: 'Bajo' },
    { programa: 39, nombre: 'Bajo' },
    { programa: 52, nombre: 'Voz' },
    { programa: 54, nombre: 'Voz' },
    { programa: 105, nombre: 'Banjo' },
  ])('El programa $programa sin percusión se llama "$nombre"', ({ programa, nombre }) => {
    expect(nombreDeInstrumento(programa, false)).toBe(nombre);
  });

  it.each([
    { programa: 40, nombre: 'Cuerda' },
    { programa: 56, nombre: 'Metales' },
    { programa: 73, nombre: 'Viento' },
  ])('Los demás llevan el nombre de su familia: el programa $programa es "$nombre"', ({ programa, nombre }) => {
    expect(nombreDeInstrumento(programa, false)).toBe(nombre);
  });

  it.each([0, 24, 33])('Toda percusión se llama "Batería": también con el programa %i', (programa) => {
    expect(nombreDeInstrumento(programa, true)).toBe('Batería');
  });
});

it.each([-1, 128])('un programa fuera del estándar MIDI (%i) se ve como "Otro instrumento"', (programa) => {
  expect(nombreDeInstrumento(programa, false)).toBe('Otro instrumento');
});
