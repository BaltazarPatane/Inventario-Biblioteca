import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {test} from 'node:test';
import {buscarFichas, codigosISBN, compararPortada} from '../lector/fichas.mjs';
import {elegirGenero, normalizar} from '../lector/genero.mjs';
import {onRequestGet} from '../functions/api/libros.js';

const isbn = '9780307474728';
const name = 'Cien años de soledad';
const author = 'Gabriel García Márquez';
const book = {nombre: name, autor: author, genero: 'Realismo mágico', titulos: []};

function stub(t, fn) {
  t.mock.method(globalThis, 'fetch', async (url, init) => fn(new URL(url), init));
}

test('ISBN-10, ISBN-13 y rechazo de controles inválidos', () => {
  assert.deepEqual(codigosISBN(isbn), [isbn, '0307474720']);
  assert.deepEqual(codigosISBN('9788439540120'), ['9788439540120', '8439540124']);
  assert.deepEqual(codigosISBN('9791234567896'), ['9791234567896']);
  assert.deepEqual(codigosISBN('9780307474729'), []);
  assert.deepEqual(codigosISBN('9790123456785'), []);
  assert.deepEqual(codigosISBN('0307474720'), []);
});

test('ISBN externo obtiene nombre, autor y género de la edición', async t => {
  let calls = 0;
  stub(t, (url) => {
    if (url.hostname === "books.google.com") return new Response("", {status:404});
    calls++;
    assert.equal(url.hostname, 'openlibrary.org');
    assert.equal(url.searchParams.get('bibkeys'), 'ISBN:' + isbn + ',ISBN:0307474720');
    assert.equal(url.searchParams.get('jscmd'), 'data');
    return Response.json({'ISBN:0307474720': {
      title: name, authors: [{name: author}], subjects: [{name: 'Magic realism'}],
      identifiers: {isbn_10: ['0307474720']}
    }});
  });
  const response = await onRequestGet({
    request: new Request('https://test.invalid/api/libros?isbn=' + isbn),
    waitUntil() {}
  });
  assert.equal(response.status, 200);
  assert.equal(calls, 1);
  assert.deepEqual(await response.json(), {fichas: [{nombre: name, autor: author, genero: 'Realismo mágico'}]});
});

test('Inventaire completa un ISBN cuando los endpoints de Open Library no responden', async t => {
  const work = 'wd:Q46511';
  const writer = 'wd:Q5878';
  const genre = 'wd:Q139950';
  stub(t, url => {
    if (url.hostname === 'openlibrary.org') return Response.json({}, {status: 503});
    const uri = url.searchParams.get('uris');
    assert.equal(url.pathname, '/api/entities/by-uris');
    if (uri === 'isbn:' + isbn) {
      assert.equal(url.searchParams.get('relatives'), 'wdt:P629');
      return Response.json({
        redirects: {[uri]: 'inv:0123456789abcdef0123456789abcdef'},
        entities: {
          'inv:0123456789abcdef0123456789abcdef': {claims: {'wdt:P1476': [name], 'wdt:P629': [work]}},
          [work]: {claims: {'wdt:P50': [writer], 'wdt:P136': [genre]}}
        }
      });
    }
    assert.equal(uri, writer + '|' + genre);
    return Response.json({entities: {[writer]: {labels: {es: author}}, [genre]: {labels: {es: 'realismo mágico'}}}});
  });
  const [result] = await buscarFichas({isbn}, new AbortController().signal);
  assert.deepEqual(result, {nombre: name, autor: author, genero: 'Realismo mágico'});
});

test('Una búsqueda fallida se distingue de una edición ausente', async t => {
  stub(t, () => Response.json({}, {status: 503}));
  const response = await onRequestGet({
    request: new Request('https://test.invalid/api/libros?isbn=' + isbn),
    waitUntil() {}
  });
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
});

test('Catálogos sin registro responden con una lista vacía', async t => {
  stub(t, () => Response.json({}));
  assert.deepEqual(await buscarFichas({isbn}), []);
});

test('Un ISBN con control errado ni siquiera consulta los catálogos', async t => {
  stub(t, () => assert.fail('No corresponde consultar'));
  const response = await onRequestGet({
    request: new Request('https://test.invalid/api/libros?isbn=9780307474729'),
    waitUntil() {}
  });
  assert.equal(response.status, 400);
});

