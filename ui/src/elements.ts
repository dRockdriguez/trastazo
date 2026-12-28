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
