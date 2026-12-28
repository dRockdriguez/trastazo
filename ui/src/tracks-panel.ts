import { createElementWithText, createLabeledControl } from './elements';
import type { Track } from './score-reader';

export interface TracksPanel {
  /** Se puede plegar, y sigue como lo deje el usuario al cambiar de pista, de archivo y de pantalla. */
  element: HTMLElement;
  /** Pone los interruptores de una partitura recién abierta, todos activados. */
  show(tracks: Track[]): void;
}

/** Los interruptores que activan y desactivan cada pista. */
export function createTracksPanel(onChange: (trackIndex: number, enabled: boolean) => void): TracksPanel {
  const list = document.createElement('ul');
  const element = document.createElement('details');
  element.className = 'tracks-panel';
  element.open = true;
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
  };
}
