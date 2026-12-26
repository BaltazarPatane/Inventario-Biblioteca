import { elegirGenero, generoEspecifico, normalizar } from './genero.mjs';

const OL = 'https://openlibrary.org/';
const INVENTAIRE = 'https://inventaire.io/api/';
const lista = value => Array.isArray(value) ? value : [];
const limpio = value => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
const unicos = values => [...new Set(values.filter(Boolean))];
const generosWikidata = new Map([
  ['wd:Q24925', 'Ciencia ficción'], ['wd:Q12132683', 'Ciencia ficción'],
  ['wd:Q132311', 'Fantasía'], ['wd:Q49084', 'Cuentos'], ['wd:Q8261', 'Novela']
]);

export function codigosISBN(isbn) {
  if (!/^(?:978\d{10}|979[1-9]\d{9})$/.test(isbn)) return [];
  const digitos = [...isbn].map(Number);
  const total = digitos.reduce((suma, digito, indice) => suma + digito * (indice % 2 ? 3 : 1), 0);
  if (total % 10 !== 0) return [];
  if (!isbn.startsWith('978')) return [isbn];
  const cuerpo = digitos.slice(3, 12);
  const suma = cuerpo.reduce((valor, digito, indice) => valor + digito * (10 - indice), 0);
  return [isbn, cuerpo.join('') + '0123456789X'[(11 - suma % 11) % 11]];
}

function ficha(nombre, autores, temas, tituloAlternativo = []) {
  const autor = unicos(autores.map(limpio)).join(', ');
  return {
    nombre: limpio(nombre), autor, genero: elegirGenero(temas.slice(0, 120)),
    titulos: unicos(tituloAlternativo.map(limpio)).slice(0, 12)
  };
}

function autoresOL(registro) {
  return lista(registro.authors).map(autor => autor?.name);
}

function tieneISBN(registro, codigos) {
  return codigos.some(codigo => registro.includes(codigo));
}

async function json(uri, signal, {missing = false, limite = 5000} = {}) {
  const timeout = AbortSignal.timeout(limite);
  const response = await fetch(uri, {
    credentials: 'omit', referrerPolicy: 'no-referrer',
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout
  });
  if (missing && response.status === 404) return {};
  if (!response.ok) {
    const error = new Error('catalogo-no-disponible');
    error.status = response.status;
    throw error;
  }
  return response.json();
}

async function isbnOpenLibrary(codigos, signal) {
  const bibkeys = codigos.map(codigo => 'ISBN:' + codigo);
  const url = new URL('api/books', OL);
  url.search = new URLSearchParams({bibkeys: bibkeys.join(','), jscmd: 'data', format: 'json'});
  const datos = await json(url, signal);
  for (const bibkey of bibkeys) {
    const registro = datos[bibkey];
    if (!registro) continue;
    const ids = [...lista(registro.identifiers?.isbn_13), ...lista(registro.identifiers?.isbn_10)];
    if (ids.length && !tieneISBN(ids, codigos)) continue;
    if (limpio(registro.title)) {
      const libro = ficha(registro.title, autoresOL(registro), lista(registro.subjects));
      // Conservar únicamente el ID numérico de una tapa vinculada al ISBN.
      const id = limpio(registro.cover?.medium).match(/^https?:\/\/covers\.openlibrary\.org\/b\/id\/(\d{1,12})-M\.jpg$/i)?.[1];
      if (id && ids.length && !libro.autor) libro.idCubierta = id;
      return libro;
    }
  }
  return null;
}

async function isbnOpenLibraryIndice(codigos, signal) {
  const consulta = new URL('search.json', OL);
  consulta.search = new URLSearchParams({
    q: codigos.map(id => 'isbn:' + id).join(' OR '),
    fields: 'author_name,subject,editions,editions.title,editions.isbn',
    limit: '3'
  });
  const datos = await json(consulta, signal);
  for (const obra of lista(datos.docs)) {
    const edicion = lista(obra.editions?.docs).find(item => tieneISBN(lista(item.isbn), codigos));
    if (limpio(edicion?.title)) return ficha(edicion.title, lista(obra.author_name), lista(obra.subject));
  }
  return null;
}

