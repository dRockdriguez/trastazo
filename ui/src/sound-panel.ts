import type { DrumControls } from './drum-controls';
import { createButton, createElementWithText } from './elements';
import { createMeter } from './guitar-controls';
import type { DeviceChoice, SoundCommand, SoundState } from './sound-bridge';

export interface SoundPanel {
  /** El botón «Sonido», lo que se ve siempre debajo de él y el panel. */
  element: HTMLElement;
  show(state: SoundState): void;
  /** El nivel de entrada, de 0 a 1, en el medidor del botón. */
  showLevel(peak: number): void;
  /** Pone otro botón junto a «Sonido», siempre a la vista. */
  addToBar(button: HTMLElement): void;
  /** Pone otro aviso con los de sonido, a la vista aunque el panel esté cerrado. */
  addNotice(notice: HTMLElement): void;
  /** Cierra el panel y devuelve el foco a «Sonido». Dice si estaba abierto. */
  close(): boolean;
  /** Si es el panel o algo de dentro. */
  contains(target: EventTarget | null): boolean;
}

/**
 * El Sonido de la preparación. `notices` va debajo del botón, para verlos con el panel cerrado, y
 * `guitarControls` y `drumControls`, dentro del panel.
 */
export function createSoundPanel(
  send: (command: SoundCommand) => void,
  notices: HTMLElement,
  guitarControls: HTMLElement,
  drumControls: DrumControls,
): SoundPanel {
  const input = createChoiceList('Entrada', (id) => id !== null && send({ type: 'setInput', id }));
  const output = createChoiceList('Salida', (id) => id !== null && send({ type: 'setOutput', id }));
  const drums = createChoiceList('Batería', (id) => id !== null && send({ type: 'setDrums', id }));
  const plugin = createChoiceList('Plugin', (id) => send({ type: 'selectPlugin', id }));

  const windowButton = createButton('Abrir la ventana del plugin');
  windowButton.disabled = true;
  windowButton.addEventListener('click', () => send({ type: 'openPluginWindow' }));
  const loading = document.createElement('p');
  loading.setAttribute('role', 'status');
  let failedInput: string | null = null;
  // Elegir en la lista lo que ya está elegido no manda nada.
  const retryButton = createButton('Volver a intentarlo');
  retryButton.hidden = true;
  retryButton.addEventListener('click', () => {
    if (failedInput !== null) send({ type: 'setInput', id: failedInput });
  });
  const pluginRow = document.createElement('div');
  pluginRow.className = 'plugin';
  pluginRow.append(plugin.element, windowButton);

  const openButton = createButton('Sonido');
  openButton.addEventListener('click', () => {
    if (panel.hidden) setOpen(true);
    else closeAndFocus();
  });
  const meter = createMeter();
  const bar = document.createElement('div');
  bar.className = 'sound-bar';
  bar.append(openButton, meter.element);

  const closeButton = createButton('Cerrar');
  closeButton.addEventListener('click', closeAndFocus);
  const heading = document.createElement('header');
  heading.append(createElementWithText('h2', 'Sonido'), closeButton);

  const panel = document.createElement('section');
  panel.className = 'sound';
  panel.setAttribute('aria-label', 'Sonido');
  // Un clic en el título o en un hueco deja el foco en el panel, y no en la preparación, donde Enter tocaría.
  panel.tabIndex = -1;
  panel.append(heading, input.element, output.element, pluginRow, guitarControls, drums.element, drumControls.element);

  const element = document.createElement('div');
  element.className = 'sound-corner';
  element.append(bar, notices, retryButton, loading, panel);
  setOpen(false);

  function setOpen(open: boolean): void {
    panel.hidden = !open;
    // Con el panel cerrado no se ve que se está esperando un golpe.
    if (!open) drumControls.cancelLearning();
    openButton.setAttribute('aria-expanded', String(open));
  }

  function closeAndFocus(): void {
    setOpen(false);
    openButton.focus();
  }

  return {
    element,
    showLevel: meter.show,
    addToBar: (button) => bar.prepend(button),
    addNotice: (notice) => void panel.before(notice),
    close() {
      const wasOpen = !panel.hidden;
      if (!wasOpen) return false;
      closeAndFocus();
      return true;
    },
    contains: (target) => target instanceof Node && panel.contains(target),
    show(state) {
      input.show(...deviceChoices(state.input, 'Elige una entrada'));
      output.show(...deviceChoices(state.output, 'Elige una salida'));
      plugin.show(...pluginChoices(state));
      drums.show(...deviceChoices(state.drums, 'Elige una batería'));
      const failed = state.notices.some(({ code }) => code === 'deviceFailed');
      failedInput = failed ? (state.input.selected?.id ?? null) : null;
      retryButton.hidden = failedInput === null;
      const { status } = state.plugin;
      windowButton.disabled = status !== 'ready';
      loading.textContent = status === 'loading' ? 'Cargando el plugin…' : '';
    },
  };
}

interface Choice {
  id: string | null;
  text: string;
  /** Pide elegir. No se puede elegir ella misma. */
  isPrompt?: boolean;
}

/** Las opciones de una lista y cuál está elegida. */
type Choices = [choices: Choice[], selected: Choice | undefined];

function deviceChoices({ selected, connected, options }: DeviceChoice, prompt: string): Choices {
  const choices: Choice[] = options.map(({ id, name }) => ({ id, text: name }));
  let chosen = choices.find(({ id }) => id === selected?.id);
  if (!chosen) {
    chosen = selected
      ? { id: selected.id, text: connected ? selected.name : `${selected.name} (no conectada)` }
      : { id: null, text: prompt, isPrompt: true };
    choices.unshift(chosen);
  }
  return [choices, chosen];
}

function pluginChoices({ plugins, plugin }: SoundState): Choices {
  const choices: Choice[] = [
    { id: null, text: 'Sin plugin' },
    ...plugins.map(({ id, name, format }) => ({ id, text: `${name} (${format})` })),
  ];
  if (plugin.status !== 'unavailable') return [choices, choices.find(({ id }) => id === plugin.selected)];
  const prompt: Choice = { id: null, text: 'Elige un plugin', isPrompt: true };
  return [[prompt, ...choices], prompt];
}

interface ChoiceList {
  element: HTMLElement;
  show(...choices: Choices): void;
}

function createChoiceList(name: string, onChoose: (id: string | null) => void): ChoiceList {
  let shown: Choice[] = [];
  const control = document.createElement('select');
  control.addEventListener('change', () => onChoose(shown[control.selectedIndex]!.id));
  const element = createElementWithText('label', name);
  element.append(control);
  return {
    element,
    show(choices, selected) {
      // La lista puede estar abierta: solo se rehace si cambian sus opciones.
      if (JSON.stringify(choices) !== JSON.stringify(shown)) {
        control.replaceChildren(...choices.map(createOption));
        shown = choices;
      }
      const index = selected ? choices.indexOf(selected) : -1;
      if (control.selectedIndex !== index) control.selectedIndex = index;
    },
  };
}

function createOption({ text, isPrompt = false }: Choice): HTMLOptionElement {
  const option = createElementWithText('option', text);
  option.disabled = isPrompt;
  return option;
}
