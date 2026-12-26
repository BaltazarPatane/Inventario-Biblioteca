import {normalizar, elegirGenero} from '../lector/genero.mjs';

const lista = valor => Array.isArray(valor) ? valor : [];
const limpio = texto => typeof texto === 'string' ? texto.replace(/\s+/g, ' ').trim() : '';
const mismo = (a, b) => normalizar(a) === normalizar(b);
const invertir = texto => texto.split(/,\s+/).reverse().join(' ');
const inicial = s => s.charAt(0).toLocaleUpperCase('es') + s.slice(1);
function nombres(s) {
  if (s !== s.toUpperCase()) return s;
  return s.toLowerCase().split(' ').map((p, i) =>
    i && /^(de|del|la|las|los|y|von|van)$/.test(p) ? p : inicial(p) + (/^[a-z]$/.test(p) ? '.' : '')).join(' ');
}
const formatoTitulo = s => s === s.toUpperCase() ? inicial(s.toLowerCase()) : s;
const acentos = {amp:'&',quot:'"',apos:"'",nbsp:' ',aacute:'á',eacute:'é',iacute:'í',oacute:'ó',uacute:'ú',ntilde:'ñ',uuml:'ü',laquo:'«',raquo:'»',iexcl:'¡',iquest:'¿',ndash:'–',mdash:'—',hellip:'…',rsquo:'’',ordm:'º',ordf:'ª'};
function textoHTML(texto) {
  return limpio(texto?.replace(/<[^>]*>/g, ' ').replace(/&(#(?:x[\da-f]+|\d+)|\w+);/gi, (todo, codigo) => {
    if (codigo.startsWith('#')) {
      const n = Number(codigo.slice(1).replace(/^x/i, '0x'));
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
    }
    const signo = acentos[codigo.toLowerCase()];
    return !signo ? todo : codigo[0] === codigo[0].toUpperCase() ? signo.toUpperCase() : signo;
  }));
}
function validar(valor, codigos) {
  return typeof valor === 'string' && codigos.includes(valor.toUpperCase().replace(/[\s-]/g, ''));
}
async function consultar(url, signal, html = false) {
  const response = await fetch(url, {
    credentials: 'omit', referrerPolicy: 'no-referrer',
    signal: AbortSignal.any([signal, AbortSignal.timeout(5100)]),
    headers: {Accept: html ? 'text/html' : 'application/json'}
  });
  if (response.status === 404 || response.status === 204) return html ? '' : [];
  if (!response.ok) throw Object.assign(new Error('fuente'), {status: response.status});
  if (!html) return response.json();
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength > 1800000) throw new Error('tamano');
  try { return new TextDecoder('utf-8', {fatal: true}).decode(bytes); }
  catch { return new TextDecoder('windows-1252').decode(bytes); }
}

function materiaSBS(ruta) {
  const categoria = normalizar(ruta);
  for (const [patron, resultado] of [
    [/autoayuda|desarrollo personal y consejos/, 'Autoayuda'],
    [/juegos de ingenio|acertijos|rompecabezas/, 'Juegos'],
    [/distopica/, 'Distopía'], [/fantasia/, 'Fantasía'], [/ciencia ficcion/, 'Ciencia ficción'],
    [/^artes/, 'Arte'], [/romantica historica/, 'Novela histórica'], [/romantica/, 'Romance'],
    [/ficcion infantil|cuentos ilustrados|libros ilustrados para ninos/, 'Literatura infantil'],
    [/poesia/, 'Poesía'], [/crimenes y misterio|policiaca/, 'Policial'], [/ficcion biografica/, 'Novela'],
    [/ficcion moderna|ficcion clasica|ficcion literaria|sagas familiares/, 'Novela'],
    [/psicologia/, 'Psicología'], [/filosofia/, 'Filosofía'], [/^historia/, 'Historia']
  ]) if (patron.test(categoria)) return resultado;
  return elegirGenero([ruta]);
}

