import { beforeEach, describe, expect, it } from 'vitest';
import { createPreparation } from '../src/preparation';
import type { Score, Track } from '../src/score-reader';
import {
  isVisible,
  openQuintet,
  playOption,
  preparation,
  startAppInBrowser,
  textOf,
} from './screen-helpers';

const QUINTET = ['Guitarra solista', 'Bajo', 'Batería', 'Voz', 'Teclado'];

const row = (track: string) => playOption(track).closest('li')!;
const chosenTracks = () => QUINTET.filter((track) => playOption(track).checked);
const detailRegions = () => [...preparation().querySelectorAll<HTMLElement>('section[aria-label="Pista que tocas"]')];

/** Pulsa sobre el nombre de la pista, como en un menú: toda la fila la elige. */
function clickName(track: string): void {
  const name = [...row(track).querySelectorAll('*')].find((element) => textOf(element) === track);
  (name as HTMLElement).click();
}

describe('Menú de pistas', () => {
  beforeEach(async () => {
    startAppInBrowser();
    await openQuintet();
  });

  it('Elegir una guitarra: pulsar su nombre la elige, y solo a ella', () => {
    clickName('Guitarra solista');

    expect(chosenTracks()).toEqual(['Guitarra solista']);
  });

  it('Elegir una guitarra: debajo de ella se ven el instrumento, los compases, el tempo inicial y la afinación', () => {
    playOption('Guitarra solista').click();

    const regions = detailRegions();
    expect(regions).toHaveLength(1);
    const [details] = regions as [HTMLElement];
    expect(row('Guitarra solista').contains(details)).toBe(true);
    // Sin el nombre de la pista, que también dice «Guitarra».
    const data = textOf(details).replace('Guitarra solista', '');
    expect(data).toContain('Guitarra');
    expect(data).toContain('8 compases');
    expect(data).toContain('Tempo inicial: 120');
    expect(data).toContain('Afinación: Mi La Re Sol Si Mi');
  });

  it('Elegir una guitarra: al elegir después el bajo, los datos pasan debajo del bajo', () => {
    playOption('Guitarra solista').click();

    playOption('Bajo').click();

    expect(chosenTracks()).toEqual(['Bajo']);
    expect(detailRegions()).toHaveLength(1);
    expect(row('Bajo').contains(detailRegions()[0]!)).toBe(true);
  });

  it('Elegir una guitarra: la de voz se ve y no se puede elegir', () => {
    playOption('Guitarra solista').click();

    clickName('Voz');

    expect(isVisible(row('Voz'))).toBe(true);
    expect(textOf(row('Voz'))).toContain('Voz');
    expect(playOption('Voz').disabled).toBe(true);
    expect(chosenTracks()).toEqual(['Guitarra solista']);
  });
});

const longName = (number: number) => `Pista ${number} `.padEnd(80, 'x');

const guitar = (name: string): Track => ({
  name,
  instrument: 'Guitarra',
  kind: 'guitar',
  strings: [40, 45, 50, 55, 59, 64],
  notes: [],
  hits: [],
  missingSounds: [],
  program: 25,
} as unknown as Track);

describe('Menú de pistas con doce pistas', () => {
  it('Doce pistas y nombres largos: se pueden elegir las doce y «Tocar» queda fuera de la lista que se desplaza', () => {
    const names = Array.from({ length: 12 }, (_, index) => longName(index + 1));
    const score = {
      title: 'Doce pistas',
      artist: '',
      bars: 8,
      tempos: [{ bar: 1, position: 0, beatsPerMinute: 120 }],
      tracks: names.map(guitar),
    } as unknown as Score;
    const screen = createPreparation(null, { open() {}, selectTrack() {}, trackChosen() {}, play() {} }, null);
    document.body.replaceChildren(screen.element);

    screen.show(score, 'doce.gp');

    const options = [...screen.element.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
    expect(options).toHaveLength(12);
    const list = options[0]!.closest('ul')!;
    for (const option of options) {
      option.click();
      expect(option.checked).toBe(true);
      expect(list.contains(option)).toBe(true);
    }
    const play = [...screen.element.querySelectorAll('button')].find((each) => textOf(each) === 'Tocar')!;
    expect(play.disabled).toBe(false);
    expect(list.contains(play)).toBe(false);
  });
});
