import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createSoundBridge,
  type AudioClock,
  type DrumHitReading,
  type NoteMarks,
  type NoticeCode,
  type SoundCommand,
  type SoundState,
  type TunerReading,
} from '../src/sound-bridge';

/** Los mismos ejemplos que leen los tests de `desktop/`, para que los dos lados no se separen. */
const readExample = (file: string): unknown =>
  JSON.parse(readFileSync(join(import.meta.dirname, '../../desktop/protocol', file), 'utf8'));

const STATE = readExample('sound-state.json') as SoundState;
const COMMANDS = readExample('sound-commands.json') as SoundCommand[];
const AUDIO_CLOCK = readExample('audio-clock.json') as AudioClock;
const CHECKED_NOTES = readExample('checked-notes.json') as SoundCommand[];
const NOTE_MARKS = readExample('note-marks.json') as NoteMarks;
const TUNER_READING = readExample('tuner-reading.json') as TunerReading;
const DRUM_HITS = readExample('drum-hit.json') as DrumHitReading[];

/** Las órdenes de la canción, escritas con los tipos de la página para comprobar que son los del ejemplo. */
const SONG_COMMANDS: SoundCommand[] = [
  {
    type: 'loadSong',
    duration: 24.5,
    tracks: [
      {
        percussion: false,
        gain: 0.75,
        notes: [
          [0, 0.5, 40, 95, 27],
          [2.25, 1.5, 47, 111, 30],
        ],
      },
      { percussion: true, gain: 1, notes: [[0.5, 0.25, 38, 127, 0]] },
      { percussion: false, gain: 0.5, notes: [] },
    ],
    clicks: [
      [0, true],
      [0.5, false],
      [1, false],
    ],
  },
  {
    type: 'setTransport',
    startsAt: 1234.5,
    playing: true,
    seconds: 8.25,
    countIn: { beats: 2.5, secondsPerBeat: 0.5, total: 4 },
    loop: { from: 4, to: 10 },
    speed: 0.75,
  },
  {
    type: 'setTransport',
    startsAt: 1240.25,
    playing: false,
    seconds: 9,
    countIn: { beats: 0, secondsPerBeat: 0, total: 0 },
    loop: null,
    speed: 1,
  },
  { type: 'setMasterVolume', volume: 70 },
  { type: 'setMetronomeVolume', volume: 20 },
  { type: 'setMetronomeOn', on: false },
  { type: 'setTrackVolume', track: 2, volume: 30 },
  { type: 'setTrackEnabled', track: 1, on: false },
  { type: 'setNoteSpacing', spacing: 180 },
  { type: 'setTunerOpen', open: true },
  { type: 'setTunerOpen', open: false },
  { type: 'setDrums', id: 'TD-07' },
  { type: 'learnDrumPad', pad: 'midTom' },
  { type: 'learnDrumPad', pad: null },
  { type: 'resetDrumPads' },
  {
    type: 'setCheckedDrums',
    target: 4,
    since: 2.5,
    notes: [
      [1, 'kick'],
      [1, 'snare'],
      [1.5, 'hiHat'],
      [2, 'hiHatPedal'],
    ],
  },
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
  const app = {
    target,
    sent,
    /** Lo que hace la app al recibir un mensaje de la página. */
    onMessage: () => {},
    emit(name: string, data: unknown) {
      for (const entry of listeners.filter((other) => other.name === name)) entry.listener(data);
    },
    setVisibility(value: DocumentVisibilityState) {
      Object.defineProperty(target.document, 'visibilityState', { configurable: true, value });
      Object.defineProperty(target.document, 'hidden', { configurable: true, value: value === 'hidden' });
      target.document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    },
  };
  const backend = {
    addEventListener(name: string, listener: (data: unknown) => void) {
      listeners.push({ name, listener });
    },
    emitEvent(name: string, data: unknown) {
      sent.push({ name, data });
      app.onMessage();
    },
  };
  Object.assign(target, { __JUCE__: { backend } });
  return app;
}

const READY = { name: 'soundCommand', data: { type: 'ready' } };

afterEach(() => document.body.replaceChildren());

