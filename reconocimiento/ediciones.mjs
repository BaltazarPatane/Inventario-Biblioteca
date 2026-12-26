import {buscarFichas, codigosISBN, compararPortada} from '../lector/fichas.mjs';
import {normalizar, generoEspecifico} from '../lector/genero.mjs';
import {sbs, googleLibros, agapea} from './catalogos.mjs';
import {campo, consultarIA, generos, analizarPortada} from './ia.mjs';
import {codificar, jpegValido} from './jpeg.mjs';
import {limpiarLectura} from './portadas.mjs';

const tokens = valor => normalizar(valor).split(' ').filter(Boolean);
const limpiar = texto => texto?.replace(/\s*\.?\s*-\s*\d+\.?\s*(?:edici[oó]n|ed\.?)$/i, '').trim() || '';
const ficha = ({nombre, autor, genero}) => ({
  nombre: limpiar(nombre).slice(0, 200), autor: (autor || '').slice(0, 160), genero: (genero || '').slice(0, 100)
});

function mismaObra(a, b) {
  const x = normalizar(a.nombre), y = normalizar(b.nombre);
  if (!x || !y || !(x === y || x.startsWith(y + ' ') || y.startsWith(x + ' '))) return false;
  if (!a.autor || !b.autor) return true;
  const firma = tokens(a.autor).filter(t => t.length > 2);
  return firma.some(t => tokens(b.autor).includes(t)) || normalizar(a.autor) === normalizar(b.autor);
}

export function datosAnclados(base, propuesta) {
  // El modelo puede arreglar mayúsculas, tildes y el orden del nombre.
  // Ni el título ni los nombres pueden provenir de la memoria del modelo.
  const out = ficha(base);
  const titulo = campo(propuesta?.nombre, 200), autor = campo(propuesta?.autor, 160);
  if (titulo && normalizar(titulo) === normalizar(out.nombre)) out.nombre = titulo;
  if (autor && tokens(autor).sort().join(' ') === tokens(out.autor).sort().join(' ')) out.autor = autor;
  if (generos.includes(propuesta?.genero) && ((!generoEspecifico(out.genero) && (out.genero !== 'Novela' || generoEspecifico(propuesta.genero)))
      || (generoEspecifico(propuesta.genero) && !['Cuentos', 'Poesía', 'Teatro', 'Cómic', 'Juegos', 'Autoayuda'].includes(out.genero)))) {
    out.genero = propuesta.genero;
  }
  return out;
}

async function catalogar(contexto, registro) {
  const original = ficha(registro);
  if (!original.autor || !contexto.env?.AI) return original;
  try {
    const pistas = { ...original, materia: registro.temas?.slice(-230), rotulo: registro.etiqueta?.slice(0, 180) };
    const datos = await consultarIA(contexto, 'Normalizá la ficha de esta edición. Devolvé {"nombre":"","autor":"","genero":""}. Corregí mayúsculas, acentos y el orden de nombres y apellidos sin agregar ni quitar palabras. El título debe estar en el idioma impreso. Para género priorizá materia y obra, no el nombre del autor o palabras sueltas del título. Datos: ' + JSON.stringify(pistas));
    const resultado = datosAnclados(original, datos);
    if (registro.generoCorroborado) resultado.genero = original.genero;
    return resultado;
  } catch { return original; }
}

// Consultar la obra solo después de confirmar la edición por su código.
// Otra edición puede aportar la materia, nunca el ISBN, el nombre ni el autor.
async function corroborarGenero(base, signal) {
  const titulo = normalizar(base.nombre);
  const apellido = tokens(base.autor.split(',')[0]).at(-1);
  if (!apellido || titulo.length < 2 || titulo.length > 90) return;
  const firma = texto => tokens(texto).sort().join(' ');
  const autor = firma(base.autor);
  const otras = await sbs(titulo + ' ' + apellido,
    AbortSignal.any([signal, AbortSignal.timeout(3000)]));
  const exactas = otras.filter(f => normalizar(f.nombre) === titulo &&
    firma(f.autor) === autor && generoEspecifico(f.genero));
  if (new Set(exactas.map(f => f.genero)).size !== 1) return;
  base.genero = exactas[0].genero;
  base.temas = exactas[0].temas;
  base.generoCorroborado = true;
}

// Open Library entrega algunas tapas a través de Internet Archive. Permitir
// solo esos saltos HTTPS, para la misma imagen y dentro del mismo plazo.
async function descargarCubierta(id, signal) {
  let url = new URL('https://covers.openlibrary.org/b/id/' + id + '-M.jpg?default=false');
  for (let i = 0; i < 4; ++i) {
    const res = await fetch(url, {signal, redirect: 'manual', credentials: 'omit'});
    if (![301, 302, 303, 307, 308].includes(res.status)) return res;
    const destino = res.headers.get('location');
    await res.body?.cancel();
    if (!destino) break;
    const otro = new URL(destino, url);
    const archivo = otro.searchParams.get('file') || otro.pathname.split('/').at(-1);
    if (otro.protocol !== 'https:' || otro.port || otro.username || otro.password ||
        !/^(?:[a-z0-9-]+\.)*archive\.org$/.test(otro.hostname) ||
        archivo.replace(/^0+/, '') !== id + '-M.jpg') break;
    url = otro;
  }
  throw new Error('cubierta-no-disponible');
}

