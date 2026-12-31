import { model, type midi } from '@coderline/alphatab';
import { dominantStroke, drumStroke, missingSoundName, type PercussionSound } from './drums';
import type { DrumHit, Note, Sound, Tempo } from './score-reader';

/** alphaTab mide el tiempo en ticks. */
export const TICKS_PER_QUARTER = 960;

const MAX_KEY = 127;
const MAX_PROGRAM = 127;
/** Intensidad MIDI de ppp y de fff, y lo que sube de una dinámica a la siguiente. */
const MIN_VELOCITY = 15;
const MAX_VELOCITY = 127;
const VELOCITY_STEP = 16;

/** Lo que dura como mucho una nota muerta, en segundos. */
const MAX_DEAD_SECONDS = 0.05;

/** Lo que se perdona por redondeo al comparar posiciones de un compás. */
const ROUNDING_MARGIN = 1e-6;

export function readNotes(track: model.Track, swingSpans: Map<model.Beat, Span>): Note[] {
  return attacksOf(track.staves)
    .map(({ note, bar }) => readNote(note, bar, swingSpans))
    .sort((a, b) => a.bar - b.bar || a.position - b.position || a.string - b.string);
}

/** Los golpes de una pista de percusión y los nombres de los sonidos que no son de una batería normal. */
export function readDrums(
  track: model.Track,
  swingSpans: Map<model.Beat, Span>,
): { hits: DrumHit[]; missingSounds: string[] } {
  // Compás, posición y pieza de cada golpe: los que coinciden en todo son uno.
  const hits = new Map<string, DrumHit>();
  const missingSounds = new Set<string>();
  const sounds = attacksOf(track.staves)
    // alphaTab oculta las ligadas de batería que no tienen nota de origen: no suenan.
    .filter(({ note }) => note.isVisible)
    .map(({ note, bar }) => ({
      bar,
      position: positionOf(note, swingSpans),
      sound: soundOf(note, track),
      grace: note.beat.graceType !== model.GraceType.None,
    }))
    .sort((a, b) => a.bar - b.bar || a.position - b.position);

  for (const { bar, position, sound, grace } of sounds) {
    const stroke = drumStroke(sound);
    if (!stroke) {
      missingSounds.add(missingSoundName(sound));
      continue;
    }
    const key = `${bar}:${position}:${stroke.piece}`;
    const previous = hits.get(key);
    const hiHatStroke = dominantStroke(previous?.hiHatStroke ?? null, stroke.hiHatStroke);
    const hit: DrumHit = { bar, position, piece: stroke.piece, hiHatStroke };
    // Solo es adorno si lo es todo lo que se une en él.
    if (grace && (!previous || previous.grace)) hit.grace = true;
    hits.set(key, hit);
  }
  return { hits: [...hits.values()], missingSounds: [...missingSounds] };
}

/** Lo que se oye de una pista, sea del instrumento que sea. */
export function readSounds(
  track: model.Track,
  isPercussion: boolean,
  swingSpans: Map<model.Beat, Span>,
  tempos: Tempo[],
): Sound[] {
  // Los demás pentagramas repiten a otro o son de guía.
  const staves = track.staves.filter((staff) => staff.role === model.StaffRole.Regular);
  const initialProgram = track.playbackInfo.program;
  const programsByBar = isPercussion ? null : readProgramsByBar(track);
  return attacksOf(staves)
    // alphaTab también da intensidad 0 a las ligadas de batería que no tienen nota de origen.
    .filter(({ note }) => note.playbackVelocity !== 0)
    .map(({ note, bar }) => {
      const position = positionOf(note, swingSpans);
      const duration = durationWithTies(note, swingSpans) / TICKS_PER_QUARTER;
      const barDuration = track.score.masterBars[bar - 1]!.calculateDuration() / TICKS_PER_QUARTER;
      return {
        bar,
        position,
        duration: note.isDead
          ? Math.min(duration, MAX_DEAD_SECONDS / secondsPerQuarterAt(tempos, bar, position / barDuration))
          : duration,
        key: isPercussion ? soundOf(note, track).midi : withinMidiRange(note.realValue),
        velocity: velocityOf(note),
        program: programsByBar ? programAt(programsByBar[bar - 1]!, writtenPositionOf(note.beat)) : initialProgram,
      };
    });
}

