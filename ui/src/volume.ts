import { createPercentageSlider } from './elements';

export interface Volume {
  /** El mismo volumen, una vez por cada sitio donde se ve. */
  elements: HTMLElement[];
  /** Pone el valor de la app, salvo mientras el usuario arrastra el control. */
  show(percentage: number): void;
}

/** Un volumen que guarda la app. Sus controles tienen siempre el mismo valor. */
export function createVolume(
  { text, accessibleName, value, places }: { text: string; accessibleName: string; value: number; places: number },
  onInput: (percentage: number) => void,
): Volume {
  let isDragging = false;

  const sliders = Array.from({ length: places }, () => {
    const slider = createVolumeSlider({ text, accessibleName, value }, (percentage) => {
      showEverywhere(percentage);
      onInput(percentage);
    });
    slider.control.addEventListener('pointerdown', () => {
      isDragging = true;
    });
    return slider;
  });

  // En toda la ventana, porque se puede soltar fuera del control.
  for (const release of ['pointerup', 'pointercancel']) {
    window.addEventListener(release, () => {
      isDragging = false;
    });
  }

  function showEverywhere(percentage: number): void {
    for (const slider of sliders) slider.show(percentage);
  }

  return {
    elements: sliders.map(({ element }) => element),
    show(percentage) {
      if (!isDragging) showEverywhere(percentage);
    },
  };
}

/** Control deslizante del 0 al 100 %, de uno en uno. */
export function createVolumeSlider(
  options: { text: string; accessibleName: string; value: number },
  onInput: (percentage: number) => void,
) {
  return createPercentageSlider({ ...options, min: 0, max: 100, step: 1 }, onInput);
}
