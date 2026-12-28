import { No3DError, type Highway } from './highway';
import { createElementWithText } from './elements';
import { createScene, visibleBoundaries, type HighwayScene } from './scene';
import type { Score } from './score-reader';
import { createTimeline, type Timeline } from './timeline';
import { createMinimap } from './minimap';
import { createPlayer, type Player } from './player';

/** Lo que la pantalla necesita del navegador. Los tests ponen el suyo. */
export interface Environment {
  /** Hora en segundos, desde cualquier origen. */
  now(): number;
  /** Llama a `draw` en cada fotograma, sin parar. */
  onEachFrame(draw: () => void): void;
  createHighway(container: HTMLElement): Highway;
}

/** La autopista y sus controles. Hay uno para toda la vida de la página. */
export interface PlaybackPanel {
  element: HTMLElement;
  /** Deja la canción al principio y en pausa, con el panel oculto hasta que se elija una pista. */
  open(score: Score): void;
  /** Muestra la pista sin mover la canción. El panel tiene que estar ya en la página. */
  selectTrack(trackIndex: number): void;
}

interface Song {
  score: Score;
  timeline: Timeline;
  player: Player;
}

interface ShownTrack {
  scene: HighwayScene;
  stringCount: number;
}

export function createPlaybackPanel(environment: Environment): PlaybackPanel {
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
  view.append(highwayArea, notice, countInElement);

  const playButton = createButton('Reproducir');
  const restartButton = createButton('Volver al principio');
  const orderButton = createToggle('Cuerda grave arriba', false, (pressed) => {
    lowOnTop = pressed;
  });
  const countInButton = createToggle('Cuenta atrás', true, (pressed) => {
    countInEnabled = pressed;
    song?.player.setCountInEnabled(countInEnabled);
  });
  const speed = createSpeedControl((selected) => song?.player.setSpeed(selected));
  const bar = document.createElement('p');
  const clearLoopButton = createButton('Quitar repetición');

  const controls = document.createElement('div');
  controls.className = 'controls';
  controls.append(
    playButton,
    restartButton,
    orderButton,
    countInButton,
    speed.element,
    bar,
    clearLoopButton,
  );

  const element = document.createElement('section');
  element.className = 'playback';
  element.setAttribute('aria-label', 'Reproducción');
  element.hidden = true;
  element.append(minimap.element, view, controls);

  let lowOnTop = false;
  let countInEnabled = true;
  let song: Song | null = null;
  let shownTrack: ShownTrack | null = null;
  let highway: Highway | null = null;

  playButton.addEventListener('click', () => {
    if (!song) return;
    const { player } = song;
    if (player.isPlaying()) player.pause();
    else player.play();
  });
  restartButton.addEventListener('click', () => song?.player.restart());
  clearLoopButton.addEventListener('click', () => {
    song?.player.clearLoop();
    showLoop();
  });

  environment.onEachFrame(() => {
    if (!song || element.hidden) return;
    const { score, timeline, player } = song;
    const seconds = player.seconds();
    setText(playButton, player.isPlaying() ? 'Pausar' : 'Reproducir');
    const barText = `Compás ${timeline.barAt(seconds)} de ${score.bars}`;
    setText(bar, barText);
    const countIn = player.countIn();
    setText(countInElement, String(countIn ?? ''));
    setHidden(countInElement, countIn === null);
    if (!shownTrack) return;
    minimap.advance(seconds, barText);
    const { scene, stringCount } = shownTrack;
    highway?.draw({
      notes: scene.at(seconds, lowOnTop),
      barBoundaries: visibleBoundaries(timeline.barBoundaries, seconds),
      stringCount,
      lowOnTop,
    });
  });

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

  /** Pone el aviso en lugar de la autopista o, sin texto, deja la autopista a la vista. */
  function showNotice(text: string): void {
    notice.textContent = text;
    notice.hidden = text === '';
    highwayArea.hidden = text !== '';
  }

  return {
    element,
    open(score) {
      const timeline = createTimeline(score);
      const player = createPlayer(environment.now, timeline.duration, timeline.countInAt);
      player.setSpeed(speed.selected());
      player.setCountInEnabled(countInEnabled);
      song = { score, timeline, player };
      showLoop();
      element.hidden = true;
      shownTrack = null;
      highway?.destroy();
      highway = null;
    },
    selectTrack(trackIndex) {
      if (!song) return;
      const { kind, strings } = song.score.tracks[trackIndex]!;
      element.hidden = false;
      minimap.element.hidden = kind === 'drums';
      if (kind === 'drums') {
        shownTrack = null;
        showNotice('La vista de batería aún no existe.');
        return;
      }

      const events = song.timeline.events(trackIndex);
      minimap.show(song.timeline.barBoundaries, events);
      shownTrack = {
        scene: createScene(events, strings.length),
        stringCount: strings.length,
      };
      showNotice('');
      try {
        highway ??= environment.createHighway(highwayArea);
      } catch (error) {
        if (!(error instanceof No3DError)) throw error;
        showNotice('La autopista no se puede mostrar en este navegador, porque no puede dibujar en 3D.');
      }
    },
  };
}

/** Como `setHidden`, se llama en cada fotograma: solo toca la página si hay un cambio. */
function setText(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

function setHidden(element: HTMLElement, hidden: boolean): void {
  if (element.hidden !== hidden) element.hidden = hidden;
}

function createButton(text: string): HTMLButtonElement {
  const button = createElementWithText('button', text);
  button.type = 'button';
  return button;
}

/** Botón que se queda pulsado mientras está activado. */
function createToggle(
  text: string,
  initiallyPressed: boolean,
  onChange: (pressed: boolean) => void,
): HTMLButtonElement {
  let pressed = initiallyPressed;
  const button = createButton(text);
  button.setAttribute('aria-pressed', String(pressed));
  button.addEventListener('click', () => {
    pressed = !pressed;
    button.setAttribute('aria-pressed', String(pressed));
    onChange(pressed);
  });
  return button;
}

interface SpeedControl {
  element: HTMLElement;
  /** 1 es el 100 %. */
  selected(): number;
}

function createSpeedControl(onChange: (speed: number) => void): SpeedControl {
  const control = document.createElement('input');
  control.type = 'range';
  control.min = '50';
  control.max = '100';
  control.step = '5';
  control.value = '100';
  control.setAttribute('aria-label', 'Velocidad');
  const percentage = createElementWithText('span', '100 %');
  const element = createElementWithText('label', 'Velocidad');
  element.append(control, percentage);

  const selected = () => control.valueAsNumber / 100;
  control.addEventListener('input', () => {
    percentage.textContent = `${control.value} %`;
    onChange(selected());
  });
  return { element, selected };
}
