import { createButton, createElementWithText } from './elements';
import type { SoundCommand, SoundState } from './sound-bridge';
import { createVolume } from './volume';

export interface GuitarControls {
  /** Los de la preparación y los del juego, siempre con los mismos valores. */
  elements: [HTMLElement, HTMLElement];
  show(state: SoundState): void;
  /** El nivel de entrada, de 0 a 1. */
  showLevel(peak: number): void;
}

/** El botón, el volumen y el nivel del instrumento, sea cual sea la entrada. */
export function createGuitarControls(send: (command: SoundCommand) => void): GuitarControls {
  let listening = false;
  const volume = createVolume(
    { text: 'Mi instrumento', accessibleName: 'Volumen de mi instrumento', value: 50, places: 2 },
    (percentage) => send({ type: 'setVolume', volume: percentage }),
  );

  // En el panel el nivel va junto al botón; en el juego, detrás del volumen.
  const createSet = (volumeSlider: HTMLElement, isPanel: boolean) => {
    const button = createButton('Escuchar mi instrumento');
    button.disabled = true;
    button.addEventListener('click', () => send({ type: 'setListening', on: !listening }));

    const meter = createMeter();
    const element = document.createElement('div');
    element.className = 'guitar';
    element.append(button, ...(isPanel ? [meter.element, volumeSlider] : [volumeSlider, meter.element]));
    return { element, button, meter };
  };
  const sets = [createSet(volume.elements[0]!, true), createSet(volume.elements[1]!, false)] as const;

  return {
    elements: [sets[0].element, sets[1].element],
    show(state) {
      listening = state.listening;
      for (const { button } of sets) {
        button.setAttribute('aria-pressed', String(listening));
        button.disabled = !state.canListen;
      }
      volume.show(state.volume);
    },
    showLevel(peak) {
      for (const { meter } of sets) meter.show(peak);
    },
  };
}

const MIN_DECIBELS = -60;

export function createMeter(): { element: HTMLElement; show(peak: number): void } {
  const bar = document.createElement('div');
  const meter = document.createElement('div');
  meter.className = 'meter';
  meter.setAttribute('role', 'meter');
  meter.setAttribute('aria-label', 'Nivel de entrada');
  meter.setAttribute('aria-valuemin', String(MIN_DECIBELS));
  meter.setAttribute('aria-valuemax', '0');
  meter.append(bar);
  const element = document.createElement('div');
  element.className = 'level';
  element.append(createElementWithText('span', 'Nivel'), meter);

  function show(peak: number): void {
    const decibels = Math.min(0, Math.max(MIN_DECIBELS, 20 * Math.log10(peak)));
    meter.setAttribute('aria-valuenow', String(Math.round(decibels)));
    // Cambia muchas veces por segundo, y así el navegador no recalcula tamaños.
    bar.style.transform = `scaleX(${1 - decibels / MIN_DECIBELS})`;
  }
  show(0);
  return { element, show };
}
