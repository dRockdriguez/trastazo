export function createElementWithText<E extends keyof HTMLElementTagNameMap>(
  tag: E,
  text: string,
): HTMLElementTagNameMap[E] {
  const element = document.createElement(tag);
  element.textContent = text;
  return element;
}

export function createButton(text: string): HTMLButtonElement {
  const button = createElementWithText('button', text);
  button.type = 'button';
  return button;
}

/** Botón que se queda pulsado mientras está activado. */
export function createToggle(
  text: string,
  initiallyPressed: boolean,
  onChange: (pressed: boolean) => void,
): HTMLButtonElement {
  let pressed = initiallyPressed;
  const button = createButton(text);
  button.setAttribute('aria-pressed', String(pressed));
  button.addEventListener('click', () => {
    pressed = !pressed;
    button.setAttribute('aria-pressed', String(pressed));
    onChange(pressed);
  });
  return button;
}

/** Casilla u opción con su texto al lado. `accessibleName` dice para qué sirve sin ver lo que la rodea. */
export function createLabeledControl(
  kind: 'checkbox' | 'radio',
  text: string,
  accessibleName: string,
): { element: HTMLLabelElement; control: HTMLInputElement } {
  const control = document.createElement('input');
  control.type = kind;
  control.setAttribute('aria-label', accessibleName);
  const element = createElementWithText('label', text);
  element.prepend(control);
  return { element, control };
}

export interface PercentageSlider {
  element: HTMLLabelElement;
  control: HTMLInputElement;
  /** Pone el valor sin avisar. */
  show(percentage: number): void;
}

/** Control deslizante de un porcentaje, con el valor escrito al lado. */
export function createPercentageSlider(
  { text, accessibleName, min, max, step, value }: {
    text: string;
    accessibleName: string;
    min: number;
    max: number;
    step: number;
    value: number;
  },
  onInput: (percentage: number) => void,
): PercentageSlider {
  const control = document.createElement('input');
  control.type = 'range';
  control.min = String(min);
  control.max = String(max);
  control.step = String(step);
  control.setAttribute('aria-label', accessibleName);
  const percentageText = document.createElement('span');
  const element = createElementWithText('label', text);
  element.className = 'percentage-slider';
  element.append(control, percentageText);

  function show(percentage: number): void {
    control.value = String(percentage);
    percentageText.textContent = `${percentage} %`;
  }
  show(value);
  control.addEventListener('input', () => {
    show(control.valueAsNumber);
    onInput(control.valueAsNumber);
  });
  return { element, control, show };
}
