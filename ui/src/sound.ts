import { createButton, createToggle, type PercentageSlider } from './elements';
import { createDrumControls } from './drum-controls';
import { createGuitarControls } from './guitar-controls';
import type { SoundBridge, SoundState } from './sound-bridge';
import { createSoundNotices } from './sound-notices';
import { createSoundPanel, type SoundPanel } from './sound-panel';
import type { TracksPanel } from './tracks-panel';
import { createTuner, type Tuner } from './tuner';
import { createVolume } from './volume';

export interface Sound {
  /** El Sonido de la preparación. */
  panel: SoundPanel;
  gameControls: HTMLElement;
  /** El botón y el volumen, para los controles del juego. */
  metronome: HTMLElement;
  /** «Escuchar mi batería», para los controles del juego: en la cabecera no cabe. */
  drumsButton: HTMLElement;
  gameNotices: HTMLElement;
  tuner: Tuner;
  /** «Afinar» en la preparación y en el juego. */
  tuneButtons: { preparation: HTMLButtonElement; game: HTMLButtonElement };
  /** El sistema en el que está abierta la app, según el último estado. */
  system(): SoundState['system'];
}

/** Todo lo que solo existe dentro de la app de escritorio. Reparte su estado entre las piezas que lo enseñan. */
export function createSound(
  bridge: SoundBridge,
  tracksPanel: TracksPanel,
  noteSpacing: PercentageSlider,
  /** Con cada estado, dice si la guitarra está encendida. */
  onGuitar: (on: boolean) => void,
  /** Con cada estado, dice si la batería está conectada. */
  onDrums: (connected: boolean) => void,
): Sound {
  const guitar = createGuitarControls(bridge.send);
  const drums = createDrumControls(bridge.send);
  const masterVolume = createVolume(
    { text: 'Principal', accessibleName: 'Volumen principal', value: 100, places: 2 },
    (volume) => bridge.send({ type: 'setMasterVolume', volume }),
  );
  const metronomeVolume = createVolume(
    { text: '', accessibleName: 'Volumen del metrónomo', value: 50, places: 1 },
    (volume) => bridge.send({ type: 'setMetronomeVolume', volume }),
  );
  const metronomeButton = createToggle('Metrónomo', true, (on) => bridge.send({ type: 'setMetronomeOn', on }));
  const metronome = createGroup('metronome', metronomeButton, ...metronomeVolume.elements);

  const notices = createSoundNotices();
  const [preparationControls, gameControls] = guitar.elements.map((element, place) =>
    createGroup('sound-controls', masterVolume.elements[place]!, element),
  ) as [HTMLElement, HTMLElement];
  const [preparationNotices, gameNotices] = notices.elements;
  const panel = createSoundPanel(bridge.send, preparationNotices, preparationControls, drums);
  const tuner = createTuner(bridge.send);
  const tuneButtons = { preparation: createButton('Afinar'), game: createButton('Afinar') };
  panel.addToBar(tuneButtons.preparation);
  gameControls.append(tuneButtons.game);

  let isFirstState = true;
  /** El primer estado llega al abrir la app, antes de que se pueda entrar en el juego. */
  let system: SoundState['system'] = 'mac';
  bridge.onInputLevel((peak) => {
    guitar.showLevel(peak);
    panel.showLevel(peak);
  });
  bridge.onTunerReading(tuner.receive);
  bridge.onDrumHit(drums.showHit);
  bridge.onState((state) => {
    system = state.system;
    panel.show(state);
    guitar.show(state);
    drums.show(state);
    tuner.show(state);
    onGuitar(state.guitarOn);
    onDrums(state.drums.connected);
    masterVolume.show(state.masterVolume);
    metronomeVolume.show(state.metronomeVolume);
    notices.show(state.notices, state.system);
    if (isFirstState) {
      tracksPanel.setOpen(state.tracksPanelOpen);
      noteSpacing.show(state.noteSpacing);
    }
    isFirstState = false;
  });

  return { panel, gameControls, gameNotices, metronome, drumsButton: drums.buttons[1], tuner, tuneButtons, system: () => system };
}

function createGroup(className: string, ...children: HTMLElement[]): HTMLElement {
  const element = document.createElement('div');
  element.className = className;
  element.append(...children);
  return element;
}
