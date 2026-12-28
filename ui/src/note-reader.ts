import { model, type midi } from '@coderline/alphatab';
import type { Note } from './score-reader';

/** alphaTab mide el tiempo en ticks. */
export const TICKS_PER_QUARTER = 960;

/** Une todas las voces y pentagramas de la pista. */
export function readNotes(track: model.Track, swingSpans: Map<model.Beat, Span>): Note[] {
  return track.staves
    .flatMap((staff) => staff.bars)
    .flatMap((bar) =>
      notesOf(soundingBar(bar))
        .filter((note) => !note.isTieDestination)
        .map((note) => readNote(note, bar.index + 1, swingSpans)),
    )
    .sort((a, b) => a.bar - b.bar || a.position - b.position || a.string - b.string);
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

function readNote(note: model.Note, bar: number, swingSpans: Map<model.Beat, Span>): Note {
  const { beat } = note;
  return {
    bar,
    position: spanOf(beat, swingSpans).start / TICKS_PER_QUARTER,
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
