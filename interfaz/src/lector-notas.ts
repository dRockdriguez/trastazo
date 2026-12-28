import type { model } from '@coderline/alphatab';
import type { Nota } from './lector';

/** alphaTab mide el tiempo en ticks. */
export const TICKS_POR_NEGRA = 960;

/** Une todas las voces y pentagramas de la pista. */
export function leerNotas(pista: model.Track): Nota[] {
  return beatsDe(pista)
    .flatMap((beat) => beat.notes)
    .filter((nota) => !nota.isTieDestination)
    .map(leerNota)
    .sort((a, b) => a.compas - b.compas || a.posicion - b.posicion || a.cuerda - b.cuerda);
}

/** En alphaTab, un beat es un silencio, una nota o un acorde. */
export function beatsDe(pista: model.Track): model.Beat[] {
  return pista.staves
    .flatMap((pentagrama) => pentagrama.bars)
    .flatMap((compas) => compas.voices)
    .flatMap((voz) => voz.beats);
}

function leerNota(nota: model.Note): Nota {
  const { beat } = nota;
  return {
    compas: beat.voice.bar.index + 1,
    posicion: beat.playbackStart / TICKS_POR_NEGRA,
    duracion: duracionConLigadas(nota) / TICKS_POR_NEGRA,
    cuerda: nota.string,
    traste: nota.fret,
    muerta: nota.isDead,
  };
}

/** En ticks y en el orden escrito: del inicio de la nota al final de la última de sus ligadas. */
function duracionConLigadas(nota: model.Note): number {
  let ultima = nota;
  while (ultima.tieDestination) ultima = ultima.tieDestination;
  return ultima.beat.absolutePlaybackStart + ultima.beat.playbackDuration - nota.beat.absolutePlaybackStart;
}