const propiedad = (entidad, id) => lista(entidad?.claims?.['wdt:P' + id]);
const entidadURI = value => typeof value === 'string' && /^(?:wd:Q\d+|inv:[a-f\d]{32}|isbn:\d{13})$/i.test(value);
const rotulo = entity => limpio(entity?.labels?.es || entity?.labels?.en
  || Object.values(entity?.labels || {})[0]);

async function entidades(uris, signal, relatives) {
  if (!uris.length) return {};
  const url = new URL('entities/by-uris', INVENTAIRE);
  url.search = new URLSearchParams({uris: uris.join('|'), attributes: 'info|labels|claims', lang: 'es'});
  if (relatives) url.searchParams.set('relatives', relatives);
  const resultado = await json(url, signal, {missing: true, limite: 6500});
  const datos = resultado.entities || {};
  for (const uri of uris) {
    const destino = resultado.redirects?.[uri];
    if (!datos[uri] && datos[destino]) datos[uri] = datos[destino];
  }
  return datos;
}

async function isbnInventaire(codigo, signal) {
  const uri = 'isbn:' + codigo;
  const ediciones = await entidades([uri], signal, 'wdt:P629');
  const edicion = ediciones[uri] || Object.values(ediciones).find(item => item?.uri === uri || item?.isbn === codigo);
  if (!edicion) return null;
  const nombre = limpio(propiedad(edicion, 1476)[0]) || rotulo(edicion);
  if (!nombre) return null;
  const obras = propiedad(edicion, 629).map(id => ediciones[id]).filter(Boolean);
  const autores = unicos(obras.flatMap(obra => propiedad(obra, 50))).filter(entidadURI).slice(0, 6);
  const generos = unicos(obras.flatMap(obra => propiedad(obra, 136))).filter(entidadURI).slice(0, 6);
  const datos = await entidades(unicos([...autores, ...generos]), signal);
  const resultado = ficha(nombre, autores.map(id => rotulo(datos[id])), generos.map(id => rotulo(datos[id])));
  if (!resultado.genero && generos.length) resultado.genero = generos.map(id => limpio(datos[id]?.labels?.es)).find(Boolean) || '';
  return resultado;
}

// La edición se valida por ISBN. Las otras fichas completas solo aportan datos
// si el título es compatible con la primera coincidencia.
function combinarEdiciones(fichas) {
  const [primera, ...resto] = fichas.filter(Boolean);
  if (!primera) return [];
  const compatibles = resto.filter(item => parecido(primera.nombre, item.nombre) >= .72);
  const generos = [primera, ...compatibles].map(item => item.genero);
  return [{
    nombre: primera.nombre,
    ...(primera.idCubierta ? {idCubierta: primera.idCubierta} : {}),
    autor: primera.autor || compatibles.find(item => item.autor)?.autor || '',
    genero: generos.find(generoEspecifico) || generos.find(Boolean) || ''
  }];
}

async function porISBN(codigos, signal) {
  const inicio = Date.now();
  let encontrada;
  let falla;
  try {
    encontrada = await isbnOpenLibrary(codigos, signal);
    if (encontrada?.autor && generoEspecifico(encontrada.genero)) return combinarEdiciones([encontrada]);
  } catch (error) {
    falla = error;
  }
  if (signal?.aborted) throw signal.reason;
  const indice = async () => {
    if (falla?.status === 429) return null;
    const espera = inicio + 1050 - Date.now();
    if (espera > 0) await new Promise(resolve => setTimeout(resolve, espera));
    if (signal?.aborted) throw signal.reason;
    return isbnOpenLibraryIndice(codigos, signal);
  };
  const compatibles = await Promise.allSettled([
    indice(),
    isbnInventaire(codigos[0], signal)
  ]);
  const alternativas = compatibles.map(resultado => resultado.status === 'fulfilled' ? resultado.value : null);
  const fichas = combinarEdiciones([encontrada, ...alternativas]);
  if (!fichas.length && (falla || compatibles.some(resultado => resultado.status === 'rejected'))) {
    throw falla || new Error('catalogo-no-disponible');
  }
  return fichas;
}

const articulos = new Set('a al and de del el en et for la las le les los of or the un una y'.split(' '));
function palabras(titulo) {
  const todas = normalizar(titulo).split(' ').filter(Boolean);
  const distintivas = todas.filter(termino => !articulos.has(termino));
  return unicos(distintivas.length ? distintivas : todas);
}

