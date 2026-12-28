import { describe, expect, it } from 'vitest';
import { instrumentName } from '../src/instruments';

describe('Mostrar los datos de la partitura: nombre visible del instrumento', () => {
  // Programas MIDI numerados desde 0, como en alphaTab.
  it.each([
    { program: 0, name: 'Teclado' },
    { program: 7, name: 'Teclado' },
    { program: 24, name: 'Guitarra' },
    { program: 31, name: 'Guitarra' },
    { program: 32, name: 'Contrabajo' },
    { program: 33, name: 'Bajo' },
    { program: 39, name: 'Bajo' },
    { program: 52, name: 'Voz' },
    { program: 54, name: 'Voz' },
    { program: 105, name: 'Banjo' },
  ])('El programa $program sin percusión se llama "$name"', ({ program, name }) => {
    expect(instrumentName(program, false)).toBe(name);
  });

  it.each([
    { program: 40, name: 'Cuerda' },
    { program: 56, name: 'Metales' },
    { program: 73, name: 'Viento' },
  ])('Los demás llevan el nombre de su familia: el programa $program es "$name"', ({ program, name }) => {
    expect(instrumentName(program, false)).toBe(name);
  });

  it.each([0, 24, 33])('Toda percusión se llama "Batería": también con el programa %i', (program) => {
    expect(instrumentName(program, true)).toBe('Batería');
  });
});

it.each([-1, 128])('un programa fuera del estándar MIDI (%i) se ve como "Otro instrumento"', (program) => {
  expect(instrumentName(program, false)).toBe('Otro instrumento');
});
