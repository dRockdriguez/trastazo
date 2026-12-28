import { describe, expect, it } from 'vitest';
import { ArchivoIlegible, leerPartitura } from '../src/lector';
import { leerPartituraDePrueba } from './ayudas';

describe.each(['quinteto.gp3', 'quinteto.gp4', 'quinteto.gp5', 'quinteto.gpx', 'quinteto-comprimido.gpx', 'quinteto.gp'])(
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

    it('Ver las notas de la pista elegida: lee las de guitarra y bajo, cuatro negras por compás en la cuerda más aguda', () => {
      const [guitarra, bajo] = abrir().pistas;
      // Los generadores escriben el traste 1 en los formatos antiguos y el 0 en los demás.
      const traste = /\.gp[345]$/.test(archivo) ? 1 : 0;
      const negrasEnLaCuerda = (cuerda: number) =>
        [1, 2, 3, 4, 5, 6, 7, 8].flatMap((compas) =>
          [0, 1, 2, 3].map((posicion) => ({ compas, posicion, duracion: 1, cuerda, traste, muerta: false })),
        );

      expect(guitarra?.notas).toEqual(negrasEnLaCuerda(6));
      expect(bajo?.notas).toEqual(negrasEnLaCuerda(4));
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

describe.each(['tempos-dificiles.gp3', 'tempos-dificiles.gp4', 'tempos-dificiles.gp5'])(
  'Conservar los cambios de tempo: %s',
  (archivo) => {
    const { tempos } = leerPartitura(leerPartituraDePrueba(archivo));

    it('la primera nota cambia el tempo de la cabecera: el inicial es el de la nota', () => {
      expect(tempos[0]).toEqual({ compas: 1, posicion: 0, pulsosPorMinuto: 90 });
    });

    it('volver a un tempo ya usado en el mismo compás también cuenta', () => {
      expect(tempos.filter((tempo) => tempo.compas === 4)).toEqual([
        { compas: 4, posicion: 0, pulsosPorMinuto: 100 },
        { compas: 4, posicion: 0.25, pulsosPorMinuto: 80 },
        { compas: 4, posicion: 0.5, pulsosPorMinuto: 100 },
      ]);
    });
  },
);
