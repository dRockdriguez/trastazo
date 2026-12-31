import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createUpdateBridge, type UpdateCommand, type UpdateState } from '../src/update-bridge';
import { openAppWindow } from './update-helpers';

/** Los mismos ejemplos que leen los tests de `desktop/`, para que los dos lados no se separen. */
const readExample = (file: string): unknown =>
  JSON.parse(readFileSync(join(import.meta.dirname, '../../desktop/protocol', file), 'utf8'));

const COMMANDS: UpdateCommand[] = [{ type: 'requestUpdateState' }, { type: 'showUpdate' }];

const STATES: UpdateState[] = [
  { version: null, needsMove: false },
  { version: '0.3.0', needsMove: false },
  { version: null, needsMove: true },
];

describe('Puente de actualizaciones con la app de escritorio', () => {
  it('Página en el navegador: sin la app, no hay puente', () => {
    expect(createUpdateBridge(window)).toBeNull();
  });

  it('las órdenes y los estados son los de los ejemplos', () => {
    expect(readExample('update-commands.json')).toEqual(COMMANDS);
    expect(readExample('update-state.json')).toEqual(STATES);
  });

  it('al escuchar pide el estado, y recibe todos en orden', () => {
    const app = openAppWindow();
    const received: UpdateState[] = [];

    createUpdateBridge(app.target)!.onState((state) => received.push(state));
    for (const state of STATES) app.emit('updateState', state);

    expect(app.sent).toEqual([{ name: 'updateCommand', data: { type: 'requestUpdateState' } }]);
    expect(received).toEqual(STATES);
  });

  it('manda la orden como en el ejemplo', () => {
    const app = openAppWindow();

    createUpdateBridge(app.target)!.send({ type: 'showUpdate' });

    expect(app.sent).toEqual([{ name: 'updateCommand', data: { type: 'showUpdate' } }]);
  });
});
