import { createButton, createElementWithText, createLabeledControl } from './elements';
import type { Track } from './score-reader';
import type { NoticeCode, SoundCommand, SoundState, TunerReading } from './sound-bridge';
import { createSoundNotices } from './sound-notices';
import {
  createSmoothing,
  readPitch,
  stringsFor,
  trackTuning,
  tunerStrings,
  verdictOf,
  type Instrument,
  type TunerString,
} from './tuning';

/** Los avisos que explican por qué no se puede oír el instrumento. */
const LISTENING_NOTICES: NoticeCode[] = [
  'chooseDevices',
  'chooseInput',
  'chooseOutput',
  'permissionDenied',
  'inputMissing',
  'outputMissing',
  'deviceFailed',
];

export interface Tuner {
  /** Va en la página, fuera de las pantallas. */
  element: HTMLDialogElement;
  /** `track` es la pista elegida para tocar, si hay alguna. */
  open(track: Track | null): void;
  /** Con cada estado: sin poder escuchar, dice por qué. */
  show(state: SoundState): void;
  /** Lo que oye la app. Con el afinador cerrado no hace nada. */
  receive(reading: TunerReading): void;
}

/** El afinador: un diálogo encima de la pantalla en la que se abre. Se cierra con «Cerrar» o con Esc. */
export function createTuner(send: (command: SoundCommand) => void): Tuner {
  const title = createElementWithText('h2', 'Afinador');
  title.id = 'tuner-title';
  const closeButton = createButton('Cerrar');
  const heading = document.createElement('header');
  heading.append(title, closeButton);

  const { element: chooser, guitar } = createInstrumentChooser((chosen) => {
    instrument = chosen;
    showStrings();
  });
  const list = document.createElement('ul');
  list.className = 'tuner-strings';

  const notices = createSoundNotices();
  const notice = notices.elements[0];
  let canListen = false;
  const needle = createNeedle();
  const readingText = document.createElement('p');
  readingText.className = 'tuner-reading';

  let track: Track | null = null;
  let instrument: Instrument = 'guitar';
  /** La cuerda fijada, o null. */
  let pinned: number | null = null;
  let strings: number[] = [];
  let buttons: StringButton[] = [];
  let smooth = createSmoothing();
  /** La frecuencia que se muestra, o null si no suena ninguna nota. */
  let heard: number | null = null;

  /** Empieza de cero con las cuerdas que se piden: sin medida, sin marcas y sin ninguna fijada. */
  function showStrings(): void {
    strings = stringsFor(track, instrument);
    pinned = null;
    heard = null;
    smooth = createSmoothing();
    buttons = tunerStrings(strings).map((string) =>
      createStringButton(string, () => {
        pinned = pinned === string.index ? null : string.index;
        for (const each of buttons) each.element.setAttribute('aria-pressed', String(each.string.index === pinned));
        showReading();
      }),
    );
    list.replaceChildren(
      ...buttons.map(({ element }) => {
        const item = document.createElement('li');
        item.append(element);
        return item;
      }),
    );
    showReading();
  }

  /** La aguja y el texto de la medida y, en su cuerda, si está afinada. */
  function showReading(): void {
    if (heard === null) {
      needle.hide();
      readingText.textContent = '';
      return;
    }
    const { index, cents } = readPitch(heard, strings, pinned);
    const { string, showTuned } = buttons.find((each) => each.string.index === index)!;
    const verdict = verdictOf(cents);
    const sign = cents > 0 ? '+' : cents < 0 ? '−' : '';
    const difference = `${sign}${Math.abs(cents)} ${Math.abs(cents) === 1 ? 'centésima' : 'centésimas'}`;
    needle.show(cents, difference);
    readingText.replaceChildren(
      createElementWithText('strong', `${string.number}.ª ${string.name}`),
      ' ',
      createElementWithText('span', difference),
      ' ',
      createElementWithText('em', verdict),
    );
    readingText.classList.toggle('tuned', verdict === 'Afinada');
    showTuned(verdict === 'Afinada');
  }

  const element = document.createElement('dialog');
  element.className = 'tuner';
  element.setAttribute('aria-labelledby', title.id);
  element.append(heading, notice, chooser, list, needle.element, readingText);

  closeButton.addEventListener('click', () => element.close());
  element.addEventListener('close', () => send({ type: 'setTunerOpen', open: false }));

  return {
    element,
    open(chosen) {
      track = chosen;
      chooser.hidden = trackTuning(track) !== null;
      instrument = 'guitar';
      guitar.checked = true;
      showStrings();
      send({ type: 'setTunerOpen', open: true });
      element.showModal();
    },
    show(state) {
      canListen = state.canListen;
      const shown = canListen ? [] : state.notices.filter(({ code }) => LISTENING_NOTICES.includes(code));
      notices.show(shown, state.system);
      if (canListen) return;
      // La medida de antes ya no vale.
      heard = smooth(null);
      showReading();
    },
    receive({ hz }) {
      if (!element.open || !canListen) return;
      heard = smooth(hz);
      showReading();
    },
  };
}

interface StringButton {
  element: HTMLButtonElement;
  string: TunerString;
  /** Deja la cuerda señalada como afinada, o le quita la marca. */
  showTuned(tuned: boolean): void;
}

function createStringButton(string: TunerString, onClick: () => void): StringButton {
  const element = createButton(`${string.number}.ª ${string.name}`);
  element.setAttribute('aria-pressed', 'false');
  element.addEventListener('click', onClick);
  const mark = document.createElement('span');
  element.append(mark);
  return {
    element,
    string,
    showTuned(tuned) {
      element.classList.toggle('tuned', tuned);
      const text = tuned ? ' ✓ Afinada' : '';
      if (mark.textContent !== text) mark.textContent = text;
    },
  };
}

/** La aguja llega hasta aquí por cada lado, en centésimas. */
const NEEDLE_RANGE = 50;

/** La aguja, de −50 a +50 centésimas: pasada de ahí, se queda en el extremo. */
function createNeedle() {
  const element = document.createElement('div');
  element.className = 'tuner-needle';
  element.setAttribute('role', 'meter');
  element.setAttribute('aria-label', 'Desviación');
  element.setAttribute('aria-valuemin', String(-NEEDLE_RANGE));
  element.setAttribute('aria-valuemax', String(NEEDLE_RANGE));
  element.append(document.createElement('div'));
  return {
    element,
    show(cents: number, text: string): void {
      const value = Math.min(NEEDLE_RANGE, Math.max(-NEEDLE_RANGE, cents));
      element.hidden = false;
      element.setAttribute('aria-valuenow', String(value));
      element.setAttribute('aria-valuetext', text);
      element.style.setProperty('--position', `${50 + (value / NEEDLE_RANGE) * 50}%`);
    },
    hide(): void {
      element.hidden = true;
    },
  };
}

/** «Guitarra» o «Bajo», para cuando no lo dice ninguna pista. */
function createInstrumentChooser(onChoose: (instrument: Instrument) => void) {
  const element = document.createElement('fieldset');
  element.className = 'tuner-instrument';
  element.append(createElementWithText('legend', 'Instrumento'));
  const [guitar, bass] = (['Guitarra', 'Bajo'] as const).map((text) => {
    const option = createLabeledControl('radio', text, text);
    option.control.name = 'tuner-instrument';
    element.append(option.element);
    return option.control;
  }) as [HTMLInputElement, HTMLInputElement];
  guitar.addEventListener('change', () => onChoose('guitar'));
  bass.addEventListener('change', () => onChoose('bass'));
  return { element, guitar };
}
