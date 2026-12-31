import type { InstrumentKind } from './instruments';
import type { JuceWindow } from './sound-bridge';

/** Los instrumentos que se pueden tocar. */
export type LibraryInstrument = Exclude<InstrumentKind, 'other'>;

export interface LibraryFolder {
  id: string;
  name: string;
  /** La carpeta de la que cuelga, o `null` en el primer nivel. */
  parentId: string | null;
}

export interface LibrarySong {
  id: string;
  fileName: string;
  title: string;
  artist: string;
  instruments: LibraryInstrument[];
  folderId: string | null;
  timesPlayed: number;
  secondsPlayed: number;
  /** En milisegundos desde 1970, o `null` si no ha sonado. */
  lastPlayedAt: number | null;
  /** Posición de la pista en la partitura, o `null` si nunca se ha elegido. */
  lastTrack: number | null;
}

export type LibraryCommand =
  | { type: 'requestLibrary' }
  /** `data`, en base64. */
  | { type: 'addSong'; fileName: string; data: string; title: string; artist: string; instruments: LibraryInstrument[] }
  | { type: 'openSong'; id: string }
  | { type: 'removeSong'; id: string }
  /** `parentId`, la carpeta en la que se crea, o `null` en el primer nivel. */
  | { type: 'createFolder'; name: string; parentId: string | null }
  | { type: 'renameFolder'; id: string; name: string }
  | { type: 'deleteFolder'; id: string }
  | { type: 'moveSongs'; ids: string[]; folderId: string | null }
  | { type: 'setSongTrack'; id: string; track: number }
  /** Lo tocado desde el envío anterior. Con `flush`, la app lo escribe en disco ya. */
  | { type: 'recordPractice'; id: string; seconds: number; completed: number; flush: boolean }
  /** Añadir una carpeta: la app la pide, la recorre y da sus partituras, que se piden de una en una. */
  | { type: 'chooseImportFolder' }
  /** `index`, la posición en `importScanned.files`. */
  | { type: 'readImportFile'; index: number }
  | { type: 'importSong'; index: number; title: string; artist: string; instruments: LibraryInstrument[] }
  /** Al terminar o al cancelar. */
  | { type: 'endImport' };

export type LibraryEvent =
  | { type: 'library'; folders: LibraryFolder[]; songs: LibrarySong[] }
  | { type: 'addResult'; fileName: string; result: 'added' | 'duplicate' | 'failed' }
  /** `data`, en base64. */
  | { type: 'songContent'; id: string; data: string }
  | { type: 'songUnavailable'; id: string }
  | { type: 'writeFailed' }
  | { type: 'importScanning'; name: string }
  /** Rutas relativas a la carpeta elegida. */
  | { type: 'importScanned'; files: string[]; unreadable: string[] }
  /** `data`, en base64. */
  | { type: 'importFile'; index: number; data: string }
  | { type: 'importFileFailed'; index: number }
  | { type: 'importResult'; index: number; result: 'added' | 'present' | 'repeated' | 'failed' };

/** Mensajes de la biblioteca con la app de escritorio. */
export interface LibraryBridge {
  onEvent(listener: (event: LibraryEvent) => void): void;
  send(command: LibraryCommand): void;
}

/** Devuelve `null` en el navegador, donde no hay app al otro lado. */
export function createLibraryBridge(target: Window): LibraryBridge | null {
  const backend = (target as JuceWindow).__JUCE__?.backend;
  if (!backend) return null;

  return {
    onEvent(listener) {
      backend.addEventListener('libraryEvent', (data) => listener(data as LibraryEvent));
    },
    send(command) {
      backend.emitEvent('libraryCommand', command);
    },
  };
}