test('La búsqueda por foto recupera el título localizado y corrige un error del OCR', async t => {
  const photo = {titulos: ['Cien años de soIedad'], autores: [author]};
  stub(t, url => {
    assert.equal(url.pathname, '/search.json');
    assert.equal(url.searchParams.get('title'), photo.titulos[0]);
    return Response.json({docs: [
      {title: 'One Hundred Years of Solitude', author_name: [author],
        editions: {docs: [{title: name}]}, subject: ['Magical realism']}
    ]});
  });
  const candidates = await buscarFichas({titulos: photo.titulos});
  const match = compararPortada(photo, candidates);
  assert.deepEqual([match.ficha.nombre, match.ficha.autor, match.ficha.genero], [name, author, 'Realismo mágico']);
});

test('El mismo título sin autor legible requiere elegir el libro', () => {
  const photo = {titulos: [name], autores: []};
  const matches = compararPortada(photo, [book, {...book, autor: 'Otro autor'}]);
  assert.equal(matches.ficha, null);
  assert.equal(matches.opciones.length, 2);
});

test('Un subtítulo repetido no vuelve ambigua la misma obra', () => {
  const photo = {titulos: [name], autores: [author]};
  const matches = compararPortada(photo, [{...book, titulos: [name + ' / Edición anotada']}]);
  assert.equal(matches.ficha?.nombre, name);
});

test('El clasificador propone un género a partir de materias y se abstiene con datos insuficientes', () => {
  assert.equal(elegirGenero(['Magic realism']), 'Realismo mágico');
  assert.equal(elegirGenero(['Ficción', 'robots y naves espaciales, colonias extraterrestres']), 'Ciencia ficción');
  assert.equal(elegirGenero(['Editar', 'Novelistas internacionales']), '');
});

test('El OCR conserva más de un bloque como pista cuando el autor tiene letra grande', () => {
  const rows = [
    '4\t1\t1\t1\t1\t0\t12\t10\t170\t48\t-1\t',
    '5\t1\t1\t1\t1\t1\t12\t10\t170\t48\t90\tJulio Cortázar',
    '4\t1\t2\t1\t1\t0\t12\t120\t120\t29\t-1\t',
    '5\t1\t2\t1\t1\t1\t12\t120\t120\t29\t90\tRayuela'
  ].join('\n');
  const source = readFileSync(new URL('../portada.js', import.meta.url), 'utf8');
  const photo = vm.runInNewContext(source + '\ncoverReader.parse(tsv, 600)', {normalizeSearch: normalizar, tsv: rows});
  const match = compararPortada(photo, [{nombre: 'Rayuela', autor: 'Julio Cortázar', genero: 'Novela'}]);
  assert.equal(match.ficha?.nombre, 'Rayuela');
});

test('La traducción se encuentra por título localizado y une fichas con crédito de traductor', async t => {
  const photo = {titulos: ['La máquina del tiempo', 'H. G. Wells'], autores: ['H. G. Wells']};
  stub(t, url => {
    assert.equal(url.searchParams.get('title'), 'La máquina del tiempo');
    assert.equal(url.searchParams.get('author'), 'wells');
    return Response.json({docs: [
      {title: 'La máquina del tiempo', author_name: ['H. G. Wells', 'Rafael Santervás Santamarta'], subject: ['Science fiction', 'Dystopias']},
      {title: 'La máquina del tiempo', author_name: ['H. G. Wells'], subject: ['Fiction']}
    ]});
  });
  const result = await buscarFichas(photo);
  const {ficha} = compararPortada(photo, result);
  assert.equal(ficha?.nombre, 'La máquina del tiempo');
  assert.equal(ficha?.autor, 'H. G. Wells');
  assert.equal(ficha?.genero, 'Ciencia ficción');
});

test('Una traducción sin materias recupera el género de su obra en Inventaire', async t => {
  const photo = {titulos: ['La máquina del tiempo'], autores: ['H. G. Wells']};
  stub(t, url => {
    if (url.hostname === 'openlibrary.org') {
      return Response.json({docs: [{title: 'La maquina del tiempo', author_name: ['H. G. Wells']}]});
    }
    if (url.pathname === '/api/search') {
      assert.equal(url.searchParams.get('types'), 'work');
      return Response.json({results: [{uri: 'wd:Q627333', label: 'La máquina del tiempo'}]});
    }
    assert.equal(url.searchParams.get('uris'), 'wd:Q627333');
    return Response.json({entities: {
      'wd:Q627333': {claims: {'wdt:P50': ['wd:Q42511'], 'wdt:P136': ['wd:Q24925']}},
      'wd:Q42511': {labels: {es: 'H. G. Wells'}}
    }});
  });
  const candidates = await buscarFichas(photo);
  const match = compararPortada(photo, candidates).ficha;
  assert.equal(match?.nombre, 'La máquina del tiempo');
  assert.equal(match?.autor, 'H. G. Wells');
  assert.equal(match?.genero, 'Ciencia ficción');
});

