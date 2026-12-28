import { model, type midi } from '@coderline/alphatab';
import type { Nota } from './lector';

/** alphaTab mide el tiempo en ticks. */
export const TICKS_POR_NEGRA = 960;

/** Une todas las voces y pentagramas de la pista. */
export function leerNotas(pista: model.Track, tramosConSwing: Map<model.Beat, Tramo>): Nota[] {
  return pista.staves
    .flatMap((pentagrama) => pentagrama.bars)
    .flatMap((compas) =>
      notasDe(compasQueSuena(compas))
        .filter((nota) => !nota.isTieDestination)
        .map((nota) => leerNota(nota, compas.index + 1, tramosConSwing)),
    )
    .sort((a, b) => a.compas - b.compas || a.posicion - b.posicion || a.cuerda - b.cuerda);
}

function notasDe(compas: model.Bar): model.Note[] {
  return compas.voices.flatMap((voz) => voz.beats).flatMap((beat) => beat.notes);
}

/** Los compases con el signo de repetir (%) no traen notas: suena el anterior, o el de dos antes si es doble. */
function compasQueSuena(compas: model.Bar): model.Bar {
  const { simileMark, previousBar } = compas;
  if (simileMark === model.SimileMark.None) return compas;
  const origen = simileMark === model.SimileMark.Simple ? previousBar : previousBar?.previousBar;
  return origen ? compasQueSuena(origen) : compas;
}

/** En alphaTab, un beat es un silencio, una nota o un acorde. */
export function beatsDe(pista: model.Track): model.Beat[] {
  return pista.staves
    .flatMap((pentagrama) => pentagrama.bars)
    .flatMap((compas) => compas.voices)
    .flatMap((voz) => voz.beats);
}

/** Cuándo suena un beat, en ticks desde el principio de su compás. */
export interface Tramo {
  inicio: number;
  fin: number;
}

/** `playbackStart` no aplica el swing, pero el MIDI que genera alphaTab sí. Solo da los beats de compases con swing. */
export function leerTramosConSwing(compasesTocados: midi.MasterBarTickLookup[]): Map<model.Beat, Tramo> {
  const tramos = new Map<model.Beat, Tramo>();
  for (const { masterBar, firstBeat } of compasesTocados) {
    if (masterBar.tripletFeel === model.TripletFeel.NoTripletFeel) continue;
    // Un beat aparece en varios trozos si mientras suena empiezan o acaban otros: termina con el último.
    for (let trozo = firstBeat; trozo; trozo = trozo.nextBeat) {
      for (const { beat, playbackStart } of trozo.highlightedBeats) {
        // Un adorno del compás siguiente puede sonar al final de este.
        if (beat.voice.bar.masterBar !== masterBar) continue;
        tramos.set(beat, { inicio: playbackStart, fin: trozo.end });
      }
    }
  }
  return tramos;
}

function tramoDe(beat: model.Beat, tramosConSwing: Map<model.Beat, Tramo>): Tramo {
  return (
    tramosConSwing.get(beat) ?? { inicio: beat.playbackStart, fin: beat.playbackStart + beat.playbackDuration }
  );
}

function leerNota(nota: model.Note, compas: number, tramosConSwing: Map<model.Beat, Tramo>): Nota {
  const { beat } = nota;
  return {
    compas,
    posicion: tramoDe(beat, tramosConSwing).inicio / TICKS_POR_NEGRA,
    duracion: duracionConLigadas(nota, tramosConSwing) / TICKS_POR_NEGRA,
    cuerda: nota.string,
    traste: nota.fret,
    muerta: nota.isDead,
  };
}

/** En ticks y en el orden escrito: del inicio de la nota al final de la última de sus ligadas. */
function duracionConLigadas(nota: model.Note, tramosConSwing: Map<model.Beat, Tramo>): number {
  let ultima = nota;
  while (ultima.tieDestination) ultima = ultima.tieDestination;
  const inicio = inicioDelCompas(nota.beat) + tramoDe(nota.beat, tramosConSwing).inicio;
  const fin = inicioDelCompas(ultima.beat) + tramoDe(ultima.beat, tramosConSwing).fin;
  return fin - inicio;
}

/** En ticks desde el principio de la partitura, en el orden escrito. */
function inicioDelCompas(beat: model.Beat): number {
  return beat.voice.bar.masterBar.start;
}
