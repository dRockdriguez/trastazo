export function createElementWithText<E extends keyof HTMLElementTagNameMap>(
  tag: E,
  text: string,
): HTMLElementTagNameMap[E] {
  const element = document.createElement(tag);
  element.textContent = text;
  return element;
}