const termino = palabra => palabra + (palabra.length >= 5 ? '~1' : '');

async function portadaOpenLibrary(parametros, signal) {
  const url = new URL('search.json', OL);
  url.search = new URLSearchParams({
    ...parametros, lang: 'es', limit: '10',
    fields: 'key,title,alternative_title,author_name,subject,editions,editions.key,editions.title'
  });
  const datos = await json(url, signal);
  return lista(datos.docs).filter(obra => limpio(obra.title)).map(obra => ficha(
    obra.title, lista(obra.author_name), lista(obra.subject),
    [...lista(obra.editions?.docs).map(edicion => edicion.title), ...lista(obra.alternative_title)]
  ));
}

async function portadaInventaire(titulo, signal) {
  const url = new URL('search', INVENTAIRE);
  url.search = new URLSearchParams({search: titulo, types: 'work', lang: 'es', limit: '5'});
  const respuesta = await json(url, signal, {limite: 6500});
  const resultados = lista(respuesta.results).filter(obra => entidadURI(obra.uri) && parecido(obra.label, titulo) >= .72);
  const obras = await entidades(resultados.map(obra => obra.uri), signal, 'wdt:P50');
  const idsGenero = resultados.map(obra => propiedad(obras[obra.uri], 136));
  const pendientes = unicos(idsGenero.flatMap(ids => ids.some(id => generoEspecifico(generosWikidata.get(id))) ? []
    : ids.filter(id => entidadURI(id) && !generosWikidata.has(id)))).slice(0, 10);
  const etiquetas = await entidades(pendientes, signal).catch(() => ({}));
  return resultados.map(resultado => {
    const obra = obras[resultado.uri];
    const autores = propiedad(obra, 50).map(id => rotulo(obras[id]));
    const temas = propiedad(obra, 136).map(id => generosWikidata.get(id) || rotulo(etiquetas[id])).filter(Boolean);
    const resultadoFicha = ficha(resultado.label, autores, temas);
    resultadoFicha.genero ||= elegirGenero([], limpio(resultado.description));
    return resultadoFicha;
  }).filter(obra => obra.autor);
}

async function porPortada(titulos, autores, signal) {
  const inicio = Date.now();
  const titulo = titulos.find(value => palabras(value).length);
  if (!titulo) return [];
  const consultaInventaire = new AbortController();
  const signalInventaire = signal ? AbortSignal.any([signal, consultaInventaire.signal]) : consultaInventaire.signal;
  const inventaire = portadaInventaire(titulo, signalInventaire).then(datos => ({datos}), () => ({datos: [], falla: true}));
  const apellido = palabras(autores[0]).at(-1);
  let encontrados = [];
  let falla;
  try {
    // La búsqueda por campo conserva las traducciones que pueden quedar afuera
    // en una búsqueda difusa de todas las palabras.
    const parametros = {title: titulo};
    if (apellido?.length >= 4 && !palabras(titulo).includes(apellido)) parametros.author = apellido;
    encontrados = await portadaOpenLibrary(parametros, signal);
    const coincidencia = compararPortada({titulos, autores}, encontrados).ficha;
    if (coincidencia?.autor && generoEspecifico(coincidencia.genero)) {
      consultaInventaire.abort();
      return encontrados;
    }
  } catch (error) {
    falla = error;
  }
  if (signal?.aborted) throw signal.reason;

  const consultas = unicos(titulos.map(titulo => {
    const terminos = palabras(titulo).slice(0, 7);
    if (!terminos.length) return '';
    return 'title:(' + terminos.map(termino).join(' AND ') + ')';
  }));
  const fragmentos = palabras(titulo).filter(palabra => palabra.length >= 4).slice(0, 4);
  const firmas = unicos(autores.map(autor => {
    const partes = palabras(autor).slice(0, 5);
    return partes.length >= 2 ? 'author:(' + partes.map(termino).join(' AND ') + ')' : '';
  }));
  if (fragmentos.length && firmas.length) {
    consultas.push('((' + firmas.join(' OR ') + ') AND title:(' + fragmentos.map(termino).join(' OR ') + '))');
  }
  const difusa = async () => {
    if (falla?.status === 429) return [];
    const espera = inicio + 1050 - Date.now();
    if (espera > 0) await new Promise(resolve => setTimeout(resolve, espera));
    if (signal?.aborted) throw signal.reason;
    return portadaOpenLibrary({q: consultas.join(' OR ')}, signal);
  };
  const [alternativa, obras] = await Promise.all([difusa().catch(() => null), inventaire]);
  const fichas = encontrados.concat(alternativa || [], obras.datos);
  if (!fichas.length && (falla || !alternativa || obras.falla)) throw falla || new Error('catalogo-no-disponible');
  return fichas;
}

