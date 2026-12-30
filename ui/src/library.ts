import { createElementWithText } from './elements';
import type { LibraryBridge } from './library-bridge';

/** La pantalla con las canciones guardadas en la app de escritorio. */
export function createLibrary(bridge: LibraryBridge): HTMLElement {
  const selector = document.createElement('input');
  selector.type = 'file';
  selector.accept = '.gp3,.gp4,.gp5,.gpx,.gp';

  const label = createElementWithText('label', 'Añadir canciones');
  label.className = 'add-songs';
  label.append(selector);

  const emptyExplanation = createElementWithText(
    'p',
    'Todavía no hay canciones. Añade la primera con «Añadir canciones», eligiendo archivos de Guitar Pro.',
  );
  // Hasta que la app contesta, no se sabe si está vacía.
  emptyExplanation.hidden = true;

  const element = document.createElement('section');
  element.className = 'library';
  element.setAttribute('aria-label', 'Biblioteca');
  element.append(label, emptyExplanation);

  bridge.onEvent((event) => {
    if (event.type === 'library') emptyExplanation.hidden = event.songs.length > 0;
  });
  bridge.send({ type: 'requestLibrary' });

  return element;
}