export function deSBS(registro, codigos) {
  const ids = [...lista(registro.ISBN), ...lista(registro.items).map(item => item.ean)];
  if (codigos && !ids.some(id => validar(id, codigos))) return null;
  const etiqueta = limpio(registro.productName);
  if (!etiqueta) return null;
  const firma = limpio(registro.Autor?.[0] || registro.brand);
  const partes = etiqueta.split(/\s+[-–]\s*|[-–]\s+/);
  const referencia = normalizar(firma).split(' ').filter(Boolean);
  const coincide = parte => {
    const tokens = normalizar(parte).split(' ');
    return tokens.length === referencia.length && tokens.every(x => referencia.includes(x));
  };
  const impreso = partes.slice(1).find(coincide);
  let autor = impreso || firma;
  if (!impreso && firma.includes(',')) autor = invertir(firma);
  else if (!impreso && referencia.length >= 2) {
    const apellidos = /^(DE LA |DE LOS |DE LAS |VAN DER )/i.test(firma) ? 3 : /^(DEL? |VAN |VON )/i.test(firma) ? 2 : 1;
    const palabras = firma.split(' ');
    autor = [...palabras.slice(apellidos), ...palabras.slice(0, apellidos)].join(' ');
  }
  if (/^(?:aa vv|varios|varios autores|autores varios|vv aa|s a|sin autor|no informado)$/.test(normalizar(autor))) autor = '';
  const sinopsis = registro.Sinopsis?.[0] || registro.description || '';
  const renglon = textoHTML(String(sinopsis).split(/\r?\n|<br\b|<\/p>/i)[0]);
  const [principal, subtitulo] = renglon.split(/\s+[-–]\s+/);
  // Los encabezados del distribuidor se pueden cortar a mitad de palabra.
  // Recuperar tildes y quitar prefijos solo con respaldo de la propia ficha.
  let nombre = partes[0];
  if (mismo(principal, nombre) || mismo('Libro ' + principal, nombre)
      || (principal.length >= 8 && normalizar(nombre).startsWith(normalizar(principal) + ' '))) nombre = principal;
  if (subtitulo && mismo(subtitulo, partes[1]) && (/\d$/.test(nombre) || /^\d+ acertijos/i.test(subtitulo))) {
    nombre += ': ' + subtitulo;
  }
  const temas = limpio(registro.categories?.[0]);
  return {nombre: formatoTitulo(nombre), autor: nombres(autor), genero: materiaSBS(temas),
    etiqueta, firma, temas, fuente: 'SBS'};
}

export async function sbs(busqueda, signal, codigos) {
  const url = new URL('https://www.sbs.com.ar/api/catalog_system/pub/products/search');
  // Este buscador interpreta un + literal como sintaxis de consulta.
  url.search = '?ft=' + encodeURIComponent(busqueda) + (codigos ? '' : '&_from=0&_to=5');
  const datos = await consultar(url, signal);
  return lista(datos).slice(0, 6).map(registro => deSBS(registro, codigos)).filter(Boolean);
}

// La página enlazada por el ISBN puede redirigir a otra edición. Exigir que
// la tabla bibliográfica de la edición final contenga uno de los dos números.
export function deGoogle(html, codigos) {
  const campos = {};
  for (const [fila] of html.matchAll(/<tr\b[^>]*class=["']metadata_row["'][^>]*>[\s\S]*?<\/tr>/gi)) {
    const celdas = [...fila.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(m => m[1]);
    if (celdas.length !== 2) continue;
    campos[normalizar(textoHTML(celdas[0]))] = textoHTML(celdas[1].split(/<br\b/i)[0]);
  }
  if (!campos.isbn?.split(/[,;]\s*/).some(codigo => validar(codigo, codigos))) return null;
  const nombre = campos.titulo || campos.title;
  if (!nombre) return null;
  const autor = campos.autor || campos.autores || campos.author || campos.authors || '';
  const temas = campos.temas || campos.materias || campos.subjects || '';
  return {nombre: nombre.split(/\s+\/\s+/)[0], autor, genero: elegirGenero([temas]), temas, fuente: 'Google Libros'};
}

export async function googleLibros(codigos, signal, corto = false) {
  const url = corto ? 'https://books.google.com.ar/books?vid=ISBN' + codigos[1] + '&hl=es'
    : 'https://books.google.com/books?vid=ISBN' + codigos[0] + '&hl=es';
  return deGoogle(await consultar(url, signal, true), codigos);
}

export function deAgapea(html, codigos) {
  for (const [, texto] of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let data;
    try {data = JSON.parse(texto);} catch {continue;}
    const nodos = data['@graph'] || (Array.isArray(data) ? data : [data]);
    const libro = nodos.find(nodo => nodo['@type'] === 'Book' && validar(nodo.isbn, codigos));
    if (!libro?.name) continue;
    const autores = [libro.author].flat().map(a => textoHTML(a?.name)).filter(Boolean);
    const temas = lista(nodos.find(nodo => nodo['@type'] === 'BreadcrumbList')?.itemListElement)
      .map(dato => textoHTML(dato.name || dato.item?.name)).join(' / ');
    return {nombre: textoHTML(libro.name), autor: autores.join(', '), genero: elegirGenero([temas]), temas, fuente: 'Agapea'};
  }
  return null;
}

export async function agapea(codigos, signal) {
  const url = 'https://www.agapea.com/buscar/buscador.php?texto=' + codigos[0];
  return deAgapea(await consultar(url, signal, true), codigos);
}
