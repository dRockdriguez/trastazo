const FOCUSABLE = 'a[href], button, input, select, summary, textarea, [tabindex]';

/**
 * El control de `container` al que lleva Tab desde `from`, en el orden del documento y dando la vuelta, o el anterior
 * con `backwards`. Un grupo de radios es una sola parada: desde donde se está, el elegido o el primero.
 */
export function nextTabStop(container: HTMLElement, from: Node, backwards: boolean): HTMLElement | undefined {
  const usable = [...container.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (element) => element.tabIndex >= 0 && !element.matches(':disabled') && !element.closest('[hidden], dialog:not([open])'),
  );
  const stops = usable.filter((element) => {
    if (!isRadio(element)) return true;
    const group = usable.filter((other) => isRadio(other) && other.name === element.name);
    return element === (group.find((radio) => radio === from) ?? group.find((radio) => isRadio(radio) && radio.checked) ?? group[0]);
  });
  const side = backwards ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING;
  const ordered = backwards ? [...stops].reverse() : stops;
  return ordered.find((stop) => stop !== from && from.compareDocumentPosition(stop) & side) ?? ordered[0];
}

const isRadio = (element: Element): element is HTMLInputElement =>
  element instanceof HTMLInputElement && element.type === 'radio';
