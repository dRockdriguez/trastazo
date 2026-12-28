import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Lee una partitura de prueba de `tests/partituras/` como un Uint8Array normal, no un Buffer de Node. */
export function leerPartituraDePrueba(archivo: string): Uint8Array {
  return new Uint8Array(readFileSync(join(import.meta.dirname, 'partituras', archivo)));
}
