import { describe, expect, it } from 'vitest';
import { UnreadableFileError, parseScore } from '../src/score-reader';
import { readTestScore } from './helpers';

describe.each(['quintet.gp3', 'quintet.gp4', 'quintet.gp5', 'quintet.gpx', 'quintet-compressed.gpx', 'quintet.gp'])(
  'Cada formato admitido: %s',
  (file) => {
    const open = () => parseScore(readTestScore(file));

    it('Partitura con cinco pistas: lee el título y el artista', () => {
      const { title, artist } = open();

      expect({ title, artist }).toEqual({ title: 'Ejercicio de prueba', artist: 'Trastazo' });
    });

    it('Partitura con cinco pistas: lee el nombre y el tipo de cada una, en orden', () => {
      expect(open().tracks.map(({ name, kind }) => ({ name, kind }))).toEqual([
        { name: 'Guitarra solista', kind: 'guitar' },
        { name: 'Bajo', kind: 'bass' },
        { name: 'Batería', kind: 'drums' },
        { name: 'Voz', kind: 'other' },
        { name: 'Teclado', kind: 'other' },
      ]);
    });

    it('Datos de la pista elegida: lee 8 compases', () => {
      expect(open().bars).toBe(8);
    });

    it('Datos de la pista elegida: lee las cuerdas de guitarra y bajo, de grave a aguda', () => {
      const [guitar, bass] = open().tracks;

      expect(guitar?.strings).toEqual([40, 45, 50, 55, 59, 64]);
      expect(bass?.strings).toEqual([28, 33, 38, 43]);
    });

    it('Canción con tres tempos: conserva 120, 90 y 140 en su posición, sin duplicados', () => {
      expect(open().tempos).toEqual([
        { bar: 1, position: 0, beatsPerMinute: 120 },
        { bar: 3, position: 0, beatsPerMinute: 90 },
        { bar: 5, position: 0.5, beatsPerMinute: 140 },
      ]);
    });

    it('Ver las notas de la pista elegida: lee las de guitarra y bajo, cuatro negras por compás en la cuerda más aguda', () => {
      const [guitar, bass] = open().tracks;
      // Los generadores escriben el traste 1 en los formatos antiguos y el 0 en los demás.
      const fret = /\.gp[345]$/.test(file) ? 1 : 0;
      const quartersOnString = (string: number) =>
        [1, 2, 3, 4, 5, 6, 7, 8].flatMap((bar) =>
          [0, 1, 2, 3].map((position) => ({ bar, position, duration: 1, string, fret, dead: false })),
        );

      expect(guitar?.notes).toMatchObject(quartersOnString(6));
      expect(bass?.notes).toMatchObject(quartersOnString(4));
    });
  },
);

// Los cortes del .gp están en score-reader.test.ts.
describe.each(['quintet.gp3', 'quintet.gp4', 'quintet.gp5', 'quintet.gpx'])(
  'Archivo dañado: %s cortado',
  (file) => {
    const complete = readTestScore(file);

    it.each([
      { cut: 'a los 100 bytes', bytes: 100 },
      { cut: 'por la mitad', bytes: Math.floor(complete.length / 2) },
    ])('$cut da UnreadableFileError', ({ bytes }) => {
      expect(() => parseScore(complete.slice(0, bytes))).toThrow(UnreadableFileError);
    });
  },
);

describe.each(['tricky-tempos.gp3', 'tricky-tempos.gp4', 'tricky-tempos.gp5'])(
  'Conservar los cambios de tempo: %s',
  (file) => {
    const { tempos } = parseScore(readTestScore(file));

    it('la primera nota cambia el tempo de la cabecera: el inicial es el de la nota', () => {
      expect(tempos[0]).toEqual({ bar: 1, position: 0, beatsPerMinute: 90 });
    });

    it('volver a un tempo ya usado en el mismo compás también cuenta', () => {
      expect(tempos.filter((tempo) => tempo.bar === 4)).toEqual([
        { bar: 4, position: 0, beatsPerMinute: 100 },
        { bar: 4, position: 0.25, beatsPerMinute: 80 },
        { bar: 4, position: 0.5, beatsPerMinute: 100 },
      ]);
    });
  },
);