import {deSBS, deGoogle, deAgapea} from '../reconocimiento/catalogos.mjs';
import {datosAnclados, edicion} from '../reconocimiento/ediciones.mjs';
import {limpiarLectura, contrastar} from '../reconocimiento/portadas.mjs';
import {onRequestPost, jpegValido} from '../functions/api/portada.js';

const idAR = '9789877693898';
const registro = {ISBN: [idAR], Autor: ['SCHWEBLIN SAMANTA'],
  productName: 'EL BUEN MAL - SAMANTA SCHWEBLIN', categories: ['/Ficción/Cuentos, historias cortas/']};

test('Un resultado de búsqueda del distribuidor no alcanza sin el ISBN exacto', () => {
  assert.equal(deSBS(registro, [isbn]), null);
  const libro = deSBS(registro, [idAR]);
  assert.deepEqual([libro.nombre, libro.autor, libro.genero], ['El buen mal', 'Samanta Schweblin', 'Cuentos']);
});

test('Se preservan signos y acentos de la edición cuando se repite el título truncado', () => {
  const libro = deSBS({...registro, productName: 'ANTES DE QUE SE ENFRIE EL CAFE -ANTES DE QUE SE ENFRIE EL CA',
    Sinopsis: ['ANTES DE QUE SE ENFRÍE EL CAFÉ - ANTES DE QUE SE ENFRÍE EL CAFÉ 1\n\nReseña']},[idAR]);
  assert.equal(libro.nombre, 'Antes de que se enfríe el café');
});

test('El ISBN de una sugerencia o enlace ajeno no valida otra edición de Google Libros', () => {
  const fila = (k,v) => '<tr class="metadata_row"><td>'+k+'</td><td><span>'+v+'</span></td></tr>';
  const html = fila('Título', 'El t&uacute;nel<br>Biblioteca') + fila('Autor','Ernesto Sabato') +
    fila('ISBN', '9500701774, 9789500701778') + '<p>Otros libros ' + idAR + '</p>';
  assert.equal(deGoogle(html, [idAR]), null);
  assert.equal(deGoogle(html, ['9789500701778']).nombre, 'El túnel');
});

test('Agapea solo aporta el nodo bibliográfico de la edición identificada', () => {
  const libro = {'@type':'Book',name:'Cien a&ntilde;os de soledad',isbn,author:[{name:author}]};
  const html = '<script type="application/ld+json">'+JSON.stringify({'@graph': [libro]})+'</script>';
  assert.equal(deAgapea(html,[idAR]), null);
  assert.equal(deAgapea(html,[isbn]).nombre, name);
});

test('La IA puede normalizar pero no cambiar el título, el autor o una materia explícita', () => {
  const base = deSBS(registro, [idAR]);
  const sugerida = datosAnclados(base, {nombre: 'Otro título', autor: 'Otra persona', genero: 'Romance'});
  assert.deepEqual(sugerida, {nombre:'El buen mal',autor:'Samanta Schweblin',genero:'Cuentos'});
});

test('Si la IA agota su cuota, un ISBN comprobado conserva la ficha', async t => {
  stub(t, url => url.hostname === 'www.sbs.com.ar' ? Response.json([registro]) :
    url.hostname === 'books.google.com' ? new Response(null,{status:404}) : Response.json({}));
  const ctx = {request:new Request('https://test.invalid/api/libros?isbn='+idAR),
    env:{AI:{run:async () => {throw new Error('429');}}}};
  const [libro] = await edicion(ctx, idAR);
  assert.deepEqual(libro, {nombre:'El buen mal',autor:'Samanta Schweblin',genero:'Cuentos'});
});

