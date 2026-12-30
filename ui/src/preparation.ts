import { createButton, createElementWithText, createLabeledControl } from './elements';
import { UnreadableFileError, parseScore, type Score, type Track } from './score-reader';
import { trackDetails } from './track-details';

export const UNKNOWN_ARTIST = 'Artista desconocido';

export interface PreparationActions {
  /** `title` es el de la partitura o, si no tiene, el nombre del archivo. */
  open(score: Score, title: string): void;
  selectTrack(trackIndex: number): void;
  /** El usuario ha elegido la pista, no la app por él. */
  trackChosen(trackIndex: number): void;
  play(): void;
}

export interface Preparation {
  element: HTMLElement;
  /**
   * Abre una partitura ya leída, como al elegir su archivo. Elige la pista `track`; si es `null`
   * o no se puede tocar, ninguna.
   */
  show(score: Score, fileName: string, track?: number | null): void;
  /**
   * Elige la pista que se puede tocar siguiente (`step` 1) o anterior (-1) a la elegida, dando la
   * vuelta en los extremos. Sin ninguna elegida, la primera o la última. La deja a la vista.
   */
  chooseNext(step: 1 | -1): void;
  isTrackOption(target: EventTarget | null): boolean;
  /** Como «Tocar»: sin pista elegida no hace nada. */
  play(): void;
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
  // Sin biblioteca, que es como está en el navegador, Esc no lleva a ningún sitio.
  const keys = createKeyHints([
    [['↑', '↓'], 'Elegir pista'],
    [['Enter'], 'Tocar'],
    ...(backToLibrary ? [[['Esc'], 'Volver'] as KeyHint] : []),
  ]);
  const heading = createElementWithText('p', 'Elige tu pista');
  heading.className = 'screen-name';
  const corner = document.createElement('div');
  corner.className = 'screen-corner';
  corner.append(heading, keys);
  start.append(playButton, missing, corner);

  const element = document.createElement('section');
  element.className = 'preparation';
  element.setAttribute('aria-label', 'Preparación');
  element.append(opener, notice, scoreArea, ...(soundPanel ? [soundPanel] : []), start);

  let latestOpening = 0;
  /** Las opciones de la partitura abierta, en el orden de las pistas. */
  let options: HTMLInputElement[] = [];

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

  function show(score: Score, fileName: string, track: number | null = null): void {
    notice.textContent = '';
    const title = score.title.trim() || fileName;
    actions.open(score, title);
    showScore(score, title, track);
  }

  function showScore(score: Score, title: string, track: number | null): void {
    const details = document.createElement('section');
    details.setAttribute('aria-label', 'Pista que tocas');
    const select = (index: number) => {
      showTrackDetails(details, score, index);
      rows[index]!.element.append(details);
      showMissing('');
      actions.selectTrack(index);
    };
    const rows = score.tracks.map((each, index) =>
      createTrackRow(each, () => {
        select(index);
        actions.trackChosen(index);
      }),
    );
    options = rows.map(({ option }) => option);
    const tracks = document.createElement('ul');
    tracks.append(...rows.map(({ element }) => element));
    scoreArea.replaceChildren(
      createElementWithText('h1', title),
      createElementWithText('p', score.artist.trim() || UNKNOWN_ARTIST),
      tracks,
    );
    showMissing(
      score.tracks.every(({ kind }) => kind === 'other')
        ? 'Esta partitura no tiene ninguna pista que se pueda tocar. Hace falta una de guitarra, bajo o batería.'
        : 'Falta elegir la pista que vas a tocar.',
    );
    const last = track === null ? undefined : rows[track]?.option;
    if (last && !last.disabled) {
      last.checked = true;
      select(track!);
    }
  }

  /** Dice qué falta para tocar. Sin texto, no falta nada. */
  function showMissing(text: string): void {
    missing.textContent = text;
    playButton.disabled = text !== '';
  }

  function chooseNext(step: 1 | -1): void {
    const playable = options.filter((option) => !option.disabled);
    const chosen = playable.findIndex((option) => option.checked);
    const from = chosen === -1 && step === -1 ? 0 : chosen;
    const next = playable[(from + step + playable.length) % playable.length];
    if (!next) return;
    // Como con el ratón, para que se guarde la última pista de la canción.
    next.click();
    next.focus();
    // La fila entera, con los datos que han aparecido debajo.
    next.closest('li')!.scrollIntoView({ block: 'nearest' });
  }

  return {
    element,
    show,
    chooseNext,
    isTrackOption: (target) => options.some((option) => option === target),
    play: () => playButton.click(),
  };
}

/** Las teclas y lo que hacen. */
type KeyHint = [keys: string[], action: string];

function createKeyHints(hints: KeyHint[]): HTMLParagraphElement {
  const paragraph = document.createElement('p');
  paragraph.className = 'keys';
  paragraph.append(
    ...hints.map(([keys, action]) => {
      const hint = document.createElement('span');
      hint.append(...keys.map((key) => createElementWithText('kbd', key)), ` ${action}`);
      return hint;
    }),
  );
  return paragraph;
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

function createTrackRow(track: Track, onSelect: () => void): { element: HTMLLIElement; option: HTMLInputElement } {
  // Toda la fila es la etiqueta: pulsar en cualquier parte elige la pista.
  const { element: label, control } = createLabeledControl('radio', '', `Tocar ${track.name}`);
  control.name = 'played-track';
  control.disabled = track.kind === 'other';
  control.addEventListener('change', onSelect);

  label.append(createElementWithText('strong', track.name), ' ', createElementWithText('span', track.instrument));
  const row = document.createElement('li');
  row.append(label);
  return { element: row, option: control };
}

function showTrackDetails(region: HTMLElement, score: Score, trackIndex: number): void {
  const { bars, initialTempo, tuningNames } = trackDetails(score, trackIndex);
  const data = [
    score.tracks[trackIndex]!.instrument,
    bars === 1 ? '1 compás' : `${bars} compases`,
    `Tempo inicial: ${initialTempo}`,
    ...(tuningNames ? [`Afinación: ${tuningNames.join(' ')}`] : []),
  ];
  region.replaceChildren(...data.map((text) => createElementWithText('p', text)));
}