describe('Puente de sonido con la app de escritorio', () => {
  it('Página de prueba: en el navegador, sin la app, no hay puente', () => {
    expect(createSoundBridge(openWindow())).toBeNull();
  });

  it('recibe el estado completo cada vez que la app lo manda', () => {
    const app = openAppWindow();
    const received: SoundState[] = [];
    createSoundBridge(app.target)!.onState((state) => received.push(state));

    app.emit('soundState', STATE);
    app.emit('soundState', { ...STATE, listening: true });

    expect(received).toEqual([STATE, { ...STATE, listening: true }]);
  });

  it('Una sola entrada: el estado dice su clase y si se escucha, y «Escuchar mi instrumento» es una sola orden', () => {
    const state: Pick<SoundState, 'inputKind' | 'listening'> = { inputKind: 'audio', listening: false };
    const command: SoundCommand = { type: 'setListening', on: true };

    expect(STATE).toMatchObject(state);
    expect(COMMANDS).toContainEqual(command);
  });

  it('Nivel de entrada: recibe cada valor, de 0 a 1', () => {
    const app = openAppWindow();
    const received: number[] = [];
    createSoundBridge(app.target)!.onInputLevel((peak) => received.push(peak));

    for (const peak of [0.25, 1, 0]) app.emit('inputLevel', { peak });

    expect(received).toEqual([0.25, 1, 0]);
  });

  it('el estado trae los volúmenes principal y del metrónomo, y los avisos de elegir solo la entrada o la salida', () => {
    const app = openAppWindow();
    const received: SoundState[] = [];
    createSoundBridge(app.target)!.onState((state) => received.push(state));

    app.emit('soundState', STATE);

    const { masterVolume, metronomeVolume, notices } = received[0]!;
    const chooseOne: NoticeCode[] = ['chooseInput', 'chooseOutput'];
    expect({ masterVolume, metronomeVolume }).toEqual({ masterVolume: 70, metronomeVolume: 20 });
    expect(notices.map(({ code }) => code)).toEqual(expect.arrayContaining(chooseOne));
  });

  it('Reloj del audio: recibe cada mensaje como en el ejemplo, también sin aparato', () => {
    const app = openAppWindow();
    const received: AudioClock[] = [];
    createSoundBridge(app.target)!.onAudioClock((clock) => received.push(clock));
    const withoutDevice: AudioClock = { seconds: 1234.75, lead: 0, running: false };

    app.emit('audioClock', AUDIO_CLOCK);
    app.emit('audioClock', withoutDevice);

    expect(received).toEqual([{ seconds: 1234.5, lead: 0.046875, running: true }, withoutDevice]);
  });

  it('las órdenes de la canción, el transporte, los volúmenes, la separación y la batería son las del ejemplo', () => {
    expect(COMMANDS.slice(-SONG_COMMANDS.length)).toEqual(SONG_COMMANDS);
  });

  it('las notas a comprobar son las del ejemplo, y con batería van vacías', () => {
    const expected: SoundCommand[] = [
      {
        type: 'setCheckedNotes',
        target: 3,
        since: expect.any(Number),
        strings: [40, 45, 50, 55, 59, 64],
        notes: [
          [0, [40]],
          [2.25, [47, 52, 56]],
        ],
      },
      { type: 'setCheckedNotes', target: 4, since: expect.any(Number), strings: [], notes: [] },
    ];

    expect(CHECKED_NOTES).toEqual(expected);
  });

  it('Marcas: recibe cada resultado como en el ejemplo', () => {
    const app = openAppWindow();
    const received: NoteMarks[] = [];
    createSoundBridge(app.target)!.onNoteMarks((marks) => received.push(marks));

    app.emit('noteMarks', NOTE_MARKS);

    expect(received).toEqual([{ target: 3, marks: [[0, true], [1, false]], early: [2] }]);
  });

  it('Golpes de batería: recibe cada uno como en el ejemplo, también el de un pad sin pieza', () => {
    const app = openAppWindow();
    const received: DrumHitReading[] = [];
    createSoundBridge(app.target)!.onDrumHit((hit) => received.push(hit));

    for (const hit of DRUM_HITS) app.emit('drumHit', hit);

    expect(received).toEqual([
      { note: 38, pad: 'snare' },
      { note: 25, pad: null },
    ]);
  });

  it('Afinador: recibe cada medida como en el ejemplo, también sin ninguna nota', () => {
    const app = openAppWindow();
    const received: TunerReading[] = [];
    createSoundBridge(app.target)!.onTunerReading((reading) => received.push(reading));

    app.emit('tunerReading', TUNER_READING);
    app.emit('tunerReading', { hz: null });

    expect(received).toEqual([{ hz: 82.41 }, { hz: null }]);
  });

  it.each([...COMMANDS, ...CHECKED_NOTES])('manda la orden como en el ejemplo: %j', (command) => {
    const app = openAppWindow();

    createSoundBridge(app.target)!.send(command);

    expect(app.sent).toEqual([{ name: 'soundCommand', data: command }]);
  });

  it('al cargar, también si es una recarga, calla la canción anterior, enciende el metrónomo, cierra el afinador y pide el estado una vez', () => {
    const app = openAppWindow();
    const received: SoundState[] = [];
    app.onMessage = () => app.emit('soundState', STATE);
    const bridge = createSoundBridge(app.target)!;
    expect(app.sent).toEqual([]);

    bridge.onState((state) => received.push(state));

    const start = [
      { type: 'loadSong', duration: 0, tracks: [], clicks: [] },
      { type: 'setMetronomeOn', on: true },
      { type: 'setTunerOpen', open: false },
    ].map((data) => ({ name: 'soundCommand', data }));
    expect(app.sent).toEqual([...start, READY]);
    expect(received.at(-1)).toEqual(STATE);
  });

  it('vuelve a pedir el estado cada vez que la página vuelve a estar visible, y no al ocultarse', () => {
    const app = openAppWindow();
    createSoundBridge(app.target)!.onState(() => {});
    app.sent.length = 0;

    app.setVisibility('hidden');
    expect(app.sent).toEqual([]);
    app.setVisibility('visible');
    expect(app.sent).toEqual([READY]);

    app.setVisibility('hidden');
    app.setVisibility('visible');
    expect(app.sent).toEqual([READY, READY]);
  });
});
