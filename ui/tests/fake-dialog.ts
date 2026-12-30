/** Ni oculto ni dentro de un `<dialog>` cerrado, que el navegador tampoco enseña. */
export const isVisible = (element: Element) =>
  element.isConnected && !element.closest('[hidden], dialog:not([open])');

interface Modal {
  dialog: HTMLDialogElement;
  /** Lo que tenía el foco al abrirlo. */
  opener: Element | null;
  /** Ya se ha evitado una vez que Escape lo cierre. */
  resisted: boolean;
}

let modals: Modal[] = [];
const topModal = () => modals.filter(({ dialog }) => dialog.isConnected && dialog.open).at(-1);

/** jsdom no tiene `showModal` ni `close`. Aquí hacen lo mismo que en el navegador con el foco. */
export function installFakeDialogs(): void {
  modals = [];
  Object.assign(HTMLDialogElement.prototype, {
    showModal(this: HTMLDialogElement) {
      if (!this.isConnected || this.open) throw new DOMException('', 'InvalidStateError');
      modals.push({ dialog: this, opener: document.activeElement, resisted: false });
      this.open = true;
      const first = this.querySelector<HTMLElement>('[autofocus]') ?? this.querySelector<HTMLElement>('button:enabled');
      (first ?? this).focus();
    },
    close(this: HTMLDialogElement) {
      if (!this.open) return;
      this.open = false;
      const opener = modals.find(({ dialog }) => dialog === this)?.opener;
      modals = modals.filter(({ dialog }) => dialog !== this);
      if (opener instanceof HTMLElement) opener.focus();
      queueMicrotask(() => this.dispatchEvent(new Event('close')));
    },
  });
}

/** Si se puede usar con el ratón o el teclado: lo de fuera de un diálogo modal, no. */
export function isReachable(element: Element): boolean {
  const modal = topModal();
  return (
    isVisible(element) &&
    !element.matches(':disabled, [aria-disabled="true"]') &&
    !element.closest('[inert]') &&
    (!modal || modal.dialog.contains(element))
  );
}

export function pressKey(key: string): boolean {
  const target = document.activeElement ?? document.body;
  return target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
}

/** Como en Chrome, evitar el aviso `cancel` solo sirve la primera vez: con otro Escape seguido, el diálogo se cierra. */
export function pressEscape(): void {
  if (!pressKey('Escape')) return;
  const modal = topModal();
  if (!modal || modal.dialog.getAttribute('closedby') === 'none') return;
  const isAllowed = modal.dialog.dispatchEvent(new Event('cancel', { cancelable: !modal.resisted }));
  modal.resisted = true;
  if (isAllowed) modal.dialog.close();
}
