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
  const input = createChoiceList('Entrada', ({ id, group }) => {
    if (id !== null) send({ type: group === 'MIDI' ? 'setDrums' : 'setInput', id });
  });
  const output = createChoiceList('Salida', ({ id }) => id !== null && send({ type: 'setOutput', id }));
  const plugin = createChoiceList('Plugin', ({ id }) => send({ type: 'selectPlugin', id }));

  const windowButton = createButton('Abrir la ventana del plugin');
  windowButton.disabled = true;
  windowButton.addEventListener('click', () => send({ type: 'openPluginWindow' }));
  const loading = document.createElement('p');
  loading.setAttribute('role', 'status');
  let retry: SoundCommand | null = null;
  // Elegir en la lista lo que ya está elegido no manda nada.
  const retryButton = createButton('Volver a intentarlo');
  retryButton.hidden = true;
  retryButton.addEventListener('click', () => {
    if (retry) send(retry);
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
  panel.append(heading, input.element, output.element, pluginRow, drumControls.element, guitarControls);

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
      input.show(...inputChoices(state));
      output.show(...deviceChoices(state.output, 'Elige una salida'));
      plugin.show(...pluginChoices(state));
      const failed = state.notices.some(({ code }) => code === 'deviceFailed');
      retry = failed ? retryCommand(state) : null;
      retryButton.hidden = retry === null;
      pluginRow.hidden = state.inputKind === 'midi';
      const { status } = state.plugin;
      windowButton.disabled = status !== 'ready';
      loading.textContent = status === 'loading' && state.inputKind !== 'midi' ? 'Cargando el plugin…' : '';
    },
  };
}

/** Con una batería, la entrada de audio no se usa: reenviarla cambiaría la entrada elegida. */
function retryCommand({ inputKind, input, output }: SoundState): SoundCommand | null {
  const isMidi = inputKind === 'midi';
  const id = (isMidi ? output : input).selected?.id;
  return id === undefined ? null : { type: isMidi ? 'setOutput' : 'setInput', id };
}

interface Choice {
  id: string | null;
  text: string;
  /** El grupo de la lista en el que va, si va en alguno. */
  group?: 'Audio' | 'MIDI';
  /** Pide elegir. No se puede elegir ella misma. */
  isPrompt?: boolean;
}

/** Las opciones de una lista y cuál está elegida. */
type Choices = [choices: Choice[], selected: Choice | undefined];

/** Las entradas de audio y las MIDI en una sola lista, cada clase en su grupo. */
function inputChoices({ inputKind, input, drums }: SoundState): Choices {
  const isMidi = inputKind === 'midi';
  const used = isMidi ? drums : input;
  const [own, chosen] = deviceChoices(used, 'Elige una entrada', isMidi ? 'MIDI' : 'Audio');
  const audio = isMidi ? deviceOptions(input.options, 'Audio') : own;
  const midi = isMidi ? own : deviceOptions(drums.options, 'MIDI');
  const all = [...audio, ...midi];
  // Lo que pide elegir va arriba del todo, fuera de los grupos.
  return [[...all.filter(({ group }) => !group), ...all.filter(({ group }) => group)], chosen];
}

const deviceOptions = (options: DeviceChoice['options'], group?: Choice['group']): Choice[] =>
  options.map(({ id, name }) => ({ id, text: name, group }));

function deviceChoices(
  { selected, connected, options }: DeviceChoice,
  prompt: string,
  group?: Choice['group'],
): Choices {
  const choices = deviceOptions(options, group);
  let chosen = choices.find(({ id }) => id === selected?.id);
  if (!chosen) {
    chosen = selected
      ? { id: selected.id, text: connected ? selected.name : `${selected.name} (no conectada)`, group }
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

function createChoiceList(name: string, onChoose: (choice: Choice) => void): ChoiceList {
  let shown: Choice[] = [];
  const control = document.createElement('select');
  control.addEventListener('change', () => onChoose(shown[control.selectedIndex]!));
  const element = createElementWithText('label', name);
  element.append(control);
  return {
    element,
    show(choices, selected) {
      // La lista puede estar abierta: solo se rehace si cambian sus opciones.
      if (JSON.stringify(choices) !== JSON.stringify(shown)) {
        control.replaceChildren(...createOptions(choices));
        shown = choices;
      }
      const index = selected ? choices.indexOf(selected) : -1;
      if (control.selectedIndex !== index) control.selectedIndex = index;
    },
  };
}

/** Las opciones, con las seguidas de un mismo grupo dentro de él. */
function createOptions(choices: Choice[]): HTMLElement[] {
  const elements: HTMLElement[] = [];
  let group: HTMLOptGroupElement | null = null;
  for (const choice of choices) {
    const option = createOption(choice);
    if (choice.group === undefined) {
      elements.push(option);
      continue;
    }
    if (group?.label !== choice.group) {
      group = document.createElement('optgroup');
      group.label = choice.group;
      elements.push(group);
    }
    group.append(option);
  }
  return elements;
}

function createOption({ text, isPrompt = false }: Choice): HTMLOptionElement {
  const option = createElementWithText('option', text);
  option.disabled = isPrompt;
  return option;
}
