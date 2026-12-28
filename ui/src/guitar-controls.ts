import { createButton, createElementWithText, createPercentageSlider } from './elements';
import type { SoundCommand, SoundState } from './sound-bridge';

export interface GuitarControls {
  /** Los de la preparación y los del juego, siempre con los mismos valores. */
  elements: [HTMLElement, HTMLElement];
  show(state: SoundState): void;
  /** El nivel de entrada, de 0 a 1. */
  showLevel(peak: number): void;
}

/** El botón, el volumen y el nivel de la guitarra. */
export function createGuitarControls(send: (command: SoundCommand) => void): GuitarControls {
  let guitarOn = false;
  let isDraggingVolume = false;

  const createSet = () => {
    const button = createButton('Escuchar mi guitarra');
    button.disabled = true;
    button.addEventListener('click', () => send({ type: 'setGuitarOn', on: !guitarOn }));

    const volume = createPercentageSlider(
      { text: 'Volumen', accessibleName: 'Volumen de mi guitarra', min: 0, step: 1, value: 50 },
      (percentage) => {
        showVolume(percentage);
        send({ type: 'setVolume', volume: percentage });
      },
    );
    volume.control.addEventListener('pointerdown', () => {
      isDraggingVolume = true;
    });

    const meter = createMeter();
    const element = document.createElement('div');
    element.className = 'guitar';
    element.append(button, volume.element, meter.element);
    return { element, button, volume, meter };
  };
  const sets = [createSet(), createSet()] as const;

  // En toda la ventana, porque se puede soltar fuera del control.
  for (const release of ['pointerup', 'pointercancel']) {
    window.addEventListener(release, () => {
      isDraggingVolume = false;
    });
  }

  function showVolume(percentage: number): void {
    for (const { volume } of sets) volume.show(percentage);
  }

  return {
    elements: [sets[0].element, sets[1].element],
    show(state) {
      guitarOn = state.guitarOn;
      for (const { button } of sets) {
        button.setAttribute('aria-pressed', String(guitarOn));
        button.disabled = !state.canListen;
      }
      if (!isDraggingVolume) showVolume(state.volume);
    },
    showLevel(peak) {
      for (const { meter } of sets) meter.show(peak);
    },
  };
}

const MIN_DECIBELS = -60;

function createMeter(): { element: HTMLElement; show(peak: number): void } {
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
