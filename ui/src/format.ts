/** Reconoce por su contenido los archivos `.gp3`, `.gp4`, `.gp5`, `.gpx` y `.gp`. El nombre del archivo no cuenta. */
export function isGuitarPro(bytes: Uint8Array): boolean {
  return isGp(bytes) || isGpx(bytes) || isGp3To5(bytes);
}

/** Un `.gp` es un ZIP con la entrada `score.gpif`. Otros formatos, como `.mxl`, también son ZIP. */
function isGp(bytes: Uint8Array): boolean {
  if (!hasText(bytes, 0, 'PK\x03\x04')) return false;
  const directory = zipDirectory(bytes);
  return directory !== null && asText(directory).includes('score.gpif');
}

function isGpx(bytes: Uint8Array): boolean {
  return hasText(bytes, 0, 'BCFZ') || hasText(bytes, 0, 'BCFS');
}

/** El primer byte es la longitud del texto de la versión. */
function isGp3To5(bytes: Uint8Array): boolean {
  return hasText(bytes, 1, 'FICHIER GUITAR PRO');
}

const END_RECORD_SIZE = 22;
const MAX_COMMENT_SIZE = 0xffff;

/**
 * Devuelve la lista de entradas del ZIP, o null si falta su registro final, como en un archivo cortado.
 * Detrás del registro solo puede ir un comentario, que debe acabar justo al final del archivo.
 */
function zipDirectory(bytes: Uint8Array): Uint8Array | null {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const lastOffset = bytes.length - END_RECORD_SIZE;
  const firstOffset = Math.max(0, lastOffset - MAX_COMMENT_SIZE);
  for (let endRecord = lastOffset; endRecord >= firstOffset; endRecord--) {
    if (!hasText(bytes, endRecord, 'PK\x05\x06')) continue;
    if (data.getUint16(endRecord + 20, true) !== lastOffset - endRecord) continue;
    const size = data.getUint32(endRecord + 12, true);
    const start = data.getUint32(endRecord + 16, true);
    return bytes.subarray(start, start + size);
  }
  return null;
}

function hasText(bytes: Uint8Array, position: number, text: string): boolean {
  return asText(bytes.subarray(position, position + text.length)) === text;
}

function asText(bytes: Uint8Array): string {
  return new TextDecoder('latin1').decode(bytes);
}
