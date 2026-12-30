import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRecordedVideo } from '../src/recorded-video';
import { installFakeDialogs, isReachable, isVisible, pressEscape } from './fake-dialog';

// createRecordedVideo ({ onSave, onDiscard }): la vista del vídeo por decidir. No habla con la app, solo avisa.
//   element          Va en la página, fuera de las dos pantallas.
//   open(url)        Enseña ese vídeo.
//   saveCancelled()  No se ha elegido dónde guardarlo.
//   saveFailed()     No se ha podido guardar.
//   close()          El vídeo ya no existe: suelta su dirección.

const URL_1 = 'http://127.0.0.1:1/uno';
const URL_2 = 'http://127.0.0.1:1/dos';

/** Cada vez que se carga un vídeo, si tenía dirección. Sin `load`, quitarla no suelta el archivo. */
let loads: boolean[];

beforeEach(() => {
  installFakeDialogs();
  loads = [];
  // jsdom no carga vídeos.
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(function (this: HTMLMediaElement) {
    loads.push(this.hasAttribute('src'));
  });
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

function mount() {
  const onSave = vi.fn();
  const onDiscard = vi.fn();
  const view = createRecordedVideo({ onSave, onDiscard });
  const outside = document.createElement('button');
  document.body.append(outside, view.element);
  outside.focus();

  const button = (name: string) => {
    const found = [...view.element.querySelectorAll('button')].find(({ textContent }) => textContent === name);
    if (!found) throw new Error(`No existe el botón "${name}"`);
    return found;
  };
  return {
    view,
    onSave,
    onDiscard,
    outside,
    button,
    /** Como con el ratón o el teclado: el botón se queda con el foco. */
    press(name: string) {
      if (!isReachable(button(name))) throw new Error(`No se puede pulsar "${name}"`);
      button(name).focus();
      button(name).click();
    },
    video: () => view.element.querySelector('video')!,
    canDecide: () => ['Guardar', 'Descartar'].map((name) => isReachable(button(name))),
    notice: () =>
      [...view.element.querySelectorAll('[role="status"], [role="alert"]')]
        .filter(isVisible)
        .map(({ textContent }) => textContent)
        .join(''),
  };
}

const focusIsUsableIn = (element: Element) =>
  element.contains(document.activeElement) && isReachable(document.activeElement!);

describe('Ver el vídeo al terminar', () => {
  it('no se ve hasta que hay un vídeo; entonces lo enseña, con sus controles y su sonido, y los dos botones', () => {
    const { view, video, canDecide, notice } = mount();
    expect(isVisible(view.element)).toBe(false);

    view.open(URL_1);

    expect(isVisible(view.element)).toBe(true);
    expect(view.element.matches('dialog, [role="dialog"]')).toBe(true);
    expect(view.element.matches('[aria-label], [aria-labelledby]')).toBe(true);
    expect(video().src).toBe(URL_1);
    expect(video().controls).toBe(true);
    expect(video().muted).toBe(false);
    expect(canDecide()).toEqual([true, true]);
    expect(notice()).toBe('');
  });

  it('el foco entra en la vista, no puede salir de ella y al cerrarla vuelve a donde estaba', () => {
    const { view, outside } = mount();

    view.open(URL_1);
    expect(focusIsUsableIn(view.element)).toBe(true);
    expect(isReachable(outside)).toBe(false);

    view.close();
    expect(isReachable(outside)).toBe(true);
    expect(document.activeElement).toBe(outside);
  });

  it('Escape no la cierra ni descarta el vídeo, aunque se pulse varias veces o mientras se guarda', () => {
    const { view, onSave, onDiscard, press } = mount();
    view.open(URL_1);
    for (let time = 0; time < 3; time++) pressEscape();
    expect(isVisible(view.element)).toBe(true);

    press('Guardar');
    for (let time = 0; time < 3; time++) pressEscape();

    expect(isVisible(view.element)).toBe(true);
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onDiscard).not.toHaveBeenCalled();
  });
});

describe('Guardar', () => {
  it('avisa una vez y bloquea los dos botones hasta la respuesta, sin perder el foco', () => {
    const { view, onSave, onDiscard, button, press, canDecide } = mount();
    view.open(URL_1);

    press('Guardar');

    expect(canDecide()).toEqual([false, false]);
    expect(focusIsUsableIn(view.element)).toBe(true);
    button('Guardar').click();
    button('Descartar').click();
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onDiscard).not.toHaveBeenCalled();
  });

  it('Cancelar: sigue abierta con el mismo vídeo, sin aviso, y se puede repetir', () => {
    const { view, onSave, press, video, canDecide, notice } = mount();
    view.open(URL_1);
    press('Guardar');

    view.saveCancelled();

    expect(isVisible(view.element)).toBe(true);
    expect(video().src).toBe(URL_1);
    expect(notice()).toBe('');
    expect(canDecide()).toEqual([true, true]);
    press('Guardar');
    expect(onSave).toHaveBeenCalledTimes(2);
  });

  it('No se puede guardar: lo dice, sigue abierta con el mismo vídeo y el aviso se quita al repetir', () => {
    const { view, onSave, press, video, canDecide, notice } = mount();
    view.open(URL_1);
    press('Guardar');

    view.saveFailed();

    expect(isVisible(view.element)).toBe(true);
    expect(video().src).toBe(URL_1);
    expect(notice()).toMatch(/guardar/i);
    expect(canDecide()).toEqual([true, true]);
    press('Guardar');
    expect(onSave).toHaveBeenCalledTimes(2);
    expect(notice()).not.toMatch(/no se ha podido/i);
  });
});

