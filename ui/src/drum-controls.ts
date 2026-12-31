import type { DrumPad } from './drums';
import { createButton, createElementWithText } from './elements';
import type { DrumHitReading, SoundCommand, SoundState } from './sound-bridge';

/** Las piezas que se pueden asignar a un pad, en el orden en que se ofrecen. */
const PAD_NAMES: Record<DrumPad, string> = {
  kick: 'Bombo',
  snare: 'Caja',
  hiHatClosed: 'Charles cerrado',
  hiHatOpen: 'Charles abierto',
  hiHatPedal: 'Charles pisado',
  highTom: 'Tom agudo',
  midTom: 'Tom medio',
  floorTom: 'Tom de suelo',
  crash: 'Crash',
  ride: 'Ride',
};

export interface DrumControls {
  /** Lo que va en el panel Sonido debajo de la lista «Batería». */
  element: HTMLElement;
  /** «Escuchar mi batería» en el panel Sonido y en el juego. */
  buttons: [HTMLButtonElement, HTMLButtonElement];
  show(state: SoundState): void;
  /** Si se está esperando un golpe para asignar, deja de esperarlo. */
  cancelLearning(): void;
  showHit(hit: DrumHitReading): void;
}

/** «Escuchar mi batería», el último golpe y la asignación de los pads. Solo se ven con la batería conectada. */
export function createDrumControls(send: (command: SoundCommand) => void): DrumControls {
  const lastHit = document.createElement('p');
  lastHit.setAttribute('role', 'status');

  const pads = Object.keys(PAD_NAMES) as DrumPad[];
  const piece = document.createElement('select');
  piece.append(...pads.map((pad) => createElementWithText('option', PAD_NAMES[pad])));
  const pieceLabel = createElementWithText('label', 'Pieza a asignar');
  pieceLabel.append(piece);
  const learnButton = createButton('Golpear el pad');
  learnButton.addEventListener('click', () => send({ type: 'learnDrumPad', pad: pads[piece.selectedIndex]! }));
  const prompt = document.createElement('p');
  prompt.setAttribute('role', 'status');
  let isLearning = false;
  const cancelLearning = () => {
    if (isLearning) send({ type: 'learnDrumPad', pad: null });
  };
  const cancelButton = createButton('Cancelar');
  cancelButton.addEventListener('click', cancelLearning);
  const resetButton = createButton('Volver a la asignación inicial');
  resetButton.addEventListener('click', () => send({ type: 'resetDrumPads' }));

  let drumsOn = false;
  const createListenButton = () => {
    const listenButton = createButton('Escuchar mi batería');
    listenButton.hidden = true;
    listenButton.addEventListener('click', () => send({ type: 'setDrumsOn', on: !drumsOn }));
    return listenButton;
  };
  const buttons: DrumControls['buttons'] = [createListenButton(), createListenButton()];

  const assignment = document.createElement('div');
  assignment.className = 'drum-pads';
  const element = document.createElement('div');
  element.className = 'drum-controls';
  assignment.append(lastHit, pieceLabel, learnButton, prompt, cancelButton, resetButton);
  assignment.hidden = true;
  element.append(buttons[0], assignment);

  return {
    element,
    buttons,
    cancelLearning,
    show({ drums, drumLearning, drumsOn: isOn }) {
      drumsOn = isOn;
      for (const listenButton of buttons) {
        listenButton.setAttribute('aria-pressed', String(drumsOn));
        listenButton.hidden = !drums.connected;
      }
      assignment.hidden = !drums.connected;
      if (assignment.hidden) lastHit.textContent = '';
      isLearning = drumLearning !== null;
      learnButton.hidden = isLearning;
      cancelButton.hidden = !isLearning;
      prompt.textContent = drumLearning === null ? '' : `Golpea el pad de «${PAD_NAMES[drumLearning]}».`;
    },
    showHit({ pad }) {
      lastHit.textContent = `Último golpe: ${pad === null ? 'sin ninguna pieza' : PAD_NAMES[pad]}`;
    },
  };
}
