const MAX = 480 * 1024;

// Solo imágenes JPEG acotadas, tanto de la cámara como de un registro bibliográfico.
export function jpegValido(bytes) {
  if (bytes.length < 16 || bytes.length > MAX || bytes[0] !== 255 || bytes[1] !== 216) return false;
  for (let i = 2; i + 9 < bytes.length && bytes[i] === 255;) {
    const marca = bytes[i + 1], largo = bytes[i + 2] * 256 + bytes[i + 3];
    if (largo < 2 || i + 2 + largo > bytes.length) return false;
    if (marca === 192 || marca === 194) {
      const h = bytes[i + 5] * 256 + bytes[i + 6], w = bytes[i + 7] * 256 + bytes[i + 8];
      return largo >= 11 && Math.min(w, h) >= 64 && Math.max(w, h) <= 1024
        && bytes[bytes.length - 2] === 255 && bytes[bytes.length - 1] === 217;
    }
    i += largo + 2;
  }
  return false;
}

export function codificar(bytes) {
  if (typeof bytes.toBase64 === 'function') return bytes.toBase64();
  let binario = '';
  for (let i = 0; i < bytes.length; i += 8192) binario += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binario);
}
