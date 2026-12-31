import { createDrumScene, drumFlash } from './drum-scene';
import { No3DError, type Highway, type View } from './highway';
import { createButton, createPercentageSlider, createToggle, type PercentageSlider } from './elements';
import type { LibraryBridge } from './library-bridge';
import { createScene, visibleBoundaries } from './scene';
import type { Score, Track } from './score-reader';
import { createTimeline, type Timeline } from './timeline';
import { createLegend } from './legend';
import { checkedGroups, checkedHits, type CheckedGroup, type CheckedHit, type Marks } from './marks';
import { createMinimap } from './minimap';
import { createPlayer, type Player } from './player';
import { createPractice, type Practice } from './practice';
import type { Progress } from './practice-report';
import type { Recording } from './recording';
import type { SoundBridge, SoundCommand } from './sound-bridge';
import { HAND_SECONDS, visibleSeconds } from './spacing';
import type { VideoBridge } from './video-bridge';
import type { VideoEncoding } from './video-encoder';

/** Lo que la pantalla necesita del navegador. Los tests ponen el suyo. */
export interface Environment {
  /** Hora de la canción en segundos, desde cualquier origen. En la app, la del audio que se oye. */
  now(): number;
  /** Segundos que tarda en tomar efecto una orden. 0 en el navegador. */
  lead(): number;
  /** Hora de la página en segundos, sin las correcciones de `now`. */
  frameNow(): number;
  /** Llama a `draw` en cada fotograma, sin parar. */
  onEachFrame(draw: () => void): void;
  createHighway(container: HTMLElement): Highway;
  /** null en el navegador, donde no está la app de escritorio. */
  sound: SoundBridge | null;
  /** null en el navegador. */
  video: VideoEnvironment | null;
  /** null en el navegador, donde la primera pantalla es la preparación. */
  library: LibraryEnvironment | null;
}

/** Lo que hace falta para la biblioteca. */
export interface LibraryEnvironment {
  bridge: LibraryBridge;
  /** Llama a `tick` cada segundo, también sin fotogramas. */
  onEverySecond(tick: () => void): void;
}

/** Lo que hace falta para grabar vídeo. */
export interface VideoEnvironment {
  bridge: VideoBridge;
  mediaDevices: MediaDevices;
  canRecord(): boolean;
  /** Carga el codificador. Falla si el sistema no puede crear el vídeo. */
  prepare(): Promise<VideoEncoding>;
}

/** La autopista y sus controles. Hay uno para toda la vida de la página. */
export interface PlaybackPanel {
  element: HTMLElement;
  /** Deja la canción al principio y en pausa, sin ninguna pista a la vista. */
  open(score: Score): void;
  /** Muestra la pista sin mover la canción. El panel tiene que estar ya en la página. */
  selectTrack(trackIndex: number): void;
  /** Lo mismo que el botón «Reproducir» / «Pausar». */
  togglePlay(): void;
  /** Cancela también la cuenta atrás. */
  pause(): void;
  /** Avisa después de cada pausa, también si ya estaba parada. */
  onPause(listener: () => void): void;
  /** Lo practicado de la canción abierta, que se puede seguir preguntando aunque se abra otra. */
  progress(): Progress;
  /** Falso en pausa y durante la cuenta atrás. */
  isSongMoving(): boolean;
}

interface Song {
  score: Score;
  timeline: Timeline;
  player: Player;
  practice: Practice;
}

/** La pista cuyas notas o golpes tiene la app para comprobar. */
type CheckedTrack = { index: number } & (
  | { kind: 'strings'; strings: number[]; groups: CheckedGroup[] }
  | { kind: 'drums'; hits: CheckedHit[] }
);

/** Lo que se ve de una pista en ese segundo de la canción. */
type ViewAt = (seconds: number) => View;

/**
 * `tracksPanel` se ve encima de la autopista, enfrente de la leyenda.
 * `noteSpacing` dice cuánto se separan las notas y va detrás de la velocidad.
 * `marks` guarda la cuenta de aciertos y fallos y los destellos de la guitarra, y `drumMarks`, los de la batería.
 * `metronome`, `drumsButton` y `recording` van con los demás controles, y son null en el navegador, sin la app de escritorio.
 */
