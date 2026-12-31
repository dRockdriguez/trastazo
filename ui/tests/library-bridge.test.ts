import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createLibraryBridge, type LibraryCommand, type LibraryEvent } from '../src/library-bridge';

/** Los mismos ejemplos que leen los tests de `desktop/`, para que los dos lados no se separen. */
const readExample = (file: string): unknown =>
  JSON.parse(readFileSync(join(import.meta.dirname, '../../desktop/protocol', file), 'utf8'));

/** Los mensajes, escritos con los tipos de la página para comprobar que son los del ejemplo. */
const COMMANDS: LibraryCommand[] = [
  { type: 'requestLibrary' },
  { type: 'addSong', fileName: 'ensayo.gp', data: 'AAEC/f7/EA==', title: '', artist: '', instruments: ['guitar', 'drums'] },
  { type: 'addSong', fileName: 'Canción del Árbol.gp5', data: 'AAEC/f7/EA==', title: 'Canción del Árbol', artist: 'Los Ejemplos', instruments: ['bass'] },
  { type: 'openSong', id: 'a1b2c3d4-0000-4000-8000-000000000001' },
  { type: 'removeSong', id: 'a1b2c3d4-0000-4000-8000-000000000001' },
  { type: 'createFolder', name: 'Rock', parentId: null },
  { type: 'createFolder', name: 'Solos', parentId: 'f0d1e2c3-0000-4000-8000-000000000001' },
  { type: 'renameFolder', id: 'f0d1e2c3-0000-4000-8000-000000000001', name: 'Directo' },
  { type: 'deleteFolder', id: 'f0d1e2c3-0000-4000-8000-000000000001' },
  { type: 'moveSongs', ids: ['a1b2c3d4-0000-4000-8000-000000000001', 'a1b2c3d4-0000-4000-8000-000000000002'], folderId: 'f0d1e2c3-0000-4000-8000-000000000001' },
  { type: 'moveSongs', ids: ['a1b2c3d4-0000-4000-8000-000000000001'], folderId: null },
  { type: 'setSongTrack', id: 'a1b2c3d4-0000-4000-8000-000000000001', track: 0 },
  { type: 'setSongTrack', id: 'a1b2c3d4-0000-4000-8000-000000000001', track: 2 },
  { type: 'recordPractice', id: 'a1b2c3d4-0000-4000-8000-000000000001', seconds: 1, completed: 0, flush: false },
  { type: 'recordPractice', id: 'a1b2c3d4-0000-4000-8000-000000000001', seconds: 0.25, completed: 1, flush: true },
  { type: 'chooseImportFolder' },
  { type: 'readImportFile', index: 0 },
  { type: 'importSong', index: 1, title: 'Canción del Árbol', artist: 'Los Ejemplos', instruments: ['bass'] },
  { type: 'endImport' },
];

const EVENTS: LibraryEvent[] = [
  { type: 'library', folders: [], songs: [] },
  { type: 'library',
    folders: [
      { id: 'f0d1e2c3-0000-4000-8000-000000000001', name: 'Rock', parentId: null },
      { id: 'f0d1e2c3-0000-4000-8000-000000000002', name: 'Solos', parentId: 'f0d1e2c3-0000-4000-8000-000000000001' },
    ],
    songs: [
      { id: 'a1b2c3d4-0000-4000-8000-000000000001', fileName: 'ensayo.gp', title: '', artist: '', instruments: ['guitar', 'drums'], folderId: null, timesPlayed: 0, secondsPlayed: 0, lastPlayedAt: null, lastTrack: null },
      { id: 'a1b2c3d4-0000-4000-8000-000000000002', fileName: 'Canción del Árbol.gp5', title: 'Canción del Árbol', artist: 'Los Ejemplos', instruments: ['bass'], folderId: 'f0d1e2c3-0000-4000-8000-000000000001', timesPlayed: 3, secondsPlayed: 3900.5, lastPlayedAt: 1_798_646_400_000, lastTrack: 1 },
    ] },
  { type: 'addResult', fileName: 'ensayo.gp', result: 'added' },
  { type: 'addResult', fileName: 'copia.gp', result: 'duplicate' },
  { type: 'addResult', fileName: 'cortado.gp', result: 'failed' },
  { type: 'songContent', id: 'a1b2c3d4-0000-4000-8000-000000000001', data: 'AAEC/f7/EA==' },
  { type: 'songUnavailable', id: 'a1b2c3d4-0000-4000-8000-000000000001' },
  { type: 'writeFailed' },
  { type: 'importScanning', name: 'Grupo' },
  { type: 'importScanned', files: ['ensayo.gp', 'Directo/Canción del Árbol.gp5'], unreadable: ['Directo/Privado'] },
  { type: 'importFile', index: 0, data: 'AAEC/f7/EA==' },
  { type: 'importFileFailed', index: 1 },
  { type: 'importResult', index: 0, result: 'added' },
  { type: 'importResult', index: 1, result: 'present' },
  { type: 'importResult', index: 2, result: 'repeated' },
  { type: 'importResult', index: 3, result: 'failed' },
];

/** Una ventana nueva por test, para que no queden escuchas de uno en otro. */
function openWindow(): Window {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  return frame.contentWindow!;
}

/** Una ventana con el puente de JUCE, y lo que haría la app al otro lado. */
function openAppWindow() {
  const target = openWindow();
  const listeners: { name: string; listener: (data: unknown) => void }[] = [];
  const sent: { name: string; data: unknown }[] = [];
  const backend = {
    addEventListener(name: string, listener: (data: unknown) => void) {
      listeners.push({ name, listener });
    },
    emitEvent(name: string, data: unknown) {
      sent.push({ name, data });
    },
  };
  Object.assign(target, { __JUCE__: { backend } });
  return {
    target,
    sent,
    emit(name: string, data: unknown) {
      for (const entry of listeners.filter((other) => other.name === name)) entry.listener(data);
    },
  };
}

afterEach(() => document.body.replaceChildren());

describe('Puente de la biblioteca con la app de escritorio', () => {
  it('Navegador: sin la app, no hay biblioteca', () => {
    expect(createLibraryBridge(openWindow())).toBeNull();
  });

  it('las órdenes y los avisos son los de los ejemplos', () => {
    expect(readExample('library-commands.json')).toEqual(COMMANDS);
    expect(readExample('library-events.json')).toEqual(EVENTS);
  });

  it.each(COMMANDS)('manda la orden como en el ejemplo: %j', (command) => {
    const app = openAppWindow();

    createLibraryBridge(app.target)!.send(command);

    expect(app.sent).toEqual([{ name: 'libraryCommand', data: command }]);
  });

  it('recibe todos los avisos de la app, en orden', () => {
    const app = openAppWindow();
    const received: LibraryEvent[] = [];
    createLibraryBridge(app.target)!.onEvent((event) => received.push(event));

    for (const event of EVENTS) app.emit('libraryEvent', event);

    expect(received).toEqual(EVENTS);
  });
});
