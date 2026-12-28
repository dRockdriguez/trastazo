import { describe, expect, it } from 'vitest';
import { tipoDeInstrumento } from '../src/instrumentos';
import { ArchivoIlegible, leerPartitura } from '../src/lector';
import { leerPartituraDePrueba } from './ayudas';

describe('Mostrar los datos de la partitura', () => {
  it('Partitura con cinco pistas: lee el título, el artista y los nombres de las pistas en orden', () => {
    const partitura = leerPartitura(leerPartituraDePrueba('quinteto.gp'));

    expect(partitura.titulo).toBe('Ejercicio de prueba');
    expect(partitura.artista).toBe('Trastazo');
    expect(partitura.pistas.map((pista) => pista.nombre)).toEqual([
      'Guitarra solista',
      'Bajo',
      'Batería',
      'Voz',
      'Teclado',
    ]);
  });
});

describe('Conservar los cambios de tempo', () => {
  it('Canción con tres tempos: conserva 120, 90 y 140, cada uno en su posición original', () => {
    const partitura = leerPartitura(leerPartituraDePrueba('quinteto.gp'));

    expect(partitura.tempos).toEqual([
      { compas: 1, posicion: 0, pulsosPorMinuto: 120 },
      { compas: 3, posicion: 0, pulsosPorMinuto: 90 },
      { compas: 5, posicion: 0.5, pulsosPorMinuto: 140 },
    ]);
  });
});

describe('Elegir la pista que se toca: tipo de instrumento de cada pista', () => {
  it('Voz y teclado no se pueden elegir: guitarra, bajo y batería tienen su tipo; voz y teclado son "otro"', () => {
    const partitura = leerPartitura(leerPartituraDePrueba('quinteto.gp'));

    expect(partitura.pistas.map((pista) => pista.tipo)).toEqual(['guitarra', 'bajo', 'bateria', 'otro', 'otro']);
  });

  it('Instrumentos parecidos: las congas cuentan como batería; el banjo y el contrabajo son "otro"', () => {
    const partitura = leerPartitura(leerPartituraDePrueba('parecidos.gp'));

    expect(partitura.pistas.map((pista) => pista.tipo)).toEqual(['bateria', 'otro', 'otro']);
  });

  // Programas MIDI numerados desde 0, como en alphaTab.
  it.each([
    { programa: 23, tipo: 'otro' },
    { programa: 24, tipo: 'guitarra' },
    { programa: 31, tipo: 'guitarra' },
    { programa: 32, tipo: 'otro' }, // contrabajo
    { programa: 33, tipo: 'bajo' },
    { programa: 39, tipo: 'bajo' },
    { programa: 40, tipo: 'otro' },
  ])('Límites entre instrumentos: el programa $programa sin percusión es "$tipo"', ({ programa, tipo }) => {
    expect(tipoDeInstrumento(programa, false)).toBe(tipo);
  });

  it.each([0, 24, 32, 33, 127])('Toda percusión cuenta como batería: también con el programa %i', (programa) => {
    expect(tipoDeInstrumento(programa, true)).toBe('bateria');
  });
});

describe('Avisar si el archivo no se puede leer', () => {
  function errorAlLeer(bytes: Uint8Array): unknown {
    try {
      leerPartitura(bytes);
    } catch (error) {
      return error;
    }
    return undefined;
  }

  const enBytes = (texto: string) => new TextEncoder().encode(texto);

  const quinteto = leerPartituraDePrueba('quinteto.gp');

  it.each([
    { corte: 'sin ningún byte', bytes: 0 },
    { corte: 'con 3 bytes', bytes: 3 },
    { corte: 'con 100 bytes', bytes: 100 },
    { corte: 'por la mitad', bytes: Math.floor(quinteto.length / 2) },
    { corte: 'sin los últimos 100 bytes', bytes: quinteto.length - 100 },
  ])('Archivo dañado: un .gp cortado $corte da ArchivoIlegible', ({ bytes }) => {
    expect(errorAlLeer(quinteto.slice(0, bytes))).toBeInstanceOf(ArchivoIlegible);
  });

  it('Archivo que no es de Guitar Pro: un texto corriente da ArchivoIlegible', () => {
    const texto = 'Lista de la compra: pan, leche y café.\nMañana hay ensayo a las ocho.\n';

    expect(errorAlLeer(enBytes(texto))).toBeInstanceOf(ArchivoIlegible);
  });

  // alphaTab entiende los dos siguientes, pero no son de Guitar Pro.
  it('Archivo que no es de Guitar Pro: un texto en alphaTex válido da ArchivoIlegible', () => {
    const alphaTex = `\\title "Ejercicio inventado"
\\track "Guitarra"
:4 0.6 1.6 2.6 3.6 |`;

    expect(errorAlLeer(enBytes(alphaTex))).toBeInstanceOf(ArchivoIlegible);
  });

  it('Archivo que no es de Guitar Pro: un MusicXML válido da ArchivoIlegible', () => {
    const musicXml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <part-list>
    <score-part id="P1"><part-name>Guitarra</part-name></score-part>
  </part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>1</divisions>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <clef><sign>G</sign><line>2</line></clef>
      </attributes>
      <note>
        <pitch><step>E</step><octave>4</octave></pitch>
        <duration>4</duration>
        <type>whole</type>
      </note>
    </measure>
  </part>
</score-partwise>`;

    expect(errorAlLeer(enBytes(musicXml))).toBeInstanceOf(ArchivoIlegible);
  });

  it('Archivo que no es de Guitar Pro: un MusicXML comprimido, que también es un ZIP, da ArchivoIlegible', () => {
    expect(errorAlLeer(leerPartituraDePrueba('partitura.mxl'))).toBeInstanceOf(ArchivoIlegible);
  });
});

describe('Instrumentos parecidos', () => {
  it('las congas que el archivo no marca como batería cuentan como batería por su canal MIDI', () => {
    const [congas] = leerPartitura(leerPartituraDePrueba('congas.gp')).pistas;

    expect(congas).toMatchObject({ nombre: 'Congas', tipo: 'bateria', instrumento: 'Batería', cuerdas: [] });
  });
});
