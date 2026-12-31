import { createButton, createElementWithText } from './elements';

/**
 * La confirmación antes de borrar algo de la biblioteca. Escape la cierra, como «Cancelar».
 * `id` distingue su título del de los demás diálogos.
 */
export function createConfirmDialog(
  id: string,
  action: string,
  explanation: string,
): { element: HTMLDialogElement; ask(question: string, onConfirm: () => void): void } {
  const title = document.createElement('h2');
  title.id = id;
  const element = document.createElement('dialog');
  element.className = 'removal';
  element.setAttribute('aria-labelledby', id);

  let confirm = () => {};
  const cancelButton = createButton('Cancelar');
  cancelButton.addEventListener('click', () => element.close());
  const actionButton = createButton(action);
  actionButton.addEventListener('click', () => {
    element.close();
    confirm();
  });
  element.append(title, createElementWithText('p', explanation), cancelButton, actionButton);

  return {
    element,
    ask(question, onConfirm) {
      title.textContent = question;
      confirm = onConfirm;
      element.showModal();
    },
  };
}
