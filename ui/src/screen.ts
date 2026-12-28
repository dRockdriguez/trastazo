import { createHighway } from './highway';
import { trackDetails } from './track-details';
import { createElementWithText } from './elements';
import { UnreadableFileError, parseScore, type Score, type Track } from './score-reader';
import { createPlaybackPanel, type Environment, type PlaybackPanel } from './playback-panel';
import { setTrackEnabled, createSelection, selectTrack } from './selection';
import { createSoundBridge } from './sound-bridge';

const browserEnvironment: Environment = {
  now: () => performance.now() / 1000,
  onEachFrame(draw) {
    requestAnimationFrame(function frame() {
      // Se pide antes de pintar, para que un error no pare el bucle.
      requestAnimationFrame(frame);
      draw();
    });
  },
  createHighway,
  sound: createSoundBridge(window),
};

export function createScreen(root: HTMLElement, environment: Environment = browserEnvironment): void {
  const selector = document.createElement('input');
  selector.type = 'file';
  selector.accept = '.gp3,.gp4,.gp5,.gpx,.gp';

  const label = createElementWithText('label', 'Abrir partitura');
  label.append(selector);

  const notice = document.createElement('p');
  notice.setAttribute('role', 'alert');

  const scoreArea = document.createElement('section');
  scoreArea.className = 'score';
  const panel = createPlaybackPanel(environment);
  root.replaceChildren(label, notice, scoreArea);

  let latestOpening = 0;

  selector.addEventListener('change', async () => {
    const file = selector.files?.[0];
    if (!file) return;
    // Con el selector lleno, el navegador no avisa si se elige otra vez el mismo archivo.
    selector.value = '';

    const opening = ++latestOpening;
    const score = await readFile(file);
    // Mientras se leía, el usuario ha elegido otro archivo.
    if (opening !== latestOpening) return;

    if (!score) {
      notice.textContent = noticeText(file.name, scoreArea.hasChildNodes());
      return;
    }
    notice.textContent = '';
    panel.open(score);
    showScore(scoreArea, score, file.name, panel);
  });
}

/** Devuelve `null` si el archivo no se puede leer. Cualquier otro error se deja pasar. */
async function readFile(file: File): Promise<Score | null> {
  let content: ArrayBuffer;
  try {
    content = await file.arrayBuffer();
  } catch {
    return null;
  }

  try {
    return parseScore(new Uint8Array(content));
  } catch (error) {
    if (error instanceof UnreadableFileError) return null;
    throw error;
  }
}

function noticeText(fileName: string, hasOpenScore: boolean): string {
  const failure = `No se ha podido leer "${fileName}". Puede estar dañado o no ser de Guitar Pro.`;
  return hasOpenScore ? `${failure} Sigue abierta la partitura anterior.` : failure;
}

function showScore(
  zone: HTMLElement,
  score: Score,
  fileName: string,
  panel: PlaybackPanel,
): void {
  let selection = createSelection(score);
  const selectedTrackArea = document.createElement('div');

  // Los controles se actualizan sin volver a crearlos, para no perder el foco del teclado.
  const rows = score.tracks.map((track, index) => {
    const row = createTrackRow(track);
    row.enabledCheckbox.addEventListener('change', () => {
      selection = setTrackEnabled(selection, index, row.enabledCheckbox.checked);
      update();
    });
    row.playOption.addEventListener('change', () => {
      selection = selectTrack(selection, score, index);
      update();
      panel.selectTrack(index);
    });
    return row;
  });

  function update(): void {
    const { enabledTracks, playedTrack } = selection;
    rows.forEach(({ enabledCheckbox, playOption }, index) => {
      enabledCheckbox.checked = enabledTracks[index]!;
      playOption.checked = index === playedTrack;
    });
    selectedTrackArea.replaceChildren(
      ...(playedTrack === null ? [] : [createTrackDetails(score, playedTrack)]),
    );
  }

  const tracks = document.createElement('ul');
  tracks.append(...rows.map(({ element }) => element));
  update();

  zone.replaceChildren(
    createElementWithText('h1', score.title.trim() || fileName),
    createElementWithText('p', score.artist.trim() || 'Artista desconocido'),
    panel.element,
    ...(score.tracks.every(({ kind }) => kind === 'other') ? [createNoPlayableTracksMessage()] : []),
    tracks,
    selectedTrackArea,
  );
}

function createNoPlayableTracksMessage(): HTMLElement {
  const message = createElementWithText(
    'p',
    'Esta partitura no tiene ninguna pista que se pueda tocar. Hace falta una de guitarra, bajo o batería.',
  );
  message.setAttribute('role', 'status');
  return message;
}

interface TrackRow {
  element: HTMLLIElement;
  enabledCheckbox: HTMLInputElement;
  playOption: HTMLInputElement;
}

function createTrackRow(track: Track): TrackRow {
  const enabledCheckbox = createControl('checkbox', `Activar ${track.name}`);
  const playOption = createControl('radio', `Tocar ${track.name}`);
  playOption.name = 'played-track';
  playOption.disabled = track.kind === 'other';

  const element = document.createElement('li');
  element.append(
    createElementWithText('strong', track.name),
    ' ',
    createElementWithText('span', track.instrument),
    ' ',
    wrapInLabel(enabledCheckbox, 'Activada'),
    ' ',
    wrapInLabel(playOption, 'Tocar'),
  );
  return { element, enabledCheckbox, playOption };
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

function createControl(kind: 'checkbox' | 'radio', accessibleName: string): HTMLInputElement {
  const control = document.createElement('input');
  control.type = kind;
  control.setAttribute('aria-label', accessibleName);
  return control;
}

function wrapInLabel(control: HTMLInputElement, text: string): HTMLLabelElement {
  const label = createElementWithText('label', text);
  label.prepend(control);
  return label;
}