// Solo una cubierta de la edición exacta puede suplir un autor ausente.
async function porCubierta(contexto, base, id, hasta) {
  if (!contexto.env?.AI || !/^\d{1,12}$/.test(id) || hasta - Date.now() < 2800) return;
  const res = await descargarCubierta(id,
    AbortSignal.any([contexto.request.signal, AbortSignal.timeout(Math.min(6300, hasta - Date.now()))]));
  if (!res.ok || !res.headers.get('content-type')?.startsWith('image/jpeg')
      || Number(res.headers.get('content-length')) > 480 * 1024) return;
  const bytes = new Uint8Array(await res.arrayBuffer());
  const demora = hasta - Date.now();
  if (demora < 1800 || !jpegValido(bytes)) return;
  const datos = await analizarPortada(contexto, codificar(bytes), demora);
  if (!datos?.seguro || !datos.autor) return;
  const lectura = limpiarLectura(datos);
  if (!lectura) return;
  const titulo = normalizar(base.nombre), impreso = normalizar(lectura.nombre);
  if (!titulo || !(impreso === titulo || (titulo.length >= 6 && impreso.startsWith(titulo + ' ')))) return;
  return {...ficha(lectura), genero: base.genero || lectura.genero, autorDeCubierta: true};
}

export async function edicion(contexto, isbn) {
  const codigos = codigosISBN(isbn);
  if (!codigos.length) return [];
  const signal = contexto.request.signal;
  const hasta = Date.now() + 21900;
  const argentina = /^978(?:950|987|631)/.test(isbn);
  const espana = /^97884/.test(isbn);
  const tareas = [
    ...(argentina || espana ? [sbs(isbn, signal, codigos).then(filas => filas[0])] : []),
    ...(espana ? [agapea(codigos, signal)] : []),
    googleLibros(codigos, signal)
  ];
  // Mientras se buscan ediciones locales, los catálogos internacionales
  // pueden resolver las que ya no están a la venta.
  const parar = new AbortController();
  const internacional = buscarFichas({isbn}, AbortSignal.any([signal, parar.signal]))
    .then(filas => filas[0]).catch(() => false);
  const respuestas = await Promise.allSettled(tareas);
  const fuentes = respuestas.map(r => r.status === 'fulfilled' && r.value).filter(Boolean);
  let otra;
  if (!fuentes.some(f => f.autor && f.genero)) {
    // Una edición identificada no tiene que esperar a una fuente lenta solo
    // para completar la materia. La IA aún puede proponerla con la ficha.
    if (fuentes.some(f => f.autor)) {
      const reloj = setTimeout(() => parar.abort(), 1200);
      otra = await internacional;
      clearTimeout(reloj);
    } else otra = await internacional;
    if (otra) fuentes.push(otra);
  } else parar.abort();
  if (!fuentes.length) {
    if (otra === false || respuestas.some(r => r.status === 'rejected')) throw new Error('sin-conexion');
    return [];
  }
  const base = {...fuentes[0]};
  for (const otra of fuentes.slice(1)) {
    if (!mismaObra(base, otra)) continue;
    if (normalizar(base.nombre) === normalizar(otra.nombre) && otra.nombre !== otra.nombre.toUpperCase()) base.nombre = otra.nombre;
    if (otra.autor && (!base.autor || tokens(otra.autor).sort().join(' ') === tokens(base.autor).sort().join(' '))) base.autor = otra.autor;
    if (!base.genero && otra.genero) base.genero = otra.genero;
  }
  // Algunas ediciones antiguas tienen una ficha más completa por ISBN-10.
  const estado = respuestas.at(-1).reason?.status;
  if (!base.autor && codigos[1] && !(estado >= 400 && estado < 500) && hasta - Date.now() > 6100) {
    const corta = await googleLibros(codigos, AbortSignal.any([signal, AbortSignal.timeout(3200)]), true).catch(() => null);
    if (corta?.autor && mismaObra(base, corta)) {
      base.autor = corta.autor;
      if (corta.nombre.length > base.nombre.length) base.nombre = corta.nombre;
      base.genero ||= corta.genero;
    }
  }
  if (!base.autor && otra?.idCubierta && mismaObra(base, otra)) {
    const recuperada = await porCubierta(contexto, base, otra.idCubierta, hasta).catch(() => null);
    if (recuperada) return [recuperada];
  }
  if ((argentina || espana) && base.autor && hasta - Date.now() > 6500 && !fuentes.some(f => f.fuente === 'SBS' && f.genero)) {
    // Si el catálogo adicional tarda o está caído, se conserva la edición.
    await corroborarGenero(base, signal).catch(() => {});
  }
  return [await catalogar(contexto, base)];
}

export async function porTexto(contexto, consulta) {
  const {signal} = contexto.request;
  const titulo = consulta.titulos[0];
  const apellido = tokens(consulta.autores[0]).at(-1);
  const busqueda = apellido?.length >= 3 && !tokens(titulo).includes(apellido) ? titulo + ' ' + apellido : titulo;
  const argentina = titulo.length >= 3 && titulo.length <= 100 ?
    sbs(busqueda, signal).then(filas => filas.map(ficha)) : Promise.resolve([]);
  const resultados = await Promise.allSettled([argentina, buscarFichas(consulta, signal)]);
  const fichas = resultados.flatMap(r => r.status === 'fulfilled' ? r.value : []);
  if (!fichas.length && resultados.some(r => r.status === 'rejected')) throw new Error('sin-conexion');
  const mejor = compararPortada(consulta, fichas).ficha;
  if (mejor?.autor && !generoEspecifico(mejor.genero)) {
    const completa = await catalogar(contexto, mejor);
    if (completa.genero) fichas.unshift(completa);
  }
  return fichas;
}