/** Un programa MIDI y desde dónde vale, en negras desde el principio de su compás y sin swing. */
interface ProgramChange {
  position: number;
  program: number;
}

/** Los de cada compás escrito, en orden. El primero es el que ya venía sonando. */
function readProgramsByBar(track: model.Track): ProgramChange[][] {
  const changesByBar = track.score.masterBars.map((): ProgramChange[] => []);
  for (const beat of beatsOf(track)) {
    for (const { type, value } of beat.automations) {
      if (type !== model.AutomationType.Instrument || value < 0 || value > MAX_PROGRAM) continue;
      changesByBar[beat.voice.bar.index]!.push({ position: changePositionOf(beat), program: value });
    }
  }

  let { program } = track.playbackInfo;
  return changesByBar.map((changes) => {
    const programs = [{ position: -Infinity, program }, ...changes.sort((a, b) => a.position - b.position)];
    program = programs.at(-1)!.program;
    return programs;
  });
}

/** Un adorno sobre el pulso ocupa su principio y retrasa el beat del cambio: el cambio vale ya para el adorno. */
function changePositionOf(beat: model.Beat): number {
  const firstGrace = beat.graceType === model.GraceType.None ? beat.graceGroup?.beats[0] : undefined;
  return writtenPositionOf(firstGrace?.graceType === model.GraceType.OnBeat ? firstGrace : beat);
}

function programAt(programs: ProgramChange[], position: number): number {
  return programs.filter((change) => change.position <= position + ROUNDING_MARGIN).at(-1)!.program;
}

/** Cambia de octava las notas que MIDI no admite, como algunos armónicos muy agudos. */
function withinMidiRange(key: number): number {
  if (key > MAX_KEY) return key - 12 * Math.ceil((key - MAX_KEY) / 12);
  return key < 0 ? key + 12 * Math.ceil(-key / 12) : key;
}

/** La escrita en el archivo, si la hay, o la de su dinámica con su acento. */
function velocityOf(note: model.Note): number {
  if (note.playbackVelocity !== null) return note.playbackVelocity;
  const steps = note.dynamics + accentSteps(note.accentuated) - (note.isGhost ? 1 : 0);
  return Math.min(MAX_VELOCITY, Math.max(MIN_VELOCITY, MIN_VELOCITY + steps * VELOCITY_STEP));
}

function accentSteps(accent: model.AccentuationType): number {
  if (accent === model.AccentuationType.Heavy) return 2;
  return accent === model.AccentuationType.Normal ? 1 : 0;
}

/** `position` va de 0, el principio del compás, a 1, como en los tempos. */
function secondsPerQuarterAt(tempos: Tempo[], bar: number, position: number): number {
  const tempo = tempos
    .filter((change) => change.bar < bar || (change.bar === bar && change.position <= position + ROUNDING_MARGIN))
    .at(-1);
  return 60 / (tempo ?? tempos[0]!).beatsPerMinute;
}

/** En las pistas de percusión que alphaTab no reconoce, el traste es el número MIDI. */
function soundOf(note: model.Note, track: model.Track): PercussionSound {
  const articulation = track.percussionArticulations[note.percussionArticulation];
  return articulation
    ? { midi: articulation.outputMidiNumber, elementType: articulation.elementType }
    : { midi: note.fret };
}

/** Las notas que se atacan, con el compás escrito en el que suenan. Une todas las voces de los pentagramas. */
function attacksOf(staves: model.Staff[]): { note: model.Note; bar: number }[] {
  return staves
    .flatMap((staff) => staff.bars)
    .flatMap((bar) =>
      notesOf(soundingBar(bar))
        .filter((note) => !note.isTieDestination)
        .map((note) => ({ note, bar: bar.index + 1 })),
    );
}

