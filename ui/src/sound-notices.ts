import { createElementWithText } from './elements';
import type { Notice, NoticeCode, SoundState } from './sound-bridge';

type System = SoundState['system'];

const PERMISSION_DENIED: Record<System, string> = {
  mac: 'macOS no deja que la app oiga tu guitarra. Dale permiso en Ajustes del Sistema, en Privacidad y seguridad, Micrófono.',
  windows:
    'Windows no deja que la app oiga tu guitarra. Dale permiso en Configuración, en Privacidad y seguridad (en Windows 10, Privacidad), Micrófono, también para las aplicaciones de escritorio, y vuelve a abrir Trastazo.',
};

const COMPUTER: Record<System, string> = { mac: 'Mac', windows: 'PC' };

const TEXTS: Record<NoticeCode, (name: string, system: System) => string> = {
  chooseDevices: () => 'Para oír la canción, elige la salida en Sonido. Para oír tu guitarra, elige también la entrada.',
  chooseInput: () => 'Para oír tu guitarra, elige la entrada en Sonido.',
  chooseOutput: () => 'Para oír la canción y tu guitarra, elige la salida en Sonido.',
  permissionDenied: (_name, system) => PERMISSION_DENIED[system],
  inputMissing: (name) => `La entrada "${name}" no está conectada. Enchúfala o elige otra en Sonido.`,
  outputMissing: (name) => `La salida "${name}" no está conectada. Enchúfala o elige otra en Sonido.`,
  deviceFailed: (name) => `No se ha podido abrir "${name}". Vuelve a intentarlo o elige otra en Sonido.`,
  feedbackRisk: (_name, system) =>
    `El micrófono y los altavoces del ${COMPUTER[system]} se pueden acoplar y dar un pitido fuerte. Es mejor usar auriculares.`,
  pluginMissing: (name) => `No se encuentra el plugin "${name}". Puedes elegir otro o tocar sin plugin.`,
  pluginFailed: (name) => `No se ha podido cargar el plugin "${name}".`,
  pluginCrashed: (name) =>
    `La app se cerró mientras cargaba el plugin "${name}", y esta vez no lo ha cargado. Puedes volver a elegirlo o elegir otro.`,
  pluginNotEffect: (name) => `El plugin "${name}" no sirve para la guitarra, porque no es un efecto.`,
  drumsMissing: (name) => `La batería "${name}" se ha desconectado. Vuelve a conectarla o elige otra en Sonido.`,
  drumsFailed: (name) =>
    `No se ha podido abrir la batería "${name}". Comprueba que no la usa otro programa y vuelve a conectarla, o elige otra en Sonido.`,
};

export interface SoundNotices {
  /** Los de la preparación y los del juego, siempre los mismos. */
  elements: [HTMLElement, HTMLElement];
  show(notices: Notice[], system: System): void;
}

export function createSoundNotices(): SoundNotices {
  const elements: [HTMLElement, HTMLElement] = [createList(), createList()];
  let shown = '';
  return {
    elements,
    show(notices, system) {
      const texts = notices.map(({ code, name = '' }) => TEXTS[code](name, system));
      // Si no cambian, no se tocan, para que el lector de pantalla no los repita.
      if (texts.join('\n') === shown) return;
      shown = texts.join('\n');
      for (const element of elements) {
        element.replaceChildren(...texts.map((text) => createElementWithText('p', text)));
      }
    },
  };
}

function createList(): HTMLElement {
  const element = document.createElement('div');
  element.className = 'sound-notices';
  element.setAttribute('role', 'status');
  return element;
}
