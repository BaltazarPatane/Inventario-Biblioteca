import {normalizar, generoEspecifico} from '../lector/genero.mjs';
import {sbs} from './catalogos.mjs';

const palabras = texto => normalizar(texto).split(' ').filter(p => p.length >= 3);
const canon = s => s.trim().replace(/^[\s:·–,-]+|[\s:·–,-]+$/g, '');
const natural = s => s === s.toUpperCase() ? s[0] + s.slice(1).toLowerCase() : s;

function mismaFirma(a, b) {
  const aa = palabras(a), bb = palabras(b);
  return aa.length > 0 && bb.length > 0 && (normalizar(a) === normalizar(b)
    || aa.filter(x => bb.includes(x)).length >= 2);
}

export function limpiarLectura(ficha) {
  let {nombre, autor} = ficha;
  if (autor && normalizar(nombre) === normalizar(autor)) return null;
  if (autor && autor.split(' ').length >= 2) {
    const largo = autor.length;
    if (normalizar(nombre.slice(0, largo)) === normalizar(autor) && /^[\s:·–,-]/.test(nombre.slice(largo))) nombre = canon(nombre.slice(largo));
    else if (normalizar(nombre.slice(-largo)) === normalizar(autor) && /[\s:·–,-]$/.test(nombre.slice(0, -largo))) nombre = canon(nombre.slice(0, -largo));
  }
  if (!nombre) return null;
  nombre = natural(nombre);
  if (autor && autor === autor.toUpperCase()) autor = autor.split(' ').map(natural).join(' ');
  return {...ficha, nombre, autor};
}

export function contrastar(lectura, filas) {
  const titulo = normalizar(lectura.nombre);
  const candidatas = filas.filter(f => mismaFirma(lectura.autor, f.autor));
  const exacta = candidatas.find(f => normalizar(f.nombre) === titulo);
  const raiz = normalizar(lectura.nombre.split(':')[0]);
  const familia = candidatas.filter(f => {
    const nombre = normalizar(f.nombre);
    if (nombre === titulo || /[+]|\b(?:caja|pack|edici[oó]n|aniversario|estuche)\b|\(\d+ a[nñ]os\)/i.test(f.nombre)) return false;
    return nombre.startsWith(titulo + ' ') || (raiz !== titulo && raiz.length >= 6
      && normalizar(f.nombre.split(':')[0]) === raiz && nombre.includes(titulo.slice(raiz.length)));
  });
  const variantes = [...new Map([exacta, ...familia].filter(Boolean)
    .map(f => [normalizar(f.nombre), f])).values()];
  if (variantes.length > 1) {
    const opciones = variantes.slice(0, 4).map(({nombre, autor, genero}) => ({nombre, autor, genero: genero || lectura.genero}));
    return {...lectura, seguro: false, opciones};
  }
  if (!exacta) return lectura;
  const catalogado = exacta.genero;
  const especifico = lectura.genero === 'Realismo mágico' && catalogado === 'Fantasía'
    || lectura.genero === 'Distopía' && catalogado === 'Ciencia ficción'
    || lectura.genero === 'Novela psicológica' && catalogado === 'Ficción';
  const genero = (!especifico && generoEspecifico(catalogado) || !lectura.genero) ? catalogado : lectura.genero;
  return {...lectura, genero, verificada: true, seguro: true};
}

export async function verificarLectura(vision, signal) {
  const lectura = vision && limpiarLectura(vision);
  if (!lectura?.autor) return lectura;
  const apellido = palabras(lectura.autor).at(-1);
  if (!apellido) return lectura;
  // En colecciones con nombre propio, los resultados por serie permiten
  // detectar tomos aunque la foto solo muestre la parte común del título.
  const raiz = normalizar(lectura.nombre.split(':')[0]);
  const consulta = /^[a-z]{7,}$/.test(raiz) ? raiz :
    normalizar(lectura.nombre).split(' ').slice(0, 10).join(' ') + ' ' + apellido;
  try {
    const filas = await sbs(consulta, AbortSignal.any([signal, AbortSignal.timeout(2800)]));
    return contrastar(lectura, filas);
  } catch { return lectura; }
}
