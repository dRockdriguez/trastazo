export function crearElemento<E extends keyof HTMLElementTagNameMap>(
  etiqueta: E,
  texto: string,
): HTMLElementTagNameMap[E] {
  const elemento = document.createElement(etiqueta);
  elemento.textContent = texto;
  return elemento;
}
