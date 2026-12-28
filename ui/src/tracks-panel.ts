import { createElementWithText, createLabeledControl } from './elements';
import type { Track } from './score-reader';
import { createVolumeSlider } from './volume';

export interface TracksPanelActions {
  setEnabled(trackIndex: number, enabled: boolean): void;
  /** null en el navegador, donde las pistas no tienen volumen. */
  setVolume: ((trackIndex: number, percentage: number) => void) | null;
  /** El usuario pliega o despliega el panel. */
  fold(open: boolean): void;
}

export interface TracksPanel {
  /** Se puede plegar, y sigue como lo deje el usuario al cambiar de pista, de archivo y de pantalla. */
  element: HTMLElement;
  /** Pone las pistas de una partitura recién abierta, todas activadas y al 100 %. */
  show(tracks: Track[]): void;
  /** Lo pliega o lo despliega sin avisar. */
  setOpen(open: boolean): void;
}

/** El interruptor y el volumen de cada pista. */
export function createTracksPanel({ setEnabled, setVolume, fold }: TracksPanelActions): TracksPanel {
  const list = document.createElement('ul');
  const element = document.createElement('details');
  element.className = 'tracks-panel';
  let isOpen = true;
  element.open = isOpen;
  // El navegador avisa también de los cambios que no hace el usuario.
  element.addEventListener('toggle', () => {
    if (element.open === isOpen) return;
    isOpen = element.open;
    fold(isOpen);
  });
  element.append(createElementWithText('summary', 'Pistas'), list);
  return {
    element,
    show(tracks) {
      list.replaceChildren(
        ...tracks.map(({ name }, index) => {
          const { element: label, control } = createLabeledControl('checkbox', name, `Activar ${name}`);
          control.checked = true;
          control.addEventListener('change', () => setEnabled(index, control.checked));
          const item = document.createElement('li');
          item.append(label);
          if (setVolume) {
            const volume = createVolumeSlider(
              { text: '', accessibleName: `Volumen de ${name}`, value: 100 },
              (percentage) => setVolume(index, percentage),
            );
            item.append(volume.element);
          }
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