export function createPlaybackPanel(
  environment: Environment,
  tracksPanel: HTMLElement,
  noteSpacing: PercentageSlider,
  metronome: HTMLElement | null,
  drumsButton: HTMLElement | null,
  marks: Marks,
  drumMarks: Marks<CheckedHit>,
  recording: Recording | null,
): PlaybackPanel {
  const minimap = createMinimap({ seek: seekToBar, setLoop });
  const highwayArea = document.createElement('div');
  highwayArea.className = 'highway';
  /** Ocupa el lugar de la autopista cuando no se puede ver. */
  const notice = document.createElement('p');
  notice.className = 'view-notice';
  notice.setAttribute('role', 'status');
  notice.hidden = true;
  const countInElement = document.createElement('p');
  countInElement.className = 'count-in';
  countInElement.hidden = true;
  const view = document.createElement('div');
  view.className = 'view';

  const missingSoundsNotice = document.createElement('p');
  missingSoundsNotice.className = 'missing-sounds';
  missingSoundsNotice.setAttribute('role', 'status');
  missingSoundsNotice.hidden = true;

  const legend = createLegend(environment.sound !== null);
  // El recuadro de la cámara, por encima de los paneles, para poder cogerlo siempre con el ratón.
  view.append(
    highwayArea,
    notice,
    countInElement,
    tracksPanel,
    legend.element,
    ...(recording ? [recording.cameraFrame] : []),
  );

  // Se ve como un símbolo, que pone el estilo. El texto sigue siendo su nombre.
  const playButton = createButton('Reproducir');
  playButton.className = 'play';
  const restartButton = createButton('Volver al principio');
  const orderButton = createToggle('Cuerda grave arriba', false, (pressed) => {
    lowOnTop = pressed;
  });
  const countInButton = createToggle('Cuenta atrás', true, (pressed) => {
    countInEnabled = pressed;
    song?.player.setCountInEnabled(countInEnabled);
  });
  const speed = createPercentageSlider(
    { text: 'Velocidad', accessibleName: 'Velocidad', min: 50, max: 100, step: 5, value: 100 },
    (percentage) => song?.player.setSpeed(percentage / 100),
  );
  const bar = document.createElement('p');
  const score = document.createElement('p');
  score.hidden = true;
  const clearLoopButton = createButton('Quitar repetición');

  const controls = document.createElement('div');
  controls.className = 'controls';
  controls.append(
    playButton,
    restartButton,
    orderButton,
    countInButton,
    ...(metronome ? [metronome] : []),
    ...(recording ? [recording.controls] : []),
    speed.element,
    noteSpacing.element,
    bar,
    ...(drumsButton ? [drumsButton] : []),
    score,
    clearLoopButton,
  );

  const element = document.createElement('section');
  element.className = 'playback';
  element.setAttribute('aria-label', 'Reproducción');
  element.append(minimap.element, view, missingSoundsNotice, ...(recording ? [recording.notice] : []), controls);

  let lowOnTop = false;
  /** Cuánto se separan las notas en la autopista: 1 es el 100 %. */
  const currentSeparation = () => noteSpacing.control.valueAsNumber / 100;
  let countInEnabled = true;
  let song: Song | null = null;
  let viewAt: ViewAt | null = null;
  let highway: Highway | null = null;
  let pauseListener = () => {};
  /** null si la app no tiene las notas de ninguna pista. */
  let checkedTrack: CheckedTrack | null = null;
  /** Crece con cada envío de notas, para no confundir sus resultados con los de otro. */
  let target = 0;
  /** La hora de la última orden del reproductor. */
  let transportStartsAt = 0;

  playButton.addEventListener('click', togglePlay);
  recording?.onFinishRequested(pause);
  restartButton.addEventListener('click', restart);
  clearLoopButton.addEventListener('click', () => {
    song?.player.clearLoop();
    showLoop();
  });

  environment.onEachFrame(() => {
    if (!song) return;
    // En la preparación no se ve nada de esto, pero los destellos se gastan igual: no salen al volver.
    if (element.closest('[hidden]')) {
      marks.flashes(environment.frameNow());
      drumMarks.flashes(environment.frameNow());
      return;
    }
    const { score, timeline, player } = song;
    const seconds = player.seconds();
    const isPlaying = player.isPlaying();
    setText(playButton, isPlaying ? 'Pausar' : 'Reproducir');
    playButton.classList.toggle('playing', isPlaying);
    const barText = `Compás ${timeline.barAt(seconds)} de ${score.bars}`;
    setText(bar, barText);
    showScore();
    const countIn = player.countIn();
    setText(countInElement, String(countIn ?? ''));
    setHidden(countInElement, countIn === null);
    if (!viewAt) return;
    minimap.advance(seconds, barText);
    if (!highway) return;
    highway.draw(viewAt(seconds));
    recording?.addImage(highway.canvas);
  });

  /** En la app: en las de cuerda con la guitarra encendida, y en las de batería con ella conectada. */
  function showScore(): void {
    // En el navegador no hay ninguna pista.
    const current = checkedTrack && (checkedTrack.kind === 'drums' ? drumMarks : marks).score();
    setHidden(score, current === null);
    if (!current) return;
    const { correct, incorrect } = current;
    setText(score, `Correctas ${percentageText(correct)} · Incorrectas ${percentageText(incorrect)}`);
  }

  function togglePlay(): void {
    if (song?.player.isPlaying()) pause();
    else play();
  }

  function play(): void {
    if (!song) return;
    const { player, timeline } = song;
    const finished = player.seconds() >= timeline.duration;
    player.play();
    // Reproducir otra vez una canción acabada empieza la cuenta de cero.
    if (finished) sendCheckedNotes(transportStartsAt);
    if (highway) recording?.start(highway.canvas, player.songEnd);
  }

  function restart(): void {
    if (!song) return;
    song.player.restart();
    sendCheckedNotes(transportStartsAt);
  }

  function pause(): void {
    if (!song) return;
    song.player.pause();
    recording?.stop(song.player.songEnd() ?? environment.now());
    pauseListener();
  }

  function seekToBar(index: number): void {
    if (!song) return;
    song.player.seek(song.timeline.barBoundaries[index]!);
  }

  function setLoop(from: number, to: number): void {
    if (!song) return;
    const { barBoundaries } = song.timeline;
    song.player.setLoop(barBoundaries[from]!, barBoundaries[to + 1]!);
    showLoop();
  }

  /** Enseña el trozo que tiene el reproductor, que puede no haber aceptado el último marcado. */
  function showLoop(): void {
    const loop = song?.player.loop() ?? null;
    clearLoopButton.hidden = loop === null;
    if (!song || !loop) {
      minimap.showLoop(null);
      return;
    }
    const { barBoundaries } = song.timeline;
    minimap.showLoop({
      from: barBoundaries.lastIndexOf(loop.from),
      to: barBoundaries.indexOf(loop.to) - 1,
    });
  }

  /** Prepara la vista de una pista y dibuja su minimapa. */
  function showTrack({ timeline }: Song, trackIndex: number, { kind, strings }: Track): ViewAt {
    const { barBoundaries } = timeline;
    if (kind === 'drums') {
      const events = timeline.drumEvents(trackIndex);
      minimap.show(barBoundaries, events);
      const scene = createDrumScene(events);
      return (seconds) => {
        const separation = currentSeparation();
        const visible = visibleSeconds(separation);
        return {
          kind: 'drums',
          hits: scene.at(seconds, visible),
          flashes: drumMarks.flashes(environment.frameNow()).map(({ item, age }) => drumFlash(item.piece, age)),
          barBoundaries: visibleBoundaries(barBoundaries, seconds, visible),
          separation,
        };
      };
    }
    const events = timeline.events(trackIndex);
    minimap.show(barBoundaries, events);
    const scene = createScene(events, strings.length);
    return (seconds) => {
      const separation = currentSeparation();
      const visible = visibleSeconds(separation);
      const notes = scene.at(seconds, lowOnTop, Math.max(visible, HAND_SECONDS));
      const within = (limit: number) => notes.filter(({ timeLeft }) => timeLeft <= limit);
      return {
        kind: 'strings',
        notes: within(visible),
        upcoming: within(HAND_SECONDS),
        flashes: marks
          .flashes(environment.frameNow())
          .flatMap(({ start, age }) => scene.squaresAt(start, lowOnTop).map((square) => ({ ...square, age }))),
        barBoundaries: visibleBoundaries(barBoundaries, seconds, visible),
        separation,
        stringCount: strings.length,
        lowOnTop,
      };
    };
  }

  /** Pasa a comprobar las notas de la pista, si no eran ya las de la app. */
  function checkTrack({ timeline }: Song, index: number, { kind, strings }: Track): void {
    if (!environment.sound || index === checkedTrack?.index) return;
    checkedTrack =
      kind === 'drums'
        ? { index, kind, hits: checkedHits(timeline.drumEvents(index)) }
        : { index, kind: 'strings', strings, groups: checkedGroups(timeline.events(index)) };
    sendCheckedNotes(0);
  }

  /** Manda a la app de escritorio lo que tiene que comprobar desde `since`, con la cuenta a cero. */
  function sendCheckedNotes(since: number): void {
    if (!environment.sound || !checkedTrack) return;
    const newTarget = ++target;
    const isDrums = checkedTrack.kind === 'drums';
    // Con batería, las de cuerda van vacías, para que la app deje de comprobarlas.
    const strings = checkedTrack.kind === 'drums' ? [] : checkedTrack.strings;
    const groups = checkedTrack.kind === 'drums' ? [] : checkedTrack.groups;
    if (isDrums) marks.clear();
    else marks.check(newTarget, groups);
    environment.sound.send({
      type: 'setCheckedNotes',
      target: newTarget,
      since,
      strings,
      notes: groups.map(({ start, notes }) => [start, notes.map(({ key }) => key)]),
    });
    if (checkedTrack.kind !== 'drums') {
      drumMarks.clear();
      return;
    }
    const { hits } = checkedTrack;
    drumMarks.check(newTarget, hits);
    environment.sound.send({
      type: 'setCheckedDrums',
      target: newTarget,
      since,
      notes: hits.map(({ start, piece }) => [start, piece]),
    });
  }

  /** Pone el aviso en lugar de la autopista o, sin texto, deja la autopista a la vista. */
  function showNotice(text: string): void {
    notice.textContent = text;
    notice.hidden = text === '';
    highwayArea.hidden = text !== '';
  }

  function showMissingSounds(names: string[]): void {
    missingSoundsNotice.textContent = `Sonidos que no se dibujan: ${names.join(', ')}.`;
    missingSoundsNotice.hidden = names.length === 0;
  }

  return {
    element,
    open(score) {
      const timeline = createTimeline(score);
      // Antes que las órdenes del reproductor, que ya manda alguna al prepararlo.
      environment.sound?.send(loadSongCommand(score, timeline));
      const practice = createPractice(environment.now, timeline.duration);
      const player = createPlayer(environment.now, timeline.duration, timeline.countInAt, {
        lead: environment.lead,
        onTransport: (transport) => {
          transportStartsAt = transport.startsAt;
          practice.onTransport(transport);
          environment.sound?.send({ type: 'setTransport', ...transport });
        },
      });
      player.setSpeed(speed.control.valueAsNumber / 100);
      player.setCountInEnabled(countInEnabled);
      song = { score, timeline, player, practice };
      checkedTrack = null;
      marks.clear();
      drumMarks.clear();
      showLoop();
      viewAt = null;
      highway?.destroy();
      highway = null;
    },
    selectTrack(trackIndex) {
      if (!song) return;
      const track = song.score.tracks[trackIndex]!;
      orderButton.hidden = track.kind === 'drums';
      viewAt = showTrack(song, trackIndex, track);
      checkTrack(song, trackIndex, track);
      showNotice('');
      try {
        highway ??= environment.createHighway(highwayArea);
      } catch (error) {
        if (!(error instanceof No3DError)) throw error;
        showNotice('La autopista no se puede mostrar en este navegador, porque no puede dibujar en 3D.');
      }
      // Sin autopista no se dibuja ningún sonido, y ya lo dice el otro aviso.
      showMissingSounds(highway ? track.missingSounds : []);
      legend.show(track.kind === 'drums' ? 'drums' : 'strings');
      legend.element.hidden = highway === null;
      recording?.enterGame(highway !== null);
    },
    togglePlay,
    pause,
    onPause(listener) {
      pauseListener = listener;
    },
    progress() {
      const { player, practice } = song!;
      return { seconds: practice.seconds, completions: practice.completions, isPlaying: player.isPlaying };
    },
    isSongMoving: () => song !== null && song.player.isPlaying() && song.player.countIn() === null,
  };
}

/** Todo lo que el motor necesita para tocar la canción. */
function loadSongCommand(score: Score, timeline: Timeline): SoundCommand {
  return {
    type: 'loadSong',
    duration: timeline.duration,
    tracks: score.tracks.map(({ isPercussion, gain }, index) => ({
      percussion: isPercussion,
      gain,
      notes: timeline
        .soundEvents(index)
        .map(({ start, duration, key, velocity, program }) => [start, duration, key, velocity, program]),
    })),
    clicks: timeline.clicks(),
  };
}

/** Un guion mientras no hay ninguna nota comprobada. */
function percentageText(percentage: number | null): string {
  return percentage === null ? '—' : `${percentage} %`;
}

/** Como `setHidden`, se llama en cada fotograma: solo toca la página si hay un cambio. */
function setText(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

function setHidden(element: HTMLElement, hidden: boolean): void {
  if (element.hidden !== hidden) element.hidden = hidden;
}
