import { createButton, createElementWithText, createLabeledControl } from './elements';
import { UnreadableFileError, parseScore, type Score, type Track } from './score-reader';
import { trackDetails } from './track-details';

export const UNKNOWN_ARTIST = 'Artista desconocido';

export interface PreparationActions {
  /** `title` es el de la partitura o, si no tiene, el nombre del archivo. */
  open(score: Score, title: string): void;
  selectTrack(trackIndex: number): void;
  play(): void;
}

export interface Preparation {
  element: HTMLElement;
  /** Abre una partitura ya leída, como al elegir su archivo. */
  show(score: Score, fileName: string): void;
}

/**
 * La pantalla donde se eligen el archivo y la pista. `soundPanel` es null en el navegador, sin la app de escritorio.
 * Con `backToLibrary`, en vez de abrir un archivo se vuelve a la biblioteca.
 */
export function createPreparation(
  soundPanel: HTMLElement | null,
  actions: PreparationActions,
  backToLibrary: (() => void) | null,
): Preparation {
  const selector = document.createElement('input');
  selector.type = 'file';
  selector.accept = '.gp3,.gp4,.gp5,.gpx,.gp';

  const label = createElementWithText('label', 'Abrir partitura');
  label.className = 'open-score';
  label.append(selector);

  let opener: HTMLElement = label;
  if (backToLibrary) {
    opener = createButton('Volver a la biblioteca');
    opener.addEventListener('click', backToLibrary);
  }

  const notice = document.createElement('p');
  notice.setAttribute('role', 'alert');

  const scoreArea = document.createElement('div');
  scoreArea.className = 'score';

  const missing = createElementWithText('p', 'Falta abrir una partitura.');
  missing.setAttribute('role', 'status');
  const playButton = createButton('Tocar');
  playButton.disabled = true;
  const start = document.createElement('div');
  start.className = 'start';
  start.append(missing, playButton);

  const element = document.createElement('section');
  element.className = 'preparation';
  element.setAttribute('aria-label', 'Preparación');
  element.append(opener, notice, scoreArea, ...(soundPanel ? [soundPanel] : []), start);

  let latestOpening = 0;

  selector.addEventListener('change', async () => {
    const file = selector.files?.[0];
    if (!file) return;
    // Con el selector lleno, el navegador no avisa si se elige otra vez el mismo archivo.
    selector.value = '';

    const opening = ++latestOpening;
    const score = (await readScoreFile(file))?.score;
    // Mientras se leía, el usuario ha elegido otro archivo o ha pasado al juego.
    if (opening !== latestOpening) return;

    if (!score) {
      notice.textContent = noticeText(file.name, scoreArea.hasChildNodes());
      return;
    }
    show(score, file.name);
  });

  playButton.addEventListener('click', () => {
    latestOpening++;
    actions.play();
  });

  function show(score: Score, fileName: string): void {
    notice.textContent = '';
    const title = score.title.trim() || fileName;
    actions.open(score, title);
    showScore(score, title);
  }

  function showScore(score: Score, title: string): void {
    const selectedTrackArea = document.createElement('div');
    const tracks = document.createElement('ul');
    tracks.append(
      ...score.tracks.map((track, index) =>
        createTrackRow(track, () => {
          selectedTrackArea.replaceChildren(createTrackDetails(score, index));
          showMissing('');
          actions.selectTrack(index);
        }),
      ),
    );
    scoreArea.replaceChildren(
      createElementWithText('h1', title),
      createElementWithText('p', score.artist.trim() || UNKNOWN_ARTIST),
      tracks,
      selectedTrackArea,
    );
    showMissing(
      score.tracks.every(({ kind }) => kind === 'other')
        ? 'Esta partitura no tiene ninguna pista que se pueda tocar. Hace falta una de guitarra, bajo o batería.'
        : 'Falta elegir la pista que vas a tocar.',
    );
  }

  /** Dice qué falta para tocar. Sin texto, no falta nada. */
  function showMissing(text: string): void {
    missing.textContent = text;
    playButton.disabled = text !== '';
  }

  return { element, show };
}

/** Devuelve `null` si el archivo no se puede leer. Cualquier otro error se deja pasar. */
export async function readScoreFile(file: File): Promise<{ score: Score; bytes: Uint8Array } | null> {
  let content: ArrayBuffer;
  try {
    content = await file.arrayBuffer();
  } catch {
    return null;
  }

  const bytes = new Uint8Array(content);
  const score = readScore(bytes);
  return score && { score, bytes };
}

/** Devuelve `null` si el contenido no se puede leer. Cualquier otro error se deja pasar. */
export function readScore(bytes: Uint8Array): Score | null {
  try {
    return parseScore(bytes);
  } catch (error) {
    if (error instanceof UnreadableFileError) return null;
    throw error;
  }
}

export const unreadableText = (fileName: string) =>
  `No se ha podido leer "${fileName}". Puede estar dañado o no ser de Guitar Pro.`;

function noticeText(fileName: string, hasOpenScore: boolean): string {
  const failure = unreadableText(fileName);
  return hasOpenScore ? `${failure} Sigue abierta la partitura anterior.` : failure;
}

function createTrackRow(track: Track, onSelect: () => void): HTMLLIElement {
  const { element: label, control } = createLabeledControl('radio', 'Tocar', `Tocar ${track.name}`);
  control.name = 'played-track';
  control.disabled = track.kind === 'other';
  control.addEventListener('change', onSelect);

  const row = document.createElement('li');
  row.append(
    createElementWithText('strong', track.name),
    ' ',
    createElementWithText('span', track.instrument),
    ' ',
    label,
  );
  return row;
}

function createTrackDetails(score: Score, trackIndex: number): HTMLElement {
  const { bars, initialTempo, tuningNames } = trackDetails(score, trackIndex);
  const region = document.createElement('section');
  region.setAttribute('aria-label', 'Pista que tocas');
  region.append(
    createElementWithText('h2', score.tracks[trackIndex]!.name),
    createElementWithText('p', bars === 1 ? '1 compás' : `${bars} compases`),
    createElementWithText('p', `Tempo inicial: ${initialTempo}`),
  );
  if (tuningNames) region.append(createElementWithText('p', `Afinación: ${tuningNames.join(' ')}`));
  return region;
}
