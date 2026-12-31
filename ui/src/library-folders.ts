import { createButton, createElementWithText } from './elements';
import type { LibraryBridge, LibraryFolder, LibrarySong } from './library-bridge';
import { ALL_SONGS_NAME, isValidFolderName, sortFolders, UNFILED_NAME } from './library-list';

/** Lo que se está viendo: una carpeta, por su `id`, o uno de los dos apartados que no lo son. */
const ALL = 'all';
const UNFILED = 'unfiled';

export interface FolderPanelOptions {
  send: LibraryBridge['send'];
  /** El nombre escrito no vale (`false`) o sí. */
  onName(valid: boolean): void;
  /** Ha cambiado la carpeta a la vista. */
  onShow(): void;
  /** Mover las canciones marcadas. `null` es «Sin carpeta». */
  onMove(folderId: string | null): void;
}

export interface FolderPanel {
  /** La lista de carpetas y lo que se hace con ellas. */
  element: HTMLElement;
  /** El control para mover canciones. */
  mover: HTMLElement;
  update(folders: LibraryFolder[]): void;
  /** Si la canción está en la carpeta a la vista. */
  contains(song: LibrarySong): boolean;
}

export function createFolderPanel({ send, onName, onShow, onMove }: FolderPanelOptions): FolderPanel {
  let folders: LibraryFolder[] = [];
  let shown = ALL;
  /** La carpeta, con su nombre, que se puso en el campo de renombrar. */
  let named = '';

  const list = document.createElement('nav');
  list.setAttribute('aria-label', 'Carpetas');

  /** Manda la orden solo si el nombre escrito vale. */
  function submitName(box: HTMLInputElement, others: LibraryFolder[], accept: (name: string) => void): void {
    const name = box.value.trim();
    const valid = isValidFolderName(name, others);
    onName(valid);
    if (valid) accept(name);
  }

  const creation = createNameForm('Nueva carpeta', 'Crear carpeta', (box) =>
    submitName(box, folders, (name) => {
      send({ type: 'createFolder', name, parentId: null });
      box.value = '';
    }),
  );
  const renaming = createNameForm('Nombre de la carpeta', 'Renombrar carpeta', (box) =>
    submitName(box, folders.filter(({ id }) => id !== shown), (name) => send({ type: 'renameFolder', id: shown, name })),
  );
  const deleteButton = createButton('Borrar carpeta');
  deleteButton.addEventListener('click', () => send({ type: 'deleteFolder', id: shown }));
  renaming.element.append(deleteButton);

  const element = document.createElement('div');
  element.className = 'folders';
  element.append(list, creation.element, renaming.element);

  const target = document.createElement('select');
  const targetLabel = createElementWithText('label', 'Mover a');
  targetLabel.append(target);
  const moveButton = createButton('Mover');
  moveButton.addEventListener('click', () => onMove(target.value || null));
  const mover = document.createElement('div');
  mover.className = 'mover';
  mover.append(targetLabel, moveButton);

  function show(view: string): void {
    shown = view;
    showList();
    onShow();
  }

  function showList(): void {
    const views = [{ id: ALL, name: ALL_SONGS_NAME }, { id: UNFILED, name: UNFILED_NAME }, ...sortFolders(folders)];
    list.replaceChildren(
      ...views.map(({ id, name }) => {
        const button = createButton(name);
        button.setAttribute('aria-pressed', String(id === shown));
        button.addEventListener('click', () => show(id));
        return button;
      }),
    );
    const folder = folders.find(({ id }) => id === shown);
    renaming.element.hidden = !folder;
    // Solo si cambia la carpeta o su nombre, para no borrar lo que se esté escribiendo.
    const nowNamed = folder ? `${folder.id} ${folder.name}` : '';
    if (nowNamed !== named) renaming.box.value = folder?.name ?? '';
    named = nowNamed;
  }

  return {
    element,
    mover,
    update(newFolders) {
      folders = newFolders;
      // La que se estaba viendo se ha podido borrar.
      if (shown !== UNFILED && !folders.some(({ id }) => id === shown)) shown = ALL;
      showList();
      const chosen = target.value;
      target.replaceChildren(
        new Option(UNFILED_NAME, ''),
        ...sortFolders(folders).map(({ id, name }) => new Option(name, id)),
      );
      target.value = folders.some(({ id }) => id === chosen) ? chosen : '';
    },
    contains: ({ folderId }) => shown === ALL || (folderId ?? UNFILED) === shown,
  };
}

/** Un campo de nombre con su botón, que también se envía con Intro. */
function createNameForm(
  label: string,
  action: string,
  onSubmit: (box: HTMLInputElement) => void,
): { element: HTMLFormElement; box: HTMLInputElement } {
  const box = document.createElement('input');
  box.type = 'text';
  const boxLabel = createElementWithText('label', label);
  boxLabel.append(box);
  const button = createButton(action);
  button.type = 'submit';
  const element = document.createElement('form');
  element.append(boxLabel, button);
  element.addEventListener('submit', (event) => {
    event.preventDefault();
    onSubmit(box);
  });
  return { element, box };
}
