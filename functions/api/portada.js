import {jpegValido, codificar} from '../../reconocimiento/jpeg.mjs';
export {jpegValido};
import {verificarLectura} from '../../reconocimiento/portadas.mjs';
import {analizarPortada} from '../../reconocimiento/ia.mjs';

const MAX = 480 * 1024;
function respuesta(datos, status = 200) {
  return Response.json(datos, {status, headers: {
    'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'
  }});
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
