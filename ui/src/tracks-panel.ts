import { createElementWithText, createLabeledControl } from './elements';
import type { Track } from './score-reader';

export interface TracksPanel {
  /** Se puede plegar, y sigue como lo deje el usuario al cambiar de pista, de archivo y de pantalla. */
  element: HTMLElement;
  /** Pone los interruptores de una partitura recién abierta, todos activados. */
  show(tracks: Track[]): void;
  /** Lo pliega o lo despliega sin avisar. */
  setOpen(open: boolean): void;
}

/** Los interruptores que activan y desactivan cada pista. `onFold` avisa cuando el usuario pliega o despliega el panel. */
export function createTracksPanel(
  onChange: (trackIndex: number, enabled: boolean) => void,
  onFold: (open: boolean) => void,
): TracksPanel {
  const list = document.createElement('ul');
  const element = document.createElement('details');
  element.className = 'tracks-panel';
  let isOpen = true;
  element.open = isOpen;
  // El navegador avisa también de los cambios que no hace el usuario.
  element.addEventListener('toggle', () => {
    if (element.open === isOpen) return;
    isOpen = element.open;
    onFold(isOpen);
  });
  element.append(createElementWithText('summary', 'Pistas'), list);
  return {
    element,
    show(tracks) {
      list.replaceChildren(
        ...tracks.map(({ name }, index) => {
          const { element: label, control } = createLabeledControl('checkbox', name, `Activar ${name}`);
          control.checked = true;
          control.addEventListener('change', () => onChange(index, control.checked));
          const item = document.createElement('li');
          item.append(label);
          return item;
        }),
      );
    },
    setOpen(open) {
      isOpen = open;
      element.open = open;
    },
  };
}
