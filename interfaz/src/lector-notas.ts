import type { model } from '@coderline/alphatab';
import type { Nota } from './lector';

/** alphaTab mide el tiempo en ticks. */
const TICKS_POR_NEGRA = 960;

/** Une todas las voces y pentagramas de la pista. */
export function leerNotas(pista: model.Track): Nota[] {
  return beatsDe(pista)
    .flatMap((beat) => beat.notes)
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
    duracion: beat.playbackDuration / TICKS_POR_NEGRA,
    cuerda: nota.string,
    traste: nota.fret,
    muerta: nota.isDead,
  };
}
