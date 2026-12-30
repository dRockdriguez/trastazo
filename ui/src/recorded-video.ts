import { createButton, createElementWithText } from './elements';

const SAVE_FAILED = 'No se ha podido guardar el vídeo. Vuelve a intentarlo o elige otra carpeta.';

export interface RecordedVideoOptions {
  onSave(): void;
  onDiscard(): void;
}

/** La vista del vídeo por decidir. Tapa la página entera, y solo se cierra con `close`. */
export interface RecordedVideoView {
  /** Va en la página, fuera de las dos pantallas. */
  element: HTMLDialogElement;
  open(url: string): void;
  /** No se ha elegido dónde guardarlo. */
  saveCancelled(): void;
  saveFailed(): void;
  /** El vídeo ya no existe. */
  close(): void;
}

export function createRecordedVideo({ onSave, onDiscard }: RecordedVideoOptions): RecordedVideoView {
  const title = createElementWithText('h2', 'Tu vídeo');
  title.id = 'recorded-video-title';
  const video = document.createElement('video');
  video.controls = true;
  video.playsInline = true;
  const notice = document.createElement('p');
  notice.setAttribute('role', 'status');
  const saveButton = createButton('Guardar');
  const discardButton = createButton('Descartar');
  const footer = document.createElement('footer');
  footer.append(notice, saveButton, discardButton);

  const element = document.createElement('dialog');
  element.className = 'recorded-video';
  element.setAttribute('aria-labelledby', title.id);
  // Para que pueda recibir el foco mientras los botones están bloqueados.
  element.tabIndex = -1;
  element.append(title, video, footer);

  // Escape no la cierra. Evitar `cancel` no basta: Chrome cierra el diálogo con el segundo Escape seguido.
  element.setAttribute('closedby', 'none');
  element.addEventListener('cancel', (event) => event.preventDefault());
  element.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') event.preventDefault();
  });

  /** Dónde sigue el vídeo cuando se vuelve a cargar, en segundos. */
  let resumeAt = 0;
  video.addEventListener('loadedmetadata', () => {
    if (resumeAt > 0) video.currentTime = resumeAt;
  });

  saveButton.addEventListener('click', () => decide(onSave));
  discardButton.addEventListener('click', () => decide(onDiscard));

  function decide(action: () => void): void {
    showNotice('');
    // Antes de bloquear los botones: el que se ha pulsado perdería el foco.
    element.focus();
    setBlocked(true);
    action();
  }

  function setBlocked(blocked: boolean): void {
    saveButton.disabled = blocked;
    discardButton.disabled = blocked;
  }

  function showNotice(text: string): void {
    notice.textContent = text;
    notice.hidden = text === '';
  }

  /** Vuelve a dejar decidir. Al intentar guardarlo, la app ha podido dejar de servir el vídeo: hay que cargarlo otra vez. */
  function resume(text: string): void {
    // Si aún se estaba cargando, `currentTime` es 0.
    if (video.readyState > 0) resumeAt = video.currentTime;
    video.load();
    showNotice(text);
    setBlocked(false);
  }

  return {
    element,
    open(url) {
      resumeAt = 0;
      video.src = url;
      showNotice('');
      setBlocked(false);
      element.showModal();
    },
    saveCancelled: () => resume(''),
    saveFailed: () => resume(SAVE_FAILED),
    close() {
      if (!element.open) return;
      video.removeAttribute('src');
      // Sin esto, quitar la dirección no suelta el archivo.
      video.load();
      element.close();
    },
  };
}
