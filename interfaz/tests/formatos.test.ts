import { describe, expect, it } from 'vitest';
import { ArchivoIlegible, leerPartitura } from '../src/lector';
import { leerPartituraDePrueba } from './ayudas';

describe.each(['quinteto.gp3', 'quinteto.gp4', 'quinteto.gp5', 'quinteto.gpx', 'quinteto.gp'])(
  'Cada formato admitido: %s',
  (archivo) => {
    const abrir = () => leerPartitura(leerPartituraDePrueba(archivo));

    it('Partitura con cinco pistas: lee el título y el artista', () => {
      const { titulo, artista } = abrir();

      expect({ titulo, artista }).toEqual({ titulo: 'Ejercicio de prueba', artista: 'Trastazo' });
    });

    it('Partitura con cinco pistas: lee el nombre y el tipo de cada una, en orden', () => {
      expect(abrir().pistas.map(({ nombre, tipo }) => ({ nombre, tipo }))).toEqual([
        { nombre: 'Guitarra solista', tipo: 'guitarra' },
        { nombre: 'Bajo', tipo: 'bajo' },
        { nombre: 'Batería', tipo: 'bateria' },
        { nombre: 'Voz', tipo: 'otro' },
        { nombre: 'Teclado', tipo: 'otro' },
      ]);
    });

    it('Datos de la pista elegida: lee 8 compases', () => {
      expect(abrir().compases).toBe(8);
    });

    it('Datos de la pista elegida: lee las cuerdas de guitarra y bajo, de grave a aguda', () => {
      const [guitarra, bajo] = abrir().pistas;

      expect(guitarra?.cuerdas).toEqual([40, 45, 50, 55, 59, 64]);
      expect(bajo?.cuerdas).toEqual([28, 33, 38, 43]);
    });

    it('Canción con tres tempos: conserva 120, 90 y 140 en su posición, sin duplicados', () => {
      expect(abrir().tempos).toEqual([
        { compas: 1, posicion: 0, pulsosPorMinuto: 120 },
        { compas: 3, posicion: 0, pulsosPorMinuto: 90 },
        { compas: 5, posicion: 0.5, pulsosPorMinuto: 140 },
      ]);
    });
  },
);

// Los cortes del .gp están en lector.test.ts.
describe.each(['quinteto.gp3', 'quinteto.gp4', 'quinteto.gp5', 'quinteto.gpx'])(
  'Archivo dañado: %s cortado',
  (archivo) => {
    const completo = leerPartituraDePrueba(archivo);

    it.each([
      { corte: 'a los 100 bytes', bytes: 100 },
      { corte: 'por la mitad', bytes: Math.floor(completo.length / 2) },
    ])('$corte da ArchivoIlegible', ({ bytes }) => {
      expect(() => leerPartitura(completo.slice(0, bytes))).toThrow(ArchivoIlegible);
    });
  },
);