export async function buscarFichas({isbn = '', titulos = [], autores = []}, signal) {
  const codigos = codigosISBN(isbn);
  if (codigos.length) return porISBN(codigos, signal);
  return porPortada(titulos.slice(0, 3), autores.slice(0, 2), signal);
}

function parecido(primero, segundo) {
  const a = normalizar(primero);
  const b = normalizar(segundo);
  if (!a || !b) return 0;
  if (a === b) return 1;
  const distancias = Array.from({length: b.length + 1}, (_, i) => i);
  for (let i = 0; i < a.length; i++) {
    let previa = distancias[0];
    distancias[0] = i + 1;
    for (let j = 0; j < b.length; j++) {
      const actual = distancias[j + 1];
      distancias[j + 1] = Math.min(actual + 1, distancias[j] + 1, previa + Number(a[i] !== b[j]));
      previa = actual;
    }
  }
  return 1 - distancias[b.length] / Math.max(a.length, b.length);
}

function autorEnPortada(autor, impreso) {
  const partes = palabras(autor).filter(palabra => palabra.length >= 3);
  const leido = new Set(palabras(impreso));
  const encontrados = partes.filter(palabra => leido.has(palabra));
  const similitud = parecido(autor, impreso);
  if (similitud >= .78 || encontrados.length >= 2) return Math.max(.88, similitud);
  return encontrados.some(palabra => palabra.length >= 5) ? .5 : 0;
}

export function compararPortada(foto, fichas) {
  const sugerencias = new Map();
  for (const ficha of fichas) {
    const nombres = unicos([ficha.nombre, ...lista(ficha.titulos)]).map(titulo => titulo.slice(0, 200));
    for (const nombre of nombres) {
      const pistas = foto.titulos.map((impreso, orden) => ({
        impreso, orden, similitud: parecido(nombre, impreso)
      }));
      const pista = pistas.sort((a, b) => b.similitud - a.similitud || a.orden - b.orden)[0];
      if (!pista || pista.similitud < .72) continue;
      const autores = foto.autores.filter(valor => parecido(valor, pista.impreso) < .86);
      const autor = Math.max(0, ...autores.map(valor => autorEnPortada(ficha.autor, valor)));
      if (pista.similitud < .86 && autor < .85) continue;
      if ((foto.vision || foto.manual) && autores.length && !autor) continue;
      const clave = normalizar(nombre) + '/' + normalizar(ficha.autor?.split(',')[0]);
      const confianza = pista.similitud + autor * .32 - .035 * pista.orden;
      const suficiente = (pista.similitud >= .83 && autor >= .85)
        || (!autores.length && foto.manual && pista.similitud === 1 && pista.orden === 0 && palabras(nombre).join('').length >= 9);
      const previa = sugerencias.get(clave);
      const genero = generoEspecifico(ficha.genero) ? ficha.genero : previa?.genero || ficha.genero;
      if (!previa || confianza > previa.confianza || confianza === previa.confianza && ficha.genero && !previa.genero) {
        sugerencias.set(clave, {nombre, autor: ficha.autor, genero, confianza, suficiente});
      } else if (!generoEspecifico(previa.genero)) {
        previa.genero = genero;
      }
    }
  }
  const ordenadas = [...sugerencias.values()].sort((a, b) => b.confianza - a.confianza);
  const [mejor, segunda] = ordenadas;
  if (mejor?.suficiente && (!segunda || mejor.confianza - segunda.confianza >= .12)) {
    return {ficha: mejor, opciones: []};
  }
  return {ficha: null, opciones: ordenadas.slice(0, 3)};
}
