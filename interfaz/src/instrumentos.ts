export type TipoDeInstrumento = 'guitarra' | 'bajo' | 'bateria' | 'otro';

/** Los programas MIDI se numeran desde 0, como en alphaTab. */
export function tipoDeInstrumento(programaMidi: number, esPercusion: boolean): TipoDeInstrumento {
  if (esPercusion) return 'bateria';
  if (programaMidi >= 24 && programaMidi <= 31) return 'guitarra';
  // El 32 es el contrabajo, que no se puede elegir.
  if (programaMidi >= 33 && programaMidi <= 39) return 'bajo';
  return 'otro';
}

/** Familias del estándar General MIDI, de 8 programas cada una. */
const FAMILIAS = [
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
export function nombreDeInstrumento(programaMidi: number, esPercusion: boolean): string {
  if (esPercusion) return 'Batería';
  if (programaMidi === 32) return 'Contrabajo';
  if (programaMidi >= 52 && programaMidi <= 54) return 'Voz';
  if (programaMidi === 105) return 'Banjo';
  return FAMILIAS[Math.floor(programaMidi / 8)] ?? 'Otro instrumento';
}
