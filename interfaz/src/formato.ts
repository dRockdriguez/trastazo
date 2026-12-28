/** Reconoce por su contenido los archivos `.gp3`, `.gp4`, `.gp5`, `.gpx` y `.gp`. El nombre del archivo no cuenta. */
export function esGuitarPro(bytes: Uint8Array): boolean {
  return esGp(bytes) || esGpx(bytes) || esGp3A5(bytes);
}

/** Un `.gp` es un ZIP con la entrada `score.gpif`. Otros formatos, como `.mxl`, también son ZIP. */
function esGp(bytes: Uint8Array): boolean {
  if (!tieneTexto(bytes, 0, 'PK\x03\x04')) return false;
  const indice = indiceDelZip(bytes);
  return indice !== null && comoTexto(indice).includes('score.gpif');
}

function esGpx(bytes: Uint8Array): boolean {
  return tieneTexto(bytes, 0, 'BCFZ') || tieneTexto(bytes, 0, 'BCFS');
}

/** El primer byte es la longitud del texto de la versión. */
function esGp3A5(bytes: Uint8Array): boolean {
  return tieneTexto(bytes, 1, 'FICHIER GUITAR PRO');
}

const TAMANO_REGISTRO_FINAL = 22;
const TAMANO_MAXIMO_COMENTARIO = 0xffff;

/**
 * Devuelve la lista de entradas del ZIP, o null si falta su registro final, como en un archivo cortado.
 * Detrás del registro solo puede ir un comentario, que debe acabar justo al final del archivo.
 */
function indiceDelZip(bytes: Uint8Array): Uint8Array | null {
  const datos = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ultimo = bytes.length - TAMANO_REGISTRO_FINAL;
  const primero = Math.max(0, ultimo - TAMANO_MAXIMO_COMENTARIO);
  for (let registro = ultimo; registro >= primero; registro--) {
    if (!tieneTexto(bytes, registro, 'PK\x05\x06')) continue;
    if (datos.getUint16(registro + 20, true) !== ultimo - registro) continue;
    const tamano = datos.getUint32(registro + 12, true);
    const inicio = datos.getUint32(registro + 16, true);
    return bytes.subarray(inicio, inicio + tamano);
  }
  return null;
}

function tieneTexto(bytes: Uint8Array, posicion: number, texto: string): boolean {
  return comoTexto(bytes.subarray(posicion, posicion + texto.length)) === texto;
}

function comoTexto(bytes: Uint8Array): string {
  return new TextDecoder('latin1').decode(bytes);
}