function notesOf(bar: model.Bar): model.Note[] {
  return bar.voices.flatMap((voice) => voice.beats).flatMap((beat) => beat.notes);
}

/** Los compases con el signo de repetir (%) no traen notas: suena el anterior, o el de dos antes si es doble. */
function soundingBar(bar: model.Bar): model.Bar {
  const { simileMark, previousBar } = bar;
  if (simileMark === model.SimileMark.None) return bar;
  const source = simileMark === model.SimileMark.Simple ? previousBar : previousBar?.previousBar;
  return source ? soundingBar(source) : bar;
}

/** En alphaTab, un beat es un silencio, una nota o un acorde. */
export function beatsOf(track: model.Track): model.Beat[] {
  return track.staves
    .flatMap((staff) => staff.bars)
    .flatMap((bar) => bar.voices)
    .flatMap((voice) => voice.beats);
}

/** Cuándo suena un beat, en ticks desde el principio de su compás. */
export interface Span {
  start: number;
  end: number;
}

/** `playbackStart` no aplica el swing, pero el MIDI que genera alphaTab sí. Solo da los beats de compases con swing. */
export function readSwingSpans(playedBars: midi.MasterBarTickLookup[]): Map<model.Beat, Span> {
  const spans = new Map<model.Beat, Span>();
  for (const { masterBar, firstBeat } of playedBars) {
    if (masterBar.tripletFeel === model.TripletFeel.NoTripletFeel) continue;
    // Un beat aparece en varios trozos si mientras suena empiezan o acaban otros: termina con el último.
    for (let slice = firstBeat; slice; slice = slice.nextBeat) {
      for (const { beat, playbackStart } of slice.highlightedBeats) {
        // Un adorno del compás siguiente puede sonar al final de este.
        if (beat.voice.bar.masterBar !== masterBar) continue;
        spans.set(beat, { start: playbackStart, end: slice.end });
      }
    }
  }
  return spans;
}

function spanOf(beat: model.Beat, swingSpans: Map<model.Beat, Span>): Span {
  return (
    swingSpans.get(beat) ?? { start: beat.playbackStart, end: beat.playbackStart + beat.playbackDuration }
  );
}

/** En negras desde el principio de su compás. */
function positionOf(note: model.Note, swingSpans: Map<model.Beat, Span>): number {
  return spanOf(note.beat, swingSpans).start / TICKS_PER_QUARTER;
}

/** Como `positionOf`, pero donde está escrito: sin swing. */
function writtenPositionOf(beat: model.Beat): number {
  return beat.playbackStart / TICKS_PER_QUARTER;
}

function readNote(note: model.Note, bar: number, swingSpans: Map<model.Beat, Span>): Note {
  return {
    bar,
    position: positionOf(note, swingSpans),
    duration: durationWithTies(note, swingSpans) / TICKS_PER_QUARTER,
    string: note.string,
    fret: note.fret,
    dead: note.isDead,
    key: withinMidiRange(note.realValue),
    unpicked: isUnpicked(note),
  };
}

/** Suena sin volver a picar la cuerda. Las ligadas de duración ni siquiera llegan aquí. */
function isUnpicked(note: model.Note): boolean {
  return (
    note.isHammerPullDestination ||
    note.isLeftHandTapped ||
    note.slideOrigin?.slideOutType === model.SlideOutType.Legato
  );
}

/** En ticks y en el orden escrito: del inicio de la nota al final de la última de sus ligadas. */
function durationWithTies(note: model.Note, swingSpans: Map<model.Beat, Span>): number {
  let last = note;
  while (last.tieDestination) last = last.tieDestination;
  const start = barStart(note.beat) + spanOf(note.beat, swingSpans).start;
  const end = barStart(last.beat) + spanOf(last.beat, swingSpans).end;
  return end - start;
}

/** En ticks desde el principio de la partitura, en el orden escrito. */
function barStart(beat: model.Beat): number {
  return beat.voice.bar.masterBar.start;
}
