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
  /** Lo que va en el panel Sonido con una batería, donde iría el plugin. */
  element: HTMLElement;
  show(state: SoundState): void;
  /** Si se está esperando un golpe para asignar, deja de esperarlo. */
  cancelLearning(): void;
  showHit(hit: DrumHitReading): void;
}

/** La asignación de los pads y el último golpe. Solo se ven con la batería en uso y conectada. */
export function createDrumControls(send: (command: SoundCommand) => void): DrumControls {
  const lastHit = document.createElement('p');
  lastHit.setAttribute('role', 'status');

  const pads = Object.keys(PAD_NAMES) as DrumPad[];
  const piece = document.createElement('select');
  piece.append(...pads.map((pad) => createElementWithText('option', PAD_NAMES[pad])));
  const pieceLabel = createElementWithText('label', 'Pads');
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

  const element = document.createElement('div');
  element.className = 'drum-pads';
  element.append(pieceLabel, learnButton, prompt, cancelButton, resetButton, lastHit);
  element.hidden = true;

  return {
    element,
    cancelLearning,
    show({ inputKind, drums, drumLearning }) {
      element.hidden = inputKind !== 'midi' || !drums.connected;
      if (element.hidden) lastHit.textContent = '';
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
