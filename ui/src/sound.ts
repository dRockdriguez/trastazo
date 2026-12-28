import { createGuitarControls } from './guitar-controls';
import type { SoundBridge } from './sound-bridge';
import { createSoundNotices } from './sound-notices';
import { createSoundPanel } from './sound-panel';
import type { TracksPanel } from './tracks-panel';

export interface Sound {
  /** El apartado Sonido, para la preparación. */
  panel: HTMLElement;
  gameControls: HTMLElement;
  gameNotices: HTMLElement;
}

/** Todo lo que solo existe dentro de la app de escritorio. Reparte su estado entre las piezas que lo enseñan. */
export function createSound(bridge: SoundBridge, tracksPanel: TracksPanel): Sound {
  const guitar = createGuitarControls(bridge.send);
  const notices = createSoundNotices();
  const [preparationControls, gameControls] = guitar.elements;
  const [preparationNotices, gameNotices] = notices.elements;
  const panel = createSoundPanel(bridge.send, preparationNotices, preparationControls);

  let isFirstState = true;
  bridge.onInputLevel(guitar.showLevel);
  bridge.onState((state) => {
    panel.show(state);
    guitar.show(state);
    notices.show(state.notices);
    if (isFirstState) tracksPanel.setOpen(state.tracksPanelOpen);
    isFirstState = false;
  });

  return { panel: panel.element, gameControls, gameNotices };
}
