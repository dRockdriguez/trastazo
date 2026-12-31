import { createButton, createElementWithText } from './elements';
import type { LibraryBridge, LibraryFolder, LibrarySong } from './library-bridge';
import { createConfirmDialog } from './library-dialog';
import { ALL_SONGS_NAME, childFolders, folderPath, isValidFolderName, treeOrder, UNFILED_NAME } from './library-list';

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
  /** Las carpetas plegadas. No se guarda: al abrir la app están todas desplegadas. */
  const collapsed = new Set<string>();

  const list = document.createElement('nav');
  list.setAttribute('aria-label', 'Carpetas');

  /** Manda la orden solo si el nombre escrito vale. */
  function submitName(box: HTMLInputElement, others: LibraryFolder[], accept: (name: string) => void): void {
    const name = box.value.trim();
    const valid = isValidFolderName(name, others);
    onName(valid);
    if (valid) accept(name);
  }

  /** Crea la carpeta escrita dentro de `parentId`. El nombre no puede repetir el de una hermana. */
  function create(box: HTMLInputElement, parentId: string | null): void {
    submitName(box, childFolders(folders, parentId), (name) => {
      send({ type: 'createFolder', name, parentId });
      box.value = '';
    });
  }

  const creation = createNameForm('Nueva carpeta', 'Crear carpeta', (box) => create(box, null));
  const subfolderButton = createButton('Crear subcarpeta');
  subfolderButton.addEventListener('click', () => create(creation.box, shown));
  subfolderButton.hidden = true;
  creation.element.append(subfolderButton);

  const renaming = createNameForm('Nombre de la carpeta', 'Renombrar carpeta', (box) => {
    const parentId = folders.find(({ id }) => id === shown)?.parentId ?? null;
    const siblings = childFolders(folders, parentId).filter(({ id }) => id !== shown);
    submitName(box, siblings, (name) => send({ type: 'renameFolder', id: shown, name }));
  });

  const deletion = createConfirmDialog(
    'folder-deletion-question',
    'Borrar',
    'Se borran también sus subcarpetas. Las canciones no se borran: pasan a «Sin carpeta».',
  );
  const deleteButton = createButton('Borrar carpeta');
  deleteButton.addEventListener('click', () => {
    const id = shown;
    const remove = () => send({ type: 'deleteFolder', id });
    // Solo pregunta si con ella se van otras carpetas.
    if (childFolders(folders, id).length === 0) remove();
    else deletion.ask(`¿Borrar «${folders.find((folder) => folder.id === id)?.name}»?`, remove);
  });
  renaming.element.append(deleteButton);

  const element = document.createElement('div');
  element.className = 'folders';
  element.append(list, creation.element, renaming.element, deletion.element);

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

  /** El elemento de la lista con el botón que elige qué se ve. */
  function viewItem(id: string, name: string): HTMLLIElement {
    const button = createButton(name);
    button.setAttribute('aria-pressed', String(id === shown));
    button.addEventListener('click', () => show(id));
    const item = document.createElement('li');
    item.append(button);
    return item;
  }

  /** La carpeta y, si tiene subcarpetas, el botón que las pliega y despliega. */
  function folderItem({ id, name }: LibraryFolder): HTMLLIElement {
    const item = viewItem(id, name);
    const children = childFolders(folders, id);
    if (children.length === 0) return item;
    const subfolders = document.createElement('ul');
    subfolders.append(...children.map(folderItem));
    const toggle = createButton('');
    toggle.setAttribute('aria-label', `Subcarpetas de ${name}`);
    function showSubfolders(): void {
      const expanded = !collapsed.has(id);
      toggle.textContent = expanded ? '▾' : '▸';
      toggle.setAttribute('aria-expanded', String(expanded));
      subfolders.hidden = !expanded;
    }
    // Sin rehacer la lista, para que el botón no pierda el foco.
    toggle.addEventListener('click', () => {
      if (!collapsed.delete(id)) collapsed.add(id);
      showSubfolders();
    });
    showSubfolders();
    item.prepend(toggle);
    item.append(subfolders);
    return item;
  }

  function showList(): void {
    const tree = document.createElement('ul');
    tree.append(
      viewItem(ALL, ALL_SONGS_NAME),
      viewItem(UNFILED, UNFILED_NAME),
      ...childFolders(folders, null).map(folderItem),
    );
    list.replaceChildren(tree);
    const folder = folders.find(({ id }) => id === shown);
    renaming.element.hidden = !folder;
    subfolderButton.hidden = !folder;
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
        ...treeOrder(folders).map(({ id }) => {
          const route = folderPath(folders, id).map(({ name }) => name);
          return new Option(route.join(' / '), id);
        }),
      );
      target.value = folders.some(({ id }) => id === chosen) ? chosen : '';
    },
    contains: ({ folderId }) => {
      if (shown === ALL) return true;
      if (shown === UNFILED) return folderId === null;
      // Una carpeta enseña también lo de sus subcarpetas.
      return folderPath(folders, folderId).some(({ id }) => id === shown);
    },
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
