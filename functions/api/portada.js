import {verificarLectura} from '../../reconocimiento/portadas.mjs';
import {analizarPortada} from '../../reconocimiento/ia.mjs';

const MAX = 480 * 1024;
function respuesta(datos, status = 200) {
  return Response.json(datos, {status, headers: {
    'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'
  }});
}

// Solo JPEG acotado generado por canvas. No se siguen URLs del cliente.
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

export async function onRequestPost(contexto) {
  const {request} = contexto;
  const origen = request.headers.get('Origin');
  if (origen !== new URL(request.url).origin || request.headers.get('X-Biblioteca') !== 'portada') {
    return respuesta({error: 'origen'}, 403);
  }
  if (request.headers.get('Content-Type') !== 'image/jpeg') return respuesta({error: 'formato'}, 415);
  const size = Number(request.headers.get('Content-Length'));
  if (!size || size > MAX) return respuesta({error: 'tamano'}, 413);
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (!jpegValido(bytes)) return respuesta({error: 'imagen'}, 400);
  try {
    const lectura = await analizarPortada(contexto, codificar(bytes));
    const ficha = await verificarLectura(lectura, request.signal);
    return respuesta({ficha});
  } catch (error) {
    const motivo = /^(inactiva|limite|demora|formato)$/.test(error.message) ? error.message :
      /429|quota|limit/i.test(error.message) ? 'limite' : 'servicio';
    return respuesta({error: motivo}, motivo === 'limite' ? 429 : 503);
  }
}

function codificar(bytes) {
  if (typeof bytes.toBase64 === 'function') return bytes.toBase64();
  let binario = '';
  for (let i = 0; i < bytes.length; i += 8192) binario += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binario);
}
