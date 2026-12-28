export type InstrumentKind = 'guitar' | 'bass' | 'drums' | 'other';

/** Los programas MIDI se numeran desde 0, como en alphaTab. */
export function instrumentKind(midiProgram: number, isPercussion: boolean): InstrumentKind {
  if (isPercussion) return 'drums';
  if (midiProgram >= 24 && midiProgram <= 31) return 'guitar';
  // El 32 es el contrabajo, que no se puede elegir.
  if (midiProgram >= 33 && midiProgram <= 39) return 'bass';
  return 'other';
}

/** Familias del estándar General MIDI, de 8 programas cada una. */
const FAMILIES = [
  'Teclado',
  'Percusión afinada',
  'Teclado',
  'Guitarra',
  'Bajo',
  'Cuerda',
  'Conjunto',
  'Metales',
  'Viento',
  'Viento',
  'Sintetizador',
  'Sintetizador',
  'Sintetizador',
  'Instrumento tradicional',
  'Percusión',
  'Efectos',
];

/** Nombre que ve el usuario. Los programas MIDI se numeran desde 0, como en alphaTab. */
export function instrumentName(midiProgram: number, isPercussion: boolean): string {
  if (isPercussion) return 'Batería';
  if (midiProgram === 32) return 'Contrabajo';
  if (midiProgram >= 52 && midiProgram <= 54) return 'Voz';
  if (midiProgram === 105) return 'Banjo';
  return FAMILIES[Math.floor(midiProgram / 8)] ?? 'Otro instrumento';
}
