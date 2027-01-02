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
  /** Desmarcar las marcadas sin moverlas. */
  onCancel(): void;
}

export interface FolderPanel {
  /** La columna de carpetas, con lo que se hace con ellas. */
  element: HTMLElement;
  /** La barra para mover canciones. */
  mover: HTMLElement;
  /** Cuántas canciones marcadas hay a la vista. Sin ninguna, la barra no se ve. */
  showMarked(count: number): void;
  update(folders: LibraryFolder[]): void;
  /** Si la canción está en la carpeta a la vista. */
  contains(song: LibrarySong): boolean;
}

export function createFolderPanel({ send, onName, onShow, onMove, onCancel }: FolderPanelOptions): FolderPanel {
  let folders: LibraryFolder[] = [];
  let shown = ALL;
  /** Lo que hay abierto sobre la carpeta elegida: su menú o uno de los dos campos de nombre. */
  let open: 'menu' | 'subfolder' | 'renaming' | null = null;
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
  function create(box: HTMLInputElement, parentId: string | null, done: () => void): void {
    submitName(box, childFolders(folders, parentId), (name) => {
      send({ type: 'createFolder', name, parentId });
      done();
    });
  }

  const addButton = createButton('+ Nueva carpeta');
  addButton.className = 'new-folder';
  const creation = createNameForm('Nueva carpeta', 'Crear', (box) => create(box, null, () => openCreation(false)));
  creation.element.hidden = true;

  function openCreation(isOpen: boolean): void {
    if (isOpen) creation.box.value = '';
    creation.element.hidden = !isOpen;
    addButton.hidden = isOpen;
    (isOpen ? creation.box : addButton).focus();
  }
  addButton.addEventListener('click', () => openCreation(true));
  closeOnEscape(creation.element, () => openCreation(false));

  const subfolder = createNameForm('Nombre de la subcarpeta', 'Crear', (box) => {
    create(box, shown, () => {
      // Para que se vea la que se acaba de crear.
      collapsed.delete(shown);
      close();
    });
  });
  closeOnEscape(subfolder.element, () => close());

  const renaming = createNameForm('Nombre de la carpeta', 'Renombrar', (box) => {
    const parentId = folders.find(({ id }) => id === shown)?.parentId ?? null;
    const siblings = childFolders(folders, parentId).filter(({ id }) => id !== shown);
    submitName(box, siblings, (name) => {
      send({ type: 'renameFolder', id: shown, name });
      close();
    });
  });
  closeOnEscape(renaming.element, () => close());

  const deletion = createConfirmDialog(
    'folder-deletion-question',
    'Borrar',
    'Se borran también sus subcarpetas. Las canciones no se borran: pasan a «Sin carpeta».',
  );

  function askDeletion(): void {
    const id = shown;
    const remove = () => send({ type: 'deleteFolder', id });
    // Antes de preguntar, para que al cerrar la confirmación el foco vuelva al menú.
    setOpen(null, () => actions);
    // Solo pregunta si con ella se van otras carpetas.
    if (childFolders(folders, id).length === 0) remove();
    else deletion.ask(`¿Borrar «${folders.find((folder) => folder.id === id)?.name}»?`, remove);
  }

  /** El botón «⋯» de la carpeta elegida y su menú. */
  const actions = createButton('⋯');
  actions.className = 'folder-actions';
  actions.addEventListener('click', () => setOpen(open === 'menu' ? null : 'menu', () => (open ? firstAction : actions)));
  const firstAction = createButton('Crear subcarpeta');
  firstAction.addEventListener('click', () => {
    subfolder.box.value = '';
    setOpen('subfolder', () => subfolder.box);
  });
  const renameAction = createButton('Renombrar');
  renameAction.addEventListener('click', () => {
    renaming.box.value = folders.find(({ id }) => id === shown)?.name ?? '';
    setOpen('renaming', () => renaming.box);
  });
  const deleteAction = createButton('Borrar');
  deleteAction.addEventListener('click', askDeletion);
  const menu = document.createElement('div');
  menu.className = 'folder-menu';
  menu.append(firstAction, renameAction, deleteAction);
  closeOnEscape(menu, () => close());
  closeOnEscape(actions, () => close());
  document.addEventListener('click', ({ target }) => {
    if (open !== 'menu' || menu.contains(target as Node) || target === actions) return;
    setOpen(null);
  });
  // También al salir con Tab.
  document.addEventListener('focusin', ({ target, relatedTarget }) => {
    const isInMenu = (element: EventTarget | null) => element === actions || menu.contains(element as Node | null);
    // La confirmación de borrar se lleva el foco desde el menú y no lo cierra.
    if (open !== 'menu' || !isInMenu(relatedTarget) || isInMenu(target) || (target as Element).closest('dialog')) return;
    // Sin rehacer la lista: el ratón enfoca antes del clic, y el botón pulsado tiene que seguir siendo el mismo.
    open = null;
    actions.setAttribute('aria-expanded', 'false');
    menu.remove();
  });

  function setOpen(next: typeof open, focus?: () => HTMLElement): void {
    open = next;
    showList();
    focus?.().focus();
    // Con la lista larga, la columna se desplaza hasta que se ve el menú entero. jsdom no desplaza nada.
    if (next === 'menu') menu.scrollIntoView?.({ block: 'nearest' });
  }

  /** Cierra lo que haya abierto y devuelve el foco a donde se abrió. */
  function close(): void {
    const wasMenu = open === 'menu';
    setOpen(null, () => (wasMenu ? actions : shownButton()));
  }

  const shownButton = () => list.querySelector<HTMLElement>('button[aria-pressed="true"]')!;

  const element = document.createElement('div');
  element.className = 'folders';
  element.append(list, document.createElement('hr'), addButton, creation.element, deletion.element);

  const target = document.createElement('select');
  const targetLabel = createElementWithText('label', 'Mover a');
  targetLabel.append(target);
  const moveButton = createButton('Mover');
  moveButton.addEventListener('click', () => onMove(target.value || null));
  moveButton.className = 'primary';
  const cancelButton = createButton('Cancelar');
  cancelButton.addEventListener('click', onCancel);
  const markedCount = document.createElement('p');
  markedCount.setAttribute('aria-live', 'polite');
  const mover = document.createElement('div');
  mover.className = 'mover';
  mover.hidden = true;
  mover.append(markedCount, targetLabel, moveButton, cancelButton);

  function show(view: string): void {
    shown = view;
    setOpen(null);
    onShow();
  }

  /** El elemento de la lista con el botón que elige qué se ve. */
  function viewItem(id: string, name: string): HTMLLIElement {
    const button = createButton(name);
    button.className = 'folder-name';
    // Con esto se reconoce el botón al rehacer la lista.
    button.dataset.key = id;
    button.setAttribute('aria-pressed', String(id === shown));
    button.addEventListener('click', () => show(id));
    const item = document.createElement('li');
    item.append(button);
    return item;
  }

  /** La carpeta, con su botón de plegar si tiene subcarpetas y con su menú si es la elegida. */
  function folderItem({ id, name }: LibraryFolder): HTMLLIElement {
    const item = viewItem(id, name);
    const children = childFolders(folders, id);
    const subfolders = document.createElement('ul');
    subfolders.append(...children.map(folderItem));
    if (children.length > 0) {
      const toggle = createButton('');
      toggle.className = 'folder-toggle';
      toggle.dataset.key = `toggle ${id}`;
      toggle.setAttribute('aria-label', `Subcarpetas de ${name}`);
      const showSubfolders = () => {
        const expanded = !collapsed.has(id);
        toggle.textContent = expanded ? '▾' : '▸';
        toggle.setAttribute('aria-expanded', String(expanded));
        subfolders.hidden = !expanded;
      };
      // Sin rehacer la lista, para que el botón no pierda el foco.
      toggle.addEventListener('click', () => {
        if (!collapsed.delete(id)) collapsed.add(id);
        showSubfolders();
      });
      showSubfolders();
      item.append(toggle);
    }
    if (id === shown) {
      actions.setAttribute('aria-label', `Acciones de ${name}`);
      actions.setAttribute('aria-expanded', String(open === 'menu'));
      if (open === 'renaming') item.replaceChildren(renaming.element);
      else item.append(actions);
      if (open === 'menu') item.append(menu);
      if (open === 'subfolder') item.append(subfolder.element);
    }
    if (children.length > 0) item.append(subfolders);
    return item;
  }

  /** Rehace la lista sin perder el foco: lo deja en el mismo control o, si ya no está, en la carpeta a la vista. */
  function showList(): void {
    const focused = document.activeElement;
    const hadFocus = focused instanceof HTMLElement && list.contains(focused);
    rebuildList();
    if (!hadFocus) return;
    const { key } = focused.dataset;
    const again = focused.isConnected
      ? focused
      : [...list.querySelectorAll('button')].find((button) => key && button.dataset.key === key);
    // Renombrando, la elegida no tiene botón: el campo sigue conectado y no llega aquí.
    (again ?? shownButton())?.focus();
  }

  function rebuildList(): void {
    const tree = document.createElement('ul');
    tree.append(
      viewItem(ALL, ALL_SONGS_NAME),
      viewItem(UNFILED, UNFILED_NAME),
      ...childFolders(folders, null).map(folderItem),
    );
    list.replaceChildren(tree);
  }

  return {
    element,
    mover,
    showMarked(count) {
      mover.hidden = count === 0;
      markedCount.textContent = count === 1 ? '1 canción seleccionada' : `${count} canciones seleccionadas`;
    },
    update(newFolders) {
      folders = newFolders;
      // La que se estaba viendo se ha podido borrar.
      if (shown !== UNFILED && !folders.some(({ id }) => id === shown)) {
        shown = ALL;
        open = null;
      }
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

function closeOnEscape(element: HTMLElement, close: () => void): void {
  element.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    close();
  });
}

/** Un campo de nombre con su botón, que también se envía con Intro. */
function createNameForm(
  label: string,
  action: string,
  onSubmit: (box: HTMLInputElement) => void,
): { element: HTMLFormElement; box: HTMLInputElement } {
  const box = document.createElement('input');
  box.type = 'text';
  box.setAttribute('aria-label', label);
  const button = createButton(action);
  button.type = 'submit';
  const element = document.createElement('form');
  element.append(box, button);
  element.addEventListener('submit', (event) => {
    event.preventDefault();
    onSubmit(box);
  });
  return { element, box };
}
