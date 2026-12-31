import { describe, expect, it } from 'vitest';
import { parseScore, type Track } from '../src/score-reader';
import { createSmoothing, frequencyOf, readPitch, verdictOf, stringsFor, tunerStrings } from '../src/tuning';
import { readTestScore } from './helpers';

function track(file: string, name: string): Track {
  return parseScore(readTestScore(file)).tracks.find((each) => each.name === name)!;
}

const names = (strings: number[]) => tunerStrings(strings).map(({ number, name }) => `${number}ª ${name}`);

describe('Afinación que se pide', () => {
  it('Drop D: la sexta cuerda pide Re, sin contar la cejilla', () => {
    const strings = stringsFor(track('techniques.gp', 'Drop D con cejilla'), 'guitar');
    expect(strings).toEqual([38, 45, 50, 55, 59, 64]);
    expect(names(strings).at(-1)).toBe('6ª Re');
  });

  it('medio tono abajo: cada cuerda pide un semitono menos', () => {
    const guitar = track('quintet.gp', 'Guitarra solista');
    const lower = { ...guitar, strings: guitar.strings.map((key) => key - 1) };
    expect(names(stringsFor(lower, 'guitar'))).toEqual(['1ª Re#', '2ª La#', '3ª Fa#', '4ª Do#', '5ª Sol#', '6ª Re#']);
  });

  it('Bajo de 5 cuerdas: salen las cinco cuerdas', () => {
    expect(names(stringsFor(track('strings.gp', 'Bajo de 5'), 'guitar'))).toEqual(['1ª Sol', '2ª Re', '3ª La', '4ª Mi', '5ª Si']);
  });

  it('Sin pista o con batería: guitarra o bajo, con afinación estándar', () => {
    for (const chosen of [null, track('quintet.gp', 'Batería')]) {
      expect(names(stringsFor(chosen, 'guitar'))).toEqual(['1ª Mi', '2ª Si', '3ª Sol', '4ª Re', '5ª La', '6ª Mi']);
      expect(names(stringsFor(chosen, 'bass'))).toEqual(['1ª Sol', '2ª Re', '3ª La', '4ª Mi']);
    }
  });
});

const GUITAR = [40, 45, 50, 55, 59, 64];
const BASS_5 = [23, 28, 33, 38, 43];

describe('Reconocer la cuerda', () => {
  it('Un semitono alta o baja: reconoce cada cuerda de guitarra y de bajo de 5 cuerdas', () => {
    for (const strings of [GUITAR, BASS_5]) {
      for (const [index, key] of strings.entries()) {
        for (const semitones of [-1, 1]) {
          expect(readPitch(frequencyOf(key + semitones), strings, null)).toMatchObject({ index, cents: semitones * 100 });
        }
      }
    }
  });
});

describe('Fijar una cuerda', () => {
  it('Más cerca de otra: la diferencia es respecto a la fijada', () => {
    expect(readPitch(frequencyOf(44), GUITAR, 0)).toMatchObject({ index: 0, cents: 400 });
  });
});

/** La frecuencia a `cents` centésimas de la sexta cuerda de la guitarra. */
const off = (cents: number) => frequencyOf(40) * 2 ** (cents / 1200);
const verdict = (cents: number) => verdictOf(readPitch(off(cents), GUITAR, null).cents);

describe('Cuerda afinada', () => {
  it('A 3 centésimas sale afinada', () => {
    expect([verdict(-3), verdict(0), verdict(3)]).toEqual(['Afinada', 'Afinada', 'Afinada']);
  });

  it('A 5 centésimas: baja pide tensar y alta, aflojar', () => {
    expect([verdict(-5), verdict(5)]).toEqual(['Tensa', 'Afloja']);
  });

  it('las centésimas se redondean antes de decidir, para que el número y el texto no se contradigan', () => {
    expect([verdict(3.4), verdict(-3.4), verdict(3.6), verdict(-3.6)]).toEqual(['Afinada', 'Afinada', 'Afloja', 'Tensa']);
  });
});

describe('La aguja no baila', () => {
  it('da la mediana de las últimas 3 medidas; la primera sale enseguida y sin medida empieza de nuevo', () => {
    const smooth = createSmoothing();
    expect([100, 102, 130, 101, 103].map(smooth)).toEqual([100, 101, 102, 102, 103]);
    expect(smooth(null)).toBeNull();
    expect(smooth(200)).toBe(200);
  });
});
