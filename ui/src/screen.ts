import { createButton, createPercentageSlider } from './elements';
import { createFrameReport } from './frame-report';
import { createHighway } from './highway';
import { createLibrary } from './library';
import { createLibraryBridge } from './library-bridge';
import { createMarks, type CheckedHit } from './marks';
import { createPlaybackPanel, type Environment } from './playback-panel';
import { createPracticeReport } from './practice-report';
import { createPreparation } from './preparation';
import { createRecording } from './recording';
import type { Score } from './score-reader';
import { createSelection, selectTrack, setTrackEnabled, type TrackSelection } from './selection';
import { createSongClock } from './song-clock';
import { createSound } from './sound';
import { createSoundBridge } from './sound-bridge';
import { nextTabStop } from './tab-order';
import { createTracksPanel } from './tracks-panel';
import { createUpdateBridge } from './update-bridge';
import { createUpdateNotice } from './update-notice';
import { createVideoBridge } from './video-bridge';
import { canRecord, prepare } from './video-encoder';

const frameNow = () => performance.now() / 1000;
const soundBridge = createSoundBridge(window);
const videoBridge = createVideoBridge(window);
const libraryBridge = createLibraryBridge(window);
const songClock = soundBridge ? createSongClock(soundBridge, frameNow) : { now: frameNow, lead: () => 0 };

const browserEnvironment: Environment = {
  ...songClock,
  frameNow,
  onEachFrame(draw) {
    requestAnimationFrame(function frame() {
      // Se pide antes de pintar, para que un error no pare el bucle.
      requestAnimationFrame(frame);
      draw();
    });
  },
  createHighway,
  sound: soundBridge,
  video: videoBridge && {
    bridge: videoBridge,
    mediaDevices: navigator.mediaDevices,
    // Sin permiso para usar cámaras, la ventana web no tiene `mediaDevices`.
    canRecord: () => Boolean(navigator.mediaDevices) && canRecord(),
    prepare: () => prepare(),
  },
  library: libraryBridge && {
    bridge: libraryBridge,
    onEverySecond: (tick) => void setInterval(tick, 1000),
  },
};

interface OpenScore {
  score: Score;
  title: string;
  selection: TrackSelection;
}