test('Una portada que solo repite el autor no rellena el nombre', () => {
  assert.equal(limpiarLectura({nombre:'CORTÁZAR',autor:'Cortázar'}),null);
  assert.equal(limpiarLectura({nombre:'Julio Cortázar Rayuela',autor:'Julio Cortázar'}).nombre,'Rayuela');
});

test('Se pregunta por el tomo si coinciden el autor y el nombre de la serie', () => {
  const lectura = {nombre:'La saga',autor:'Una Autora',seguro:true};
  const opciones = contrastar(lectura,[{...lectura,nombre:'La saga 1'},{...lectura,nombre:'La saga 2'}]);
  assert.equal(opciones.seguro, false);
  assert.equal(opciones.opciones.length, 2);
});

test('La materia de otro autor no cambia el género de una portada homónima', () => {
  const lectura={nombre:'Poesía completa',autor:'Julio Cortázar',genero:'Poesía'};
  assert.equal(contrastar(lectura,[{...lectura,autor:'Autora distinta',genero:'Cuentos'}]).genero,'Poesía');
  const seleccion = compararPortada({vision:true,titulos:[lectura.nombre],autores:[lectura.autor]},
    [{...lectura,autor:'Autora distinta'}]);
  assert.deepEqual(seleccion, {ficha:null,opciones:[]});
});

test('Un título largo suelto del OCR no selecciona automáticamente otro libro', () => {
  const dudas = compararPortada({titulos:[name],autores:[]}, [book]);
  assert.equal(dudas.ficha,null);
  assert.equal(dudas.opciones.length,1);
});

test('El servicio de portadas rechaza terceros, formatos inválidos y archivos enormes antes de usar IA', async () => {
  const post = (origen, type, size) => onRequestPost({request:new Request('https://test.invalid/api/portada',
    {method:'POST',headers:{Origin:origen,'X-Biblioteca':'portada','Content-Type':type,'Content-Length':String(size)},body:'no es JPEG'})});
  for (const [origin,type,tam,esperado] of [['https://otro.invalid','image/jpeg',10,403],
    ['https://test.invalid','text/html',10,415],['https://test.invalid','image/jpeg',9999999,413],
    ['https://test.invalid','image/jpeg',10,400]]) {
    const resp = await post(origin,type,tam);
    assert.equal(resp.status,esperado);
    assert.equal(resp.headers.get('Cache-Control'),'no-store');
  }
  assert.equal(jpegValido(new Uint8Array(4096)),false);
});

test('Una colección de relatos puede incluir ciencia ficción sin representar a toda la obra', () => {
  assert.equal(elegirGenero(['Argentine Science fiction', 'Short stories', 'Fiction']), 'Cuentos');
  assert.equal(elegirGenero(['Science fiction', 'Fiction']), 'Ciencia ficción');
});

test('El ISBN conserva su edición y consulta la materia de otra solo con título y autor exactos', async t => {
  const id = '9789500402057';
  const obra = {nombre:'Ficciones',autor:'Jorge Luis Borges'};
  const otro = {...registro, productName:'FICCIONES - JORGE LUIS BORGES', Autor:['BORGES JORGE LUIS']};
  let alternativas = [otro, {...otro, productName:'FICCIONES', Autor:['OTRO AUTOR'],categories:['/Poesía/']}];
  stub(t, url => {
    if (url.hostname === 'www.sbs.com.ar') return Response.json(
      url.searchParams.get('ft') === 'ficciones borges' ? alternativas : []);
    if (url.hostname === 'books.google.com') return new Response(null,{status:404});
    return Response.json({['ISBN:' + id]:{title:obra.nombre,authors:[{name:obra.autor}],
      subjects:[{name:'Science fiction'}],identifiers:{isbn_13:[id]}}});
  });
  const ctx = {request:new Request('https://test.invalid/api/libros?isbn='+id),
    env:{AI:{run:async () => ({response:{genero:'Ciencia ficción'}})}}};
  assert.deepEqual(await edicion(ctx,id),[{...obra,genero:'Cuentos'}]);
  alternativas.push({...otro,categories:['/Poesía/']});
  assert.deepEqual(await edicion(ctx,id),[{...obra,genero:'Ciencia ficción'}]);
  alternativas = [alternativas[1],{...otro,productName:'FICCIONES 2'}];
  assert.deepEqual(await edicion(ctx,id),[{...obra,genero:'Ciencia ficción'}]);
});