describe('Tras no guardarlo, porque la app ha podido dejar de servir el vídeo', () => {
  /** jsdom no carga vídeos: `readyState` dice si este lo está. Al cargar se vuelve al principio, como en el navegador. */
  function play(video: HTMLVideoElement, seconds: number): void {
    Object.defineProperty(video, 'readyState', { configurable: true, value: HTMLMediaElement.HAVE_ENOUGH_DATA });
    video.currentTime = seconds;
  }
  function reload(video: HTMLVideoElement): void {
    video.currentTime = 0;
    video.dispatchEvent(new Event('loadedmetadata'));
  }

  beforeEach(() => {
    let current = 0;
    vi.spyOn(HTMLMediaElement.prototype, 'currentTime', 'get').mockImplementation(() => current);
    vi.spyOn(HTMLMediaElement.prototype, 'currentTime', 'set').mockImplementation((seconds) => void (current = seconds));
  });

  it.each(['saveCancelled', 'saveFailed'] as const)('`%s`: se vuelve a cargar y sigue en el mismo punto', (answer) => {
    const { view, press, video } = mount();
    view.open(URL_1);
    play(video(), 12.5);
    press('Guardar');
    loads = [];

    view[answer]();
    expect(loads).toEqual([true]);
    expect(video().src).toBe(URL_1);
    reload(video());

    expect(video().currentTime).toBe(12.5);
  });

  it('si se repite antes de que acabe de cargar, sigue en el mismo punto, y el vídeo siguiente empieza en 0', () => {
    const { view, press, video } = mount();
    view.open(URL_1);
    play(video(), 12.5);
    press('Guardar');
    view.saveFailed();
    Object.defineProperty(video(), 'readyState', { configurable: true, value: HTMLMediaElement.HAVE_NOTHING });
    video().currentTime = 0;
    press('Guardar');
    view.saveCancelled();
    reload(video());
    expect(video().currentTime).toBe(12.5);

    view.close();
    view.open(URL_2);
    reload(video());
    expect(video().currentTime).toBe(0);
  });
});

describe('Descartar', () => {
  it('avisa una sola vez aunque se pulse dos', () => {
    const { view, onSave, onDiscard, button } = mount();
    view.open(URL_1);
    const discard = button('Descartar');

    discard.click();
    discard.click();

    expect(onDiscard).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
  });
});

describe('Al cerrarla', () => {
  it.each(['Guardar', 'Descartar'])('tras «%s», desaparece y el vídeo suelta su dirección', (decision) => {
    const { view, press, video } = mount();
    view.open(URL_1);
    const shown = video();
    press(decision);

    view.close();

    expect(isVisible(view.element)).toBe(false);
    expect(shown.hasAttribute('src')).toBe(false);
    expect(shown.querySelector('source')).toBeNull();
    expect(loads.at(-1)).toBe(false);
  });

  it.each(['Guardar', 'Descartar'])('el vídeo siguiente a «%s» se abre sin nada del anterior', (decision) => {
    const { view, press, video, canDecide, notice } = mount();
    view.open(URL_1);
    press('Guardar');
    view.saveFailed();
    press(decision);
    view.close();

    view.open(URL_2);

    expect(isVisible(view.element)).toBe(true);
    expect(video().src).toBe(URL_2);
    expect(notice()).toBe('');
    expect(canDecide()).toEqual([true, true]);
  });
});
