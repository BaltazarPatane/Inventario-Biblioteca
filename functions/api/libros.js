import { edicion, porTexto } from '../../reconocimiento/ediciones.mjs';
import { codigosISBN } from '../../lector/fichas.mjs';
import { normalizar } from '../../lector/genero.mjs';

export async function onRequestGet(contexto) {
  const {request, waitUntil} = contexto;
  const url = new URL(request.url);
  const isbn = url.searchParams.get('isbn') || '';
  const pistas = (nombre, cantidad) => [...new Set(url.searchParams.getAll(nombre).slice(0, cantidad)
    .map(texto => normalizar(texto.slice(0, 140))).filter(Boolean))];
  const titulos = pistas('titulo', 3);
  const autores = pistas('autor', 2);
  if (isbn ? !codigosISBN(isbn).length : !titulos.length) {
    return Response.json({error: 'consulta-invalida'}, {status: 400});
  }

  url.search = '?v=5';
  if (isbn) url.searchParams.set('isbn', isbn);
  else {
    for (const titulo of titulos) url.searchParams.append('titulo', titulo);
    for (const autor of autores) url.searchParams.append('autor', autor);
  }
  const cache = globalThis.caches?.default;
  const clave = new Request(url);
  const anterior = await cache?.match(clave).catch(() => null);
  if (anterior) return anterior;

  try {
    const fichas = isbn ? await edicion(contexto, isbn) : await porTexto(contexto, {titulos, autores});
    const completa = fichas.some(ficha => ficha.nombre && ficha.autor && ficha.genero);
    const respuesta = Response.json({fichas}, {
      headers: {
        'Cache-Control': completa ? 'public, max-age=43200' : 'no-store',
        'X-Content-Type-Options': 'nosniff'
      }
    });
    if (cache && completa) waitUntil(cache.put(clave, respuesta.clone()).catch(() => {}));
    return respuesta;
  } catch {
    return Response.json({error: 'catalogo-no-disponible'}, {
      status: 503,
      headers: {'Cache-Control': 'no-store'}
    });
  }
}
