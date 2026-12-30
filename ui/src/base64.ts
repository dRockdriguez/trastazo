/** Cuántos bytes se pasan a texto de una vez: con más, se podría llenar la pila. */
const TEXT_BLOCK = 0x8000;

export function toBase64(bytes: Uint8Array): string {
  let text = '';
  for (let start = 0; start < bytes.length; start += TEXT_BLOCK) {
    text += String.fromCharCode(...bytes.subarray(start, start + TEXT_BLOCK));
  }
  return btoa(text);
}

export function fromBase64(base64: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
}
