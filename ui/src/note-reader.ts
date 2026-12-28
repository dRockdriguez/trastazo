import { model, type midi } from '@coderline/alphatab';
import { dominantStroke, drumStroke, missingSoundName, type PercussionSound } from './drums';
import type { DrumHit, Note } from './score-reader';

/** alphaTab mide el tiempo en ticks. */
export const TICKS_PER_QUARTER = 960;

export function readNotes(track: model.Track, swingSpans: Map<model.Beat, Span>): Note[] {
  return attacksOf(track)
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
  const sounds = attacksOf(track)
    // alphaTab oculta las ligadas de batería que no tienen nota de origen: no suenan.
    .filter(({ note }) => note.isVisible)
    .map(({ note, bar }) => ({ bar, position: positionOf(note, swingSpans), sound: soundOf(note, track) }))
    .sort((a, b) => a.bar - b.bar || a.position - b.position);

  for (const { bar, position, sound } of sounds) {
    const stroke = drumStroke(sound);
    if (!stroke) {
      missingSounds.add(missingSoundName(sound));
      continue;
    }
    const key = `${bar}:${position}:${stroke.piece}`;
    const previousStroke = hits.get(key)?.hiHatStroke ?? null;
    hits.set(key, { bar, position, piece: stroke.piece, hiHatStroke: dominantStroke(previousStroke, stroke.hiHatStroke) });
  }
  return { hits: [...hits.values()], missingSounds: [...missingSounds] };
}

/** En las pistas de percusión que alphaTab no reconoce, el traste es el número MIDI. */
function soundOf(note: model.Note, track: model.Track): PercussionSound {
  const articulation = track.percussionArticulations[note.percussionArticulation];
  return articulation
    ? { midi: articulation.outputMidiNumber, elementType: articulation.elementType }
    : { midi: note.fret };
}

/** Las notas que se atacan, con el compás escrito en el que suenan. Une todas las voces y pentagramas de la pista. */
function attacksOf(track: model.Track): { note: model.Note; bar: number }[] {
  return track.staves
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

function readNote(note: model.Note, bar: number, swingSpans: Map<model.Beat, Span>): Note {
  return {
    bar,
    position: positionOf(note, swingSpans),
    duration: durationWithTies(note, swingSpans) / TICKS_PER_QUARTER,
    string: note.string,
    fret: note.fret,
    dead: note.isDead,
  };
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