test('La ficha respeta una categoría propia solo si los ejemplares de esa obra coinciden', () => {
  const source = readFileSync(new URL('../isbn.js', import.meta.url),'utf8');
  const genero = lista => vm.runInNewContext(source + '\ngeneroBiblioteca(book,lista).genero',
    {normalizeSearch:normalizar,book,lista});
  const copia = {...book,nombre:'CIEN ANOS DE SOLEDAD',genero:'Literatura latinoamericana'};
  assert.equal(genero([copia]), copia.genero);
  assert.equal(genero([copia,book]),book.genero);
  assert.equal(genero([{...copia,autor:'Otro autor'}]),book.genero);
  assert.equal(genero([{...copia,genero:'Novela'}]),book.genero);
});

test('Una ficha parcial se completa por ISBN-10 solo si también coinciden el código y la obra', async t => {
  const id = '9788439540120';
  const fila = (k,v) => '<tr class="metadata_row"><td>'+k+'</td><td>'+v+'</td></tr>';
  let titulo = 'Antígona. Edipo Rey';
  stub(t, url => {
    if (url.hostname === 'openlibrary.org' && url.pathname === '/api/books') {
      return Response.json({['ISBN:'+id]:{title:'Antígona', identifiers:{isbn_10:['8439540124']}}});
    }
    if (url.hostname === 'books.google.com.ar' && url.searchParams.get('vid') === 'ISBN8439540124') {
      return new Response(fila('Título',titulo)+fila('Autor','Sófocles')+fila('ISBN','8439540124'));
    }
    return new Response(null,{status:404});
  });
  const ctx = {request:new Request('https://test.invalid/api/libros?isbn='+id)};
  assert.equal((await edicion(ctx,id))[0].autor,'Sófocles');
  titulo = 'Otra obra';
  assert.equal((await edicion(ctx,id))[0].autor,'');
});

test('La lectura de una portada del catálogo requiere ISBN exacto, título compatible y autor legible', async t => {
  const id = '9788439540120';
  const bytes = new Uint8Array([255,216,255,192,0,11,8,0,64,0,64,1,1,17,0,255,217]);
  const seguras = [];
  let cover = 'https://covers.openlibrary.org/b/id/12345-M.jpg';
  let destino = 'https://archive.org/download/ejemplo/0000012345-M.jpg';
  stub(t, (url, init) => {
    if (url.hostname === 'openlibrary.org' && url.pathname === '/api/books') {
      return Response.json({['ISBN:'+id]:{title:'Antígona',identifiers:{isbn_10:['8439540124']},cover:{medium:cover}}});
    }
    if (url.hostname === 'covers.openlibrary.org') {
      seguras.push([url.href,init.redirect]);
      return Response.redirect(destino);
    }
    if (url.hostname === 'archive.org') {
      return Response.redirect('https://ia12.us.archive.org/view_archive.php?file=0000012345-M.jpg');
    }
    if (url.hostname === 'ia12.us.archive.org') {
      return new Response(bytes,{headers:{'Content-Type':'image/jpeg'}});
    }
    return new Response(null,{status:404});
  });
  const lectura = {nombre:'Antígona. Edipo Rey',autor:'Sófocles',seguro:true,genero:'Tragedia'};
  const ctx = {request:new Request('https://test.invalid/api/libros?isbn='+id),
    env:{AI:{run:async () => ({response:lectura})}}};
  const [libro] = await edicion(ctx,id);
  assert.equal(libro.autor,'Sófocles');
  assert.equal(libro.autorDeCubierta,true);
  assert.deepEqual(seguras[0],['https://covers.openlibrary.org/b/id/12345-M.jpg?default=false','manual']);
  lectura.seguro=false;
  assert.equal((await edicion(ctx,id))[0].autor,'');
  lectura.seguro=true;
  lectura.nombre='Electra';
  assert.equal((await edicion(ctx,id))[0].autor,'');
  lectura.nombre='Antígona';
  destino='https://archive.org/download/ejemplo/0000099999-M.jpg';
  assert.equal((await edicion(ctx,id))[0].autor,'');
  destino='https://archive.org.otro.invalid/0000012345-M.jpg';
  assert.equal((await edicion(ctx,id))[0].autor,'');
  cover='https://otro.invalid/b/id/12345-M.jpg';
  assert.equal((await edicion(ctx,id))[0].autor,'');
  assert.equal(seguras.length,5);
});
