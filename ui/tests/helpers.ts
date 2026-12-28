import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Lee una partitura de prueba de `tests/scores/` como un Uint8Array normal, no un Buffer de Node. */
export function readTestScore(file: string): Uint8Array {
  return new Uint8Array(readFileSync(join(import.meta.dirname, 'scores', file)));
}
