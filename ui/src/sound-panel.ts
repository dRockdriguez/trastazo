import { createButton, createElementWithText } from './elements';
import type { DeviceChoice, SoundCommand, SoundState } from './sound-bridge';

export interface SoundPanel {
  element: HTMLElement;
  show(state: SoundState): void;
}

/** El apartado Sonido de la preparación. `notices` y `guitarControls` van dentro, encima y debajo de las listas. */
export function createSoundPanel(
  send: (command: SoundCommand) => void,
  notices: HTMLElement,
  guitarControls: HTMLElement,
): SoundPanel {
  const input = createChoiceList('Entrada', (id) => id !== null && send({ type: 'setInput', id }));
  const output = createChoiceList('Salida', (id) => id !== null && send({ type: 'setOutput', id }));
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

  // Al lado del título, para que nada se mueva cuando aparece.
  const heading = document.createElement('header');
  heading.append(createElementWithText('h2', 'Sonido'), loading);

  const element = document.createElement('section');
  element.className = 'sound';
  element.setAttribute('aria-label', 'Sonido');
  element.append(
    heading,
    notices,
    retryButton,
    input.element,
    output.element,
    pluginRow,
    guitarControls,
  );

  return {
    element,
    show(state) {
      input.show(...deviceChoices(state.input, 'Elige una entrada'));
      output.show(...deviceChoices(state.output, 'Elige una salida'));
      plugin.show(...pluginChoices(state));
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
