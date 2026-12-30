import { describe, expect, it } from 'vitest';
import { instrumentKind } from '../src/instruments';
import { UnreadableFileError, parseScore } from '../src/score-reader';
import { readTestScore } from './helpers';

describe('Mostrar los datos de la partitura', () => {
  it('Partitura con cinco pistas: lee el título, el artista y los nombres de las pistas en orden', () => {
    const score = parseScore(readTestScore('quintet.gp'));

    expect(score.title).toBe('Ejercicio de prueba');
    expect(score.artist).toBe('Trastazo');
    expect(score.tracks.map((track) => track.name)).toEqual([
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
    const score = parseScore(readTestScore('quintet.gp'));

    expect(score.tempos).toEqual([
      { bar: 1, position: 0, beatsPerMinute: 120 },
      { bar: 3, position: 0, beatsPerMinute: 90 },
      { bar: 5, position: 0.5, beatsPerMinute: 140 },
    ]);
  });
});

describe('Elegir la pista que se toca: tipo de instrumento de cada pista', () => {
  it('Voz y teclado no se pueden elegir: guitarra, bajo y batería tienen su tipo; voz y teclado son "other"', () => {
    const score = parseScore(readTestScore('quintet.gp'));

    expect(score.tracks.map((track) => track.kind)).toEqual(['guitar', 'bass', 'drums', 'other', 'other']);
  });

  it('Instrumentos parecidos: las congas cuentan como batería; el banjo y el contrabajo son "other"', () => {
    const score = parseScore(readTestScore('similar-instruments.gp'));

    expect(score.tracks.map((track) => track.kind)).toEqual(['drums', 'other', 'other']);
  });

  // Programas MIDI numerados desde 0, como en alphaTab.
  it.each([
    { program: 23, kind: 'other' },
    { program: 24, kind: 'guitar' },
    { program: 31, kind: 'guitar' },
    { program: 32, kind: 'other' }, // contrabajo
    { program: 33, kind: 'bass' },
    { program: 39, kind: 'bass' },
    { program: 40, kind: 'other' },
  ])('Límites entre instrumentos: el programa $program sin percusión es "$kind"', ({ program, kind }) => {
    expect(instrumentKind(program, false)).toBe(kind);
  });

  it.each([0, 24, 32, 33, 127])('Toda percusión cuenta como batería: también con el programa %i', (program) => {
    expect(instrumentKind(program, true)).toBe('drums');
  });
});

describe('Avisar si el archivo no se puede leer', () => {
  function readError(bytes: Uint8Array): unknown {
    try {
      parseScore(bytes);
    } catch (error) {
      return error;
    }
    return undefined;
  }

  const toBytes = (text: string) => new TextEncoder().encode(text);

  const quintet = readTestScore('quintet.gp');

  it.each([
    { cut: 'sin ningún byte', bytes: 0 },
    { cut: 'con 3 bytes', bytes: 3 },
    { cut: 'con 100 bytes', bytes: 100 },
    { cut: 'por la mitad', bytes: Math.floor(quintet.length / 2) },
    { cut: 'sin los últimos 100 bytes', bytes: quintet.length - 100 },
  ])('Archivo dañado: un .gp cortado $cut da UnreadableFileError', ({ bytes }) => {
    expect(readError(quintet.slice(0, bytes))).toBeInstanceOf(UnreadableFileError);
  });

  it('Archivo que no es de Guitar Pro: un texto corriente da UnreadableFileError', () => {
    const text = 'Lista de la compra: pan, leche y café.\nMañana hay ensayo a las ocho.\n';

    expect(readError(toBytes(text))).toBeInstanceOf(UnreadableFileError);
  });

  // alphaTab entiende los dos siguientes, pero no son de Guitar Pro.
  it('Archivo que no es de Guitar Pro: un texto en alphaTex válido da UnreadableFileError', () => {
    const alphaTex = `\\title "Ejercicio inventado"
\\track "Guitarra"
:4 0.6 1.6 2.6 3.6 |`;

    expect(readError(toBytes(alphaTex))).toBeInstanceOf(UnreadableFileError);
  });

  it('Archivo que no es de Guitar Pro: un MusicXML válido da UnreadableFileError', () => {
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

    expect(readError(toBytes(musicXml))).toBeInstanceOf(UnreadableFileError);
  });

  it('Archivo que no es de Guitar Pro: un MusicXML comprimido, que también es un ZIP, da UnreadableFileError', () => {
    expect(readError(readTestScore('score.mxl'))).toBeInstanceOf(UnreadableFileError);
  });
});

describe('Instrumentos parecidos', () => {
  it('las congas que el archivo no marca como batería cuentan como batería por su canal MIDI', () => {
    const [congas] = parseScore(readTestScore('congas.gp')).tracks;

    expect(congas).toMatchObject({ name: 'Congas', kind: 'drums', instrument: 'Batería', strings: [] });
  });
});

describe('Qué se comprueba de cada nota: su altura y si se pica', () => {
  const notesOf = (name: string) =>
    parseScore(readTestScore('techniques.gp')).tracks.find((track) => track.name === name)!.notes;
  const picking = () => notesOf('Técnicas').map(({ string, fret, unpicked }) => [string, fret, unpicked]);

  it('Notas muertas, ligados y slides: no se pican los destinos del hammer-on, del pull-off y del slide ligado, ni el ligado de mano izquierda', () => {
    expect(picking().slice(0, 8)).toEqual([
      [1, 0, false], // muerta: se pica, pero no lleva marca por muerta
      [2, 5, false], // origen del hammer-on
      [2, 7, true],
      [3, 7, false], // origen del pull-off
      [3, 5, true],
      [4, 3, true], // mano izquierda
      [4, 5, false], // origen del slide ligado
      [4, 7, true],
    ]);
  });

  it('Slide que se vuelve a picar: la nota de destino se pica', () => {
    expect(picking().slice(8, 10)).toEqual([
      [5, 5, false],
      [5, 7, false],
    ]);
  });

  it('Afinación de la pista: la altura sale de la afinación y de la cejilla', () => {
    expect(notesOf('Drop D con cejilla').map(({ key }) => key)).toEqual([40, 69]);
    // La 2.ª cuerda, traste 5, es un Re3.
    expect(notesOf('Técnicas')[1]!.key).toBe(50);
  });
});
