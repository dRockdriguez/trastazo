import { describe, expect, it } from 'vitest';
import { parseScore } from '../src/score-reader';
import { setTrackEnabled, createSelection, selectTrack } from '../src/selection';
import { readTestScore } from './helpers';

// Orden de las pistas en quintet.gp: guitarra, bajo, batería, voz y teclado.
const GUITAR = 0;
const BASS = 1;
const DRUMS = 2;
const VOICE = 3;
const KEYBOARD = 4;

function open(file: string) {
  const score = parseScore(readTestScore(file));
  return { score, selection: createSelection(score) };
}

function freshSelection() {
  return open('quintet.gp').selection;
}

function withGuitarSelected() {
  const { score, selection } = open('quintet.gp');
  return { score, selection: selectTrack(selection, score, GUITAR) };
}

describe('Todas las pistas empiezan activadas', () => {
  it('Partitura recién abierta: las cinco pistas están activadas', () => {
    expect(freshSelection().enabledTracks).toEqual([true, true, true, true, true]);
  });
});

describe('Activar y desactivar cada pista', () => {
  it('Desactivar una pista: solo la de bajo queda desactivada', () => {
    const selection = setTrackEnabled(freshSelection(), BASS, false);

    expect(selection.enabledTracks).toEqual([true, false, true, true, true]);
  });

  it('Volver a activar una pista: la de bajo queda activada y las demás no cambian', () => {
    const withoutBass = setTrackEnabled(freshSelection(), BASS, false);

    const selection = setTrackEnabled(withoutBass, BASS, true);

    expect(selection.enabledTracks).toEqual([true, true, true, true, true]);
  });

  it('Pistas de voz y teclado: al desactivar las dos y activar la voz, solo el teclado queda desactivado', () => {
    const withoutVoice = setTrackEnabled(freshSelection(), VOICE, false);
    const withoutVoiceOrKeyboard = setTrackEnabled(withoutVoice, KEYBOARD, false);
    expect(withoutVoiceOrKeyboard.enabledTracks).toEqual([true, true, true, false, false]);

    const selection = setTrackEnabled(withoutVoiceOrKeyboard, VOICE, true);

    expect(selection.enabledTracks).toEqual([true, true, true, true, false]);
  });

  it('Desactivar una pista: al desactivar el bajo, la guitarra sigue elegida para tocar', () => {
    const selection = setTrackEnabled(withGuitarSelected().selection, BASS, false);

    expect(selection).toEqual({ enabledTracks: [true, false, true, true, true], playedTrack: GUITAR });
  });

  it('Desactivar la pista que se toca: queda desactivada y sigue elegida para tocar', () => {
    const selection = setTrackEnabled(withGuitarSelected().selection, GUITAR, false);

    expect(selection).toEqual({ enabledTracks: [false, true, true, true, true], playedTrack: GUITAR });
  });
});

describe('Elegir la pista que se toca', () => {
  it('Ninguna pista elegida al abrir', () => {
    expect(freshSelection().playedTrack).toBeNull();
  });

  it('Elegir una pista que se puede tocar: la batería sustituye a la guitarra y ningún interruptor cambia', () => {
    const { score, selection: withGuitar } = withGuitarSelected();
    expect(withGuitar.playedTrack).toBe(GUITAR);
    const withoutBass = setTrackEnabled(withGuitar, BASS, false);

    const selection = selectTrack(withoutBass, score, DRUMS);

    expect(selection).toEqual({ enabledTracks: [true, false, true, true, true], playedTrack: DRUMS });
  });

  it.each([
    { name: 'voz', track: VOICE },
    { name: 'teclado', track: KEYBOARD },
  ])('Voz y teclado no se pueden elegir: al intentarlo con $name, la guitarra sigue elegida', ({ track }) => {
    const { score, selection: withGuitar } = withGuitarSelected();

    const selection = selectTrack(withGuitar, score, track);

    expect(selection).toEqual({ enabledTracks: [true, true, true, true, true], playedTrack: GUITAR });
  });

  // Orden de las pistas en similar-instruments.gp: congas, banjo y contrabajo.
  it.each([
    { name: 'las congas se pueden elegir', track: 0, selected: 0 },
    { name: 'el banjo no se puede elegir', track: 1, selected: null },
    { name: 'el contrabajo no se puede elegir', track: 2, selected: null },
  ])('Instrumentos parecidos: $name', ({ track, selected }) => {
    const { score, selection } = open('similar-instruments.gp');

    expect(selectTrack(selection, score, track).playedTrack).toBe(selected);
  });
});