/** Las pantallas (biblioteca, solo en la app, preparación y juego) y el paso de una a otra. */
export function createScreen(root: HTMLElement, environment: Environment = browserEnvironment): void {
  const { sound: bridge, video } = environment;
  let current: OpenScore | null = null;
  /** La canción de la biblioteca que está abierta, o `null` en el navegador. */
  let songId: string | null = null;

  const tracksPanel = createTracksPanel({
    setEnabled(trackIndex, enabled) {
      if (current) current.selection = setTrackEnabled(current.selection, trackIndex, enabled);
      bridge?.send({ type: 'setTrackEnabled', track: trackIndex, on: enabled });
    },
    setVolume: bridge && ((trackIndex, volume) => bridge.send({ type: 'setTrackVolume', track: trackIndex, volume })),
    fold: (open) => bridge?.send({ type: 'setTracksPanelOpen', open }),
  });
  const noteSpacing = createPercentageSlider(
    { text: 'Separación', accessibleName: 'Separación entre notas', min: 100, max: 200, step: 10, value: 150 },
    (spacing) => bridge?.send({ type: 'setNoteSpacing', spacing }),
  );
  const marks = createMarks();
  const drumMarks = createMarks<CheckedHit>();
  bridge?.onNoteMarks((results) => {
    // Cada una se queda con los suyos, por su `target`.
    marks.receive(results);
    drumMarks.receive(results);
  });
  const sound = bridge && createSound(bridge, tracksPanel, noteSpacing, marks.setListening, drumMarks.setListening);
  const recording = sound && video && createRecording({ ...environment, video }, sound.system, () => sound.tuner.element.open);
  const playback = createPlaybackPanel(
    environment,
    tracksPanel.element,
    noteSpacing,
    sound?.metronome ?? null,
    sound?.drumsButton ?? null,
    marks,
    drumMarks,
    recording,
  );
  if (bridge) {
    const reportFrame = createFrameReport(environment.frameNow, bridge.send);
    environment.onEachFrame(() => reportFrame(playback.isSongMoving()));
  }

  const libraryEnvironment = environment.library;
  const practiceReport = libraryEnvironment && createPracticeReport((command) => libraryEnvironment.bridge.send(command));
  if (practiceReport) {
    playback.onPause(practiceReport.send);
    // Con un temporizador, porque sin fotogramas, como al minimizar la ventana, la canción sigue sonando.
    libraryEnvironment.onEverySecond(practiceReport.send);
  }

  // Al juego solo se llega desde la preparación: al salir de ella, la canción y la grabación ya están paradas.
  const backToLibrary =
    libraryEnvironment &&
    (() => {
      // Primero lo que falte por mandar, para que la biblioteca llegue con los datos al día.
      practiceReport!.send();
      libraryEnvironment.bridge.send({ type: 'requestLibrary' });
      showStage(library!);
    });
  const preparation = createPreparation(sound?.panel.element ?? null, {
    open(score, title) {
      current = { score, title, selection: createSelection(score) };
      playback.open(score);
      tracksPanel.show(score.tracks);
    },
    selectTrack(trackIndex) {
      if (current) current.selection = selectTrack(current.selection, current.score, trackIndex);
    },
    trackChosen(trackIndex) {
      if (songId !== null) environment.library?.bridge.send({ type: 'setSongTrack', id: songId, track: trackIndex });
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
  }, backToLibrary);

  const updates = createUpdateBridge(window);
  if (updates) preparation.element.firstElementChild!.after(createUpdateNotice(updates));

  const backButton = createButton('Volver a la preparación');
  const backToPreparation = () => {
    playback.pause();
    recording?.leaveGame();
    showStage(preparation.element);
  };
  backButton.addEventListener('click', backToPreparation);
  const songTitle = document.createElement('h1');
  const trackName = document.createElement('p');
  const header = document.createElement('header');
  header.append(backButton, songTitle, trackName);

  const game = document.createElement('section');
  game.className = 'game';
  game.setAttribute('aria-label', 'Juego');
  game.hidden = true;
  game.append(header, playback.element);
  if (sound) {
    header.append(sound.gameControls);
    header.after(sound.gameNotices);
  }

  if (sound) {
    /** La pista elegida para tocar, que es también la del juego. */
    const playedTrack = () => {
      const index = current?.selection.playedTrack ?? null;
      return index === null ? null : current!.score.tracks[index]!;
    };
    sound.tuneButtons.preparation.addEventListener('click', () => sound.tuner.open(playedTrack()));
    sound.tuneButtons.game.addEventListener('click', () => {
      playback.pause();
      sound.tuner.open(playedTrack());
    });
  }

  if (recording) sound.panel.addNotice(recording.preparationNotice);

  const library =
    environment.library &&
    createLibrary(environment.library.bridge, (score, { id, fileName, lastTrack }) => {
      songId = id;
      preparation.show(score, fileName, lastTrack);
      practiceReport!.start(id, playback.progress());
      showStage(preparation.element);
    });
  if (library && updates) library.prepend(createUpdateNotice(updates));
  if (library) preparation.element.hidden = true;

  const stages = [...(library ? [library] : []), preparation.element, game];
  // Para que puedan recibir el foco al mostrarlas, sin entrar en el orden del tabulador.
  for (const stage of stages) stage.tabIndex = -1;
  root.replaceChildren(
    ...stages,
    ...(recording ? [recording.closingNotice, recording.recordedVideo] : []),
    ...(sound ? [sound.tuner.element] : []),
  );

  /** La pulsación de espacio es del juego hasta que se suelta. */
  let isSpaceOurs = false;
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.code !== 'Space' || event.ctrlKey || event.metaKey || event.altKey) return;
      // La app solo tiene una pantalla. En los tests quedan las de antes, ya fuera de la página.
      // Una repetición no cambia de quién es. Con un diálogo abierto, la tecla es del diálogo.
      if (!event.repeat) isSpaceOurs = game.isConnected && !game.hidden && !document.querySelector('dialog[open]');
      if (!isSpaceOurs) return;
      event.preventDefault();
      if (!event.repeat) playback.togglePlay();
    },
    true,
  );
  document.addEventListener(
    'keyup',
    (event) => {
      if (event.code !== 'Space' || !isSpaceOurs) return;
      // Los botones y las casillas se accionan al soltar.
      event.preventDefault();
      isSpaceOurs = false;
    },
    true,
  );

  document.addEventListener(
    'keydown',
    (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (!game.isConnected || document.querySelector('dialog[open]')) return;
      // Antes que las repeticiones: con Tab mantenida se sigue avanzando.
      if (event.key === 'Tab') {
        if (!preparation.element.hidden) moveFocus(preparation.element, event);
        else if (library && !library.hidden) moveFocus(library, event);
        return;
      }
      if (event.repeat) return;
      if (event.key === 'Escape') goBack(event);
      else if (!preparation.element.hidden) preparationKey(event);
    },
    true,
  );

  /** macOS, por defecto, hace que Tab se salte los botones: en la biblioteca y la preparación mueve el foco la página. */
  function moveFocus(stage: HTMLElement, event: KeyboardEvent): void {
    const stop = nextTabStop(stage, event.target as Node, event.shiftKey);
    if (!stop) return;
    event.preventDefault();
    stop.focus();
  }

  /**
   * Con el panel Sonido abierto, Esc solo lo cierra. Si no, hace lo mismo que el botón de volver.
   * En el navegador no hay a dónde volver desde la preparación.
   */
  function goBack(event: KeyboardEvent): void {
    if (!preparation.element.hidden && sound?.panel.close()) {
      event.preventDefault();
      return;
    }
    const back = !game.hidden ? backToPreparation : !preparation.element.hidden ? backToLibrary : null;
    if (!back) return;
    event.preventDefault();
    back();
  }

  /** Las flechas y Enter de la preparación. Sobre otros controles hacen lo propio de cada uno. */
  function preparationKey(event: KeyboardEvent): void {
    const { key, target } = event;
    const onScreenOrTrack =
      target === document.body || target === preparation.element || preparation.isTrackOption(target);
    // Dentro del panel Sonido, las flechas son de sus controles.
    const isOutsideButton = target instanceof HTMLButtonElement && !sound?.panel.contains(target);
    if ((key === 'ArrowDown' || key === 'ArrowUp') && (onScreenOrTrack || isOutsideButton)) {
      event.preventDefault();
      preparation.chooseNext(key === 'ArrowDown' ? 1 : -1);
    } else if (key === 'Enter' && onScreenOrTrack) {
      event.preventDefault();
      preparation.play();
    }
  }

  function showStage(shown: HTMLElement): void {
    // Antes de mover el foco, que si no, volvería al botón «Sonido».
    if (shown !== preparation.element) sound?.panel.close();
    for (const stage of stages) stage.hidden = stage !== shown;
    shown.focus();
  }
}
