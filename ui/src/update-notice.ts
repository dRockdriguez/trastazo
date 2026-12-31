import { createButton } from './elements';
import type { UpdateBridge } from './update-bridge';
import './update-notice.css';

/** El aviso de la biblioteca y de la preparación: hay una versión nueva, o hay que mover la app para poder actualizarla. */
export function createUpdateNotice(bridge: UpdateBridge): HTMLElement {
  const message = document.createElement('p');
  const update = createButton('Actualizar');
  update.addEventListener('click', () => bridge.send({ type: 'showUpdate' }));

  const element = document.createElement('div');
  element.className = 'update-notice';
  element.setAttribute('role', 'status');
  element.hidden = true;
  element.append(message, update);

  bridge.onState(({ version, needsMove }) => {
    message.textContent = needsMove
      ? 'Para poder actualizar Trastazo, arrástralo a Aplicaciones y ábrelo desde allí.'
      : `Está disponible la versión ${version}.`;
    update.hidden = needsMove;
    element.hidden = !needsMove && version === null;
  });
  return element;
}
