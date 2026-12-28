export type TipoDeInstrumento = 'guitarra' | 'bajo' | 'bateria' | 'otro';

/** Los programas MIDI se numeran desde 0, como en alphaTab. */
export function tipoDeInstrumento(programaMidi: number, esPercusion: boolean): TipoDeInstrumento {
  if (esPercusion) return 'bateria';
  if (programaMidi >= 24 && programaMidi <= 31) return 'guitarra';
  // El 32 es el contrabajo, que no se puede elegir.
  if (programaMidi >= 33 && programaMidi <= 39) return 'bajo';
  return 'otro';
}
