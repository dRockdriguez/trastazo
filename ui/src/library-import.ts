import { fromBase64 } from './base64';
import { createButton, createElementWithText } from './elements';
import type { LibraryBridge, LibraryEvent } from './library-bridge';
import { songDetails, type SongDetails } from './library-song';
import { readScore } from './preparation';

/** Una importación en marcha: desde que la app empieza a buscar hasta que termina, se cancela o falla. */
interface Import {
  folder: string;
  /** Las partituras encontradas, o `null` mientras busca. */
  files: string[] | null;
  /** La que se está pidiendo o guardando. */
  next: number;
  /** Si ya se ha mandado guardar y falta la respuesta. */
  saving: boolean;
  added: number;
  present: number;
  repeated: number;
  /** Rutas de lo que no se ha podido leer y de lo que no se ha podido guardar. */
  unreadable: string[];
  unsaved: string[];
}

type ImportResult = Extract<LibraryEvent, { type: 'importResult' }>['result'];

export interface ImportDialog {
  /** El botón «Añadir carpeta». */
  button: HTMLButtonElement;
  element: HTMLDialogElement;
  receive(event: LibraryEvent): void;
}

/**
 * Añadir una carpeta completa. La página lleva el ritmo: pide las partituras de una en una, lee cada una y la manda
 * guardar. Un diálogo modal cuenta el avance y, al final, el resumen.
 */
export function createImportDialog(send: LibraryBridge['send'], onStart: () => void): ImportDialog {
  let current: Import | null = null;
  // La cancelada con una canción a medio guardar: la app la guarda igualmente y el resumen tiene que contarla.
  let cancelled: Import | null = null;

  const button = createButton('Añadir carpeta');
  button.className = 'add-folder';
  button.addEventListener('click', () => {
    onStart();
    send({ type: 'chooseImportFolder' });
  });

  const title = document.createElement('h2');
  title.id = 'import-title';
  const body = document.createElement('div');
  const action = createButton('');
  const element = document.createElement('dialog');
  element.className = 'import';
  element.setAttribute('aria-labelledby', title.id);
  element.append(...spaced([title, body, action]));

  action.addEventListener('click', () => {
    if (current) cancel(current);
    else element.close();
  });
  // Escape hace lo que «Cancelar»: la importación no sigue sin que se vea.
  element.addEventListener('cancel', (event) => {
    if (!current) return;
    event.preventDefault();
    cancel(current);
  });

  function show(heading: string, actionName: string, ...content: HTMLElement[]): void {
    title.textContent = heading;
    action.textContent = actionName;
    body.replaceChildren(...spaced(content));
  }

  function showProgress({ folder, next }: Import, files: string[]): void {
    const bar = document.createElement('progress');
    bar.max = files.length;
    bar.value = next;
    bar.setAttribute('aria-label', 'Avance');
    const count = createElementWithText('p', `Llevas ${next} de ${files.length}, faltan ${files.length - next}`);
    show(`Añadiendo «${folder}»`, 'Cancelar', bar, count);
  }

  function end(heading: string, summary: HTMLElement[]): void {
    current = null;
    send({ type: 'endImport' });
    show(heading, 'Cerrar', ...summary);
  }

  function cancel(running: Import): void {
    if (running.saving) cancelled = running;
    end('Cancelado', summaryOf(running));
  }

  function count(running: Import, result: ImportResult): void {
    if (result === 'failed') running.unsaved.push(running.files![running.next]!);
    else running[result]++;
  }

  /** Pide la siguiente o, si no quedan, termina. */
  function proceed(running: Import, files: string[]): void {
    if (running.next < files.length) {
      showProgress(running, files);
      send({ type: 'readImportFile', index: running.next });
    } else end('Carpeta añadida', summaryOf(running));
  }

  /** La pedida ya está resuelta. */
  function advance(running: Import): void {
    running.saving = false;
    running.next++;
    proceed(running, running.files!);
  }

  function sendSong(running: Import, data: string): void {
    const details = readDetails(data);
    if (details) {
      running.saving = true;
      send({ type: 'importSong', index: running.next, ...details });
    } else {
      running.unreadable.push(running.files![running.next]!);
      advance(running);
    }
  }

  function receive(event: LibraryEvent): void {
    if (event.type === 'importScanning') {
      cancelled = null;
      const counts = { next: 0, saving: false, added: 0, present: 0, repeated: 0 };
      current = { folder: event.name, files: null, ...counts, unreadable: [], unsaved: [] };
      show('Buscando partituras…', 'Cancelar');
      element.showModal();
      return;
    }
    if (cancelled && event.type === 'importResult' && event.index === cancelled.next) {
      count(cancelled, event.result);
      show('Cancelado', 'Cerrar', ...summaryOf(cancelled));
      cancelled = null;
      return;
    }
    // Sin importación en marcha, lo que llegue ya venía de camino y se ignora.
    if (!current) return;

    if (event.type === 'importScanned') {
      current.files = event.files;
      current.unreadable.push(...event.unreadable);
      if (event.files.length > 0) proceed(current, event.files);
      else end(`No hay ninguna partitura en «${current.folder}»`, pathList('No se han podido leer:', current.unreadable));
    } else if (event.type === 'writeFailed') {
      // Buscando, la app abandona si no puede crear las carpetas. Después sigue, y falla solo lo que no guarde.
      if (current.files) return;
      current = null;
      send({ type: 'endImport' });
      element.close();
    } else if (!('index' in event) || event.index !== current.next) {
      return;
    } else if (event.type === 'importFile') {
      sendSong(current, event.data);
    } else if (event.type === 'importFileFailed') {
      current.unreadable.push(current.files![current.next]!);
      advance(current);
    } else {
      count(current, event.result);
      advance(current);
    }
  }

  return { button, element, receive };
}

/** Lo que se manda guardar de la partitura, o `null` si no se puede leer. */
function readDetails(data: string): SongDetails | null {
  // Falle lo que falle con un archivo, se nombra y se sigue con los demás.
  try {
    const score = readScore(fromBase64(data));
    return score && songDetails(score);
  } catch (error) {
    console.error(error);
    return null;
  }
}

/** Con un espacio entre bloques, para que su texto no salga pegado al copiarlo o al leerlo entero. */
const spaced = (elements: HTMLElement[]) => elements.flatMap((element) => [element, ' ']);

const counted = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

function summaryOf({ added, present, repeated, unreadable, unsaved }: Import): HTMLElement[] {
  const counts = document.createElement('ul');
  counts.className = 'counts';
  const lines = [counted(added, 'añadida', 'añadidas'), counted(present, 'ya estaba', 'ya estaban')];
  if (repeated > 0) lines.push(`${counted(repeated, 'repetida', 'repetidas')} dentro de la carpeta`);
  counts.append(...spaced(lines.map((line) => createElementWithText('li', line))));
  return [counts, ...pathList('No se han podido leer:', unreadable), ...pathList('No se han podido guardar:', unsaved)];
}

/** La explicación y las rutas, o nada si no hay ninguna. */
function pathList(explanation: string, paths: string[]): HTMLElement[] {
  if (paths.length === 0) return [];
  const list = document.createElement('ul');
  list.className = 'paths';
  list.append(...spaced(paths.map((path) => createElementWithText('li', path))));
  return [createElementWithText('p', explanation), list];
}
