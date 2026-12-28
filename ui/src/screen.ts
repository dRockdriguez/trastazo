import { createButton } from './elements';
import { createHighway } from './highway';
import { createPlaybackPanel, type Environment } from './playback-panel';
import { createPreparation } from './preparation';
import type { Score } from './score-reader';
import { createSelection, selectTrack, setTrackEnabled, type TrackSelection } from './selection';
import { createSoundBridge } from './sound-bridge';
import { createTracksPanel } from './tracks-panel';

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

interface OpenScore {
  score: Score;
  title: string;
  selection: TrackSelection;
}

/** Las dos pantallas, preparación y juego, y el paso de una a otra. */
export function createScreen(root: HTMLElement, environment: Environment = browserEnvironment): void {
  let current: OpenScore | null = null;

  const tracksPanel = createTracksPanel((trackIndex, enabled) => {
    if (current) current.selection = setTrackEnabled(current.selection, trackIndex, enabled);
  });
  const playback = createPlaybackPanel(environment, tracksPanel.element);

  const preparation = createPreparation({
    open(score, title) {
      current = { score, title, selection: createSelection(score) };
      playback.open(score);
      tracksPanel.show(score.tracks);
    },
    selectTrack(trackIndex) {
      if (current) current.selection = selectTrack(current.selection, current.score, trackIndex);
    },
    play() {
      if (!current) return;
      const { score, title, selection: { playedTrack } } = current;
      if (playedTrack === null) return;
      songTitle.textContent = title;
      trackName.textContent = score.tracks[playedTrack]!.name;
      // Antes de crear la autopista, que oculta no tiene tamaño.
      showStage(game);
      playback.selectTrack(playedTrack);
    },
  });

  const backButton = createButton('Volver a la preparación');
  backButton.addEventListener('click', () => {
    playback.pause();
    showStage(preparation);
  });
  const songTitle = document.createElement('h1');
  const trackName = document.createElement('p');
  const header = document.createElement('header');
  header.append(backButton, songTitle, trackName);

  const game = document.createElement('section');
  game.className = 'game';
  game.setAttribute('aria-label', 'Juego');
  game.hidden = true;
  game.append(header, playback.element);

  const stages = [preparation, game];
  // Para que puedan recibir el foco al mostrarlas, sin entrar en el orden del tabulador.
  for (const stage of stages) stage.tabIndex = -1;
  root.replaceChildren(...stages);

  function showStage(shown: HTMLElement): void {
    for (const stage of stages) stage.hidden = stage !== shown;
    shown.focus();
  }
}
