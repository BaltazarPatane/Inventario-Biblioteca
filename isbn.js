// Reintentar una sola vez ante una caída transitoria del servidor. Nunca
// repetir una consulta cancelada, una limitación de uso o una ficha vacía.
async function consultaBiblioteca(url, opciones) {
  const inicio = Date.now();
  const transitoria = res => res.status >= 500 && !res.headers.get('Content-Type')?.includes('application/json');
  let respuesta;
  try {
    respuesta = await fetch(url, opciones);
    if (!transitoria(respuesta)) return respuesta;
  } catch (error) {
    if (opciones.signal.aborted || Date.now() - inicio > 11000) throw error;
  }
  if (respuesta && (opciones.signal.aborted || Date.now() - inicio > 11000)) return respuesta;
  await new Promise(resolve => setTimeout(resolve, 400));
  return fetch(url, opciones);
}

// Respetar la clasificación de la biblioteca si los ejemplares coinciden.
function generoBiblioteca(book, books) {
  const title = normalizeSearch(book.nombre || '');
  const author = normalizeSearch(book.autor || '');
  if (!title || !author) return book;
  const genres = new Set(books.filter(b => normalizeSearch(b.nombre) === title
    && normalizeSearch(b.autor) === author).map(b => b.genero?.trim()).filter(Boolean));
  const [genre] = genres;
  if (genres.size !== 1 || ['ficcion', 'no ficcion', 'novela', 'otros', 'sin clasificar'].includes(normalizeSearch(genre))) return book;
  return {...book, genero: genre};
}

// La ficha se arma en el formulario. Guardar libro realiza la escritura.
function bindISBN(editor, changed) {
  const form = editor.querySelector('form');
  const isbn = form.elements.isbn;
  const entry = form.querySelector('#isbn-entry');
  const scan = form.querySelector('.isbn-scan');
  const status = entry.querySelector('#isbn-status');
  const addX = entry.querySelector('.isbn-x');
  const retry = entry.querySelector('.isbn-retry');
  const formats = form.querySelector('.isbn-formats');
  const review = form.querySelector('.cover-review');
  const manualButton = form.querySelector('.isbn-manual');
  const complete = form.querySelector('.book-complete');
  const coverStatus = review.querySelector('span');
  const choices = document.createElement('div');
  choices.className = 'cover-options';
  review.append(choices);
  const fields = ['nombre', 'autor', 'genero'];
  const automatic = new Set();
  const touched = new Set();
  const cache = new Map();
  let original, lastCode, lookup, timer;

  function showISBN(visible) {
    manualButton.hidden = visible;
    entry.hidden = isbn.disabled = !visible;
    scan.classList.toggle('has-code', visible);
  }

  function message(text = '', state = '') {
    status.textContent = text;
    status.dataset.state = state;
    retry.hidden = state !== 'retry';
  }

  function coverMessage(text = '') {
    review.hidden = !text;
    coverStatus.textContent = text;
    choices.replaceChildren();
  }

  function cancel() {
    clearTimeout(timer);
    lookup?.abort();
    lookup = null;
  }

  function updateComplete() {
    complete.hidden = !form.elements.nombre.value.trim() || !missing();
  }

  function clearSuggestions() {
    for (const name of automatic) form.elements[name].value = '';
    automatic.clear();
    updateComplete();
  }

  function conflict(book) {
    return ['nombre', 'autor'].some(name => {
      const existing = normalizeSearch(form.elements[name].value);
      const suggested = normalizeSearch(book[name] || '');
      return !automatic.has(name) && existing && suggested && existing !== suggested
        && !suggested.startsWith(existing + ' ') && !existing.startsWith(suggested + ' ');
    });
  }

  function fill(book) {
    book = generoBiblioteca(book, catalog.search(''));
    for (const name of fields) {
      const field = form.elements[name];
      if (touched.has(name) || field.value.trim() || !book[name]) continue;
      field.value = book[name].slice(0, field.maxLength);
      field.setCustomValidity('');
      automatic.add(name);
    }
    updateComplete();
    changed();
  }

  function missing() {
    return fields.some(name => !form.elements[name].value.trim());
  }

  async function request(query, signal) {
    const params = new URLSearchParams();
    if (query.isbn) params.set('isbn', query.isbn);
    for (const title of query.titulos || []) params.append('titulo', title.slice(0, 140));
    for (const author of (query.autores || []).slice(0, 2)) params.append('autor', author.slice(0, 140));
    params.set('v', '8');
    const key = params.toString();
    if (cache.has(key)) return cache.get(key);
    const url = new URL('api/libros', document.baseURI);
    url.search = params;
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal.addEventListener('abort', abort, {once: true});
    const timeout = setTimeout(abort, 25000);
    let response;
    try {
      response = await consultaBiblioteca(url, {signal: controller.signal, credentials: 'omit'});
    } finally {
      clearTimeout(timeout);
      signal.removeEventListener('abort', abort);
    }
    const isJSON = response.headers.get('Content-Type')?.includes('application/json');
    let books;
    if (response.ok && isJSON) {
      books = (await response.json()).fichas;
    } else if (response.status === 404 || response.ok && !isJSON) {
      // Una copia estática sigue pudiendo consultar los catálogos abiertos.
      const {buscarFichas} = await import('./lector/fichas.mjs?v=4');
      books = await buscarFichas(query, signal);
    }
    if (!Array.isArray(books)) throw new Error('catalogo-no-disponible');
    if (!signal.aborted && books.some(book => book.nombre && book.autor && book.genero)) {
      if (cache.size >= 40) cache.delete(cache.keys().next().value);
      cache.set(key, books);
    }
    return books;
  }

  async function search(photo) {
    cancel();
    const code = isbn.value;
    if (!editor.open || isbnError(code)) return;
    if (document.activeElement === isbn && !/^97[89]\d{7}$/.test(code)) isbn.blur();
    const key = isbnKey(code);
    const copy = catalog.byISBN(code, original.id);
    let duplicate = '';
    if (copy && !conflict(copy)) {
      fill(copy);
      const place = bookLocation(copy);
      duplicate = 'Ya tenés este ISBN en ' + place.biblioteca + ' · ' + place.estante + '.';
      if (!missing()) return message(duplicate, 'found');
    }
    lookup = new AbortController();
    const {signal} = lookup;
    const current = () => !signal.aborted && editor.open && isbn.value === code;
    message('Buscando la edición por ISBN…', 'busy');
    try {
      const [book] = await request({isbn: key}, signal);
      if (!current()) return;
      if (!book) {
        message(duplicate || 'ISBN válido sin ficha. Conservamos el código. Probá la portada o escribí el nombre para buscarlo.', 'retry');
        if (photo) readCover(photo);
        return;
      }
      if (conflict(book)) {
        message('Este código corresponde a «' + book.nombre + '»' + (book.autor ? ' de ' + book.autor : '') + '. Revisá los datos que escribiste.', 'error');
        return;
      }
      if (book.autor && automatic.has('nombre') && !form.elements.autor.value) clearSuggestions();
      fill(book);
      if (normalizeSearch(form.elements.nombre.value) !== normalizeSearch(book.nombre) && !copy) {
        message('El ISBN corresponde a «' + book.nombre + '». Revisá el título de la ficha.', 'found');
      } else if (!form.elements.autor.value.trim()) {
        message('La ficha de esta edición no trae autor. Reintentá o usá la portada.', 'retry');
      } else if (book.autorDeCubierta && !duplicate) {
        message('Leímos el autor en la portada del catálogo. Revisá la ficha antes de guardarla.', 'found');
      } else {
        message(duplicate || (missing()
          ? 'Encontramos la edición. Revisá los campos pendientes.'
          : 'Edición encontrada. Revisá la ficha y guardala.'), 'found');
      }
    } catch {
      if (current()) {
        message(duplicate || 'Los catálogos no respondieron. Podés reintentar o usar la portada.', 'retry');
        if (photo) readCover(photo);
      }
    }
  }

  function applyCover(book, photo) {
    if (conflict(book)) {
      coverMessage('Encontramos «' + book.nombre + '»' + (book.autor ? ' de ' + book.autor : '') +
        '. Hay diferencias con lo que escribiste. Conservamos tus datos.');
      return;
    }
    if (!photo.manual && status.dataset.state !== 'found') clearSuggestions();
    fill(book);
    const fuente = photo.verificada ? 'La portada coincide con el catálogo.' :
      photo.vision ? 'Sugerencia de la IA.' : 'Encontramos una coincidencia.';
    coverMessage(fuente + (missing() ? ' Revisá los campos pendientes.' : ' Revisá la ficha antes de guardarla.'));
    if (isbn.value && !isbnError(isbn.value) && status.dataset.state !== 'found') {
      message('Conservamos el ISBN ingresado. Verificá que sea de esta edición.');
    }
  }

  function option(book, photo) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = book.nombre + (book.autor ? ' · ' + book.autor : '');
    button.addEventListener('click', () => applyCover(book, photo));
    choices.append(button);
  }

  async function readCover(photo) {
    if (!editor.open) return;
    cancel();
    if (!photo.manual) {
      // Una consulta por portada no debe perder un ISBN que no tuvo ficha.
      // Si ya hay una edición identificada, pedir coincidencia antes de mezclar.
      if (isbn.value && status.dataset.state === 'found' && form.elements.nombre.value) {
        const title = normalizeSearch(form.elements.nombre.value);
        if (!photo.titulos.some(t => normalizeSearch(t) === title)) {
          coverMessage('Esta portada no coincide con el ISBN cargado. Quitá el código si querés identificar otro libro.');
          return;
        }
      } else {
        clearSuggestions();
        if (isbn.value && !isbnError(isbn.value)) message('Conservamos el ISBN mientras buscamos la portada.');
      }
    }
    changed();
    if (photo.opciones?.length) {
      coverMessage('Hay varias coincidencias. Elegí la de tu portada.');
      for (const opcion of photo.opciones) option(opcion, photo);
      review.scrollIntoView({block: 'nearest'});
      return;
    }
    if (photo.vision && photo.seguro && photo.autor && photo.genero) {
      applyCover(photo, photo);
      return;
    }
    coverMessage((photo.reason ? photo.reason + ' ' : '') + 'Buscando coincidencias por nombre y autor…');
    review.scrollIntoView({block: 'nearest'});
    lookup = new AbortController();
    const {signal} = lookup;
    const current = () => !signal.aborted && editor.open;
    let failed = false;
    try {
      const {compararPortada} = await import('./lector/fichas.mjs?v=4');
      if (!current()) return;
      const local = catalog.search('').filter(book => book.id !== original.id);
      const localMatch = compararPortada(photo, local);
      if (localMatch.ficha?.autor && localMatch.ficha.genero && photo.autores.length) {
        applyCover(localMatch.ficha, photo);
        return;
      }
      const books = await request(photo, signal).catch(() => { failed = true; return []; });
      if (!current()) return;
      const {ficha, opciones} = compararPortada(photo, [...books, ...local]);
      if (ficha) return applyCover(ficha, photo);
      if (opciones.length) {
        coverMessage('Elegí el libro que coincide con tu ejemplar.');
        for (const opcion of opciones) option(opcion, photo);
        return;
      }
    } catch { failed = true; }
    if (!current()) return;
    if (photo.vision && photo.nombre) {
      if (photo.seguro && photo.autor) return applyCover(photo, photo);
      coverMessage('La lectura es dudosa. Tocá la sugerencia solo si es tu libro.');
      option(photo, photo);
      return;
    }
    const ayuda = photo.manual ? 'Revisá el nombre o agregá el autor.' :
      'Probá otra foto o escribí el nombre para buscarlo.';
    coverMessage((failed ? 'El catálogo no respondió. ' : 'No encontramos una coincidencia confiable. ') + ayuda);
  }

  function update(run = true) {
    const code = cleanISBN(isbn.value);
    if (code !== isbn.value) isbn.value = code;
    const issue = code && code !== original.isbn ? isbnError(code) : '';
    isbn.setCustomValidity(issue);
    const possiblePrefix = /^97[89]\d{7}$/.test(code);
    addX.hidden = !/^\d{9}$/.test(code) || check10(code) !== 'X';
    entry.querySelector('.isbn-count').textContent = code && !issue
      ? 'ISBN-' + code.length : code.length ? code.length + ' de 10 o 13' : 'ISBN-10 o ISBN-13';
    if (code === lastCode) return;
    lastCode = code;
    cancel();
    clearSuggestions();
    coverMessage();
    formats.hidden = !!form.elements.formato.value || !code;
    if (!code) message('Acepta guiones, espacios y una X final en el ISBN de 10.');
    else if (issue) {
      if (code.length >= 13 || /\D/.test(code) || (code.length === 10 && !possiblePrefix)) message(issue, 'error');
      else message('La búsqueda empieza al completar el ISBN.');
    } else if (run && code !== original.isbn) {
      if (possiblePrefix) message('Si el ISBN tiene 13 dígitos, seguí escribiendo.');
      else message('Buscando la edición por ISBN…', 'busy');
      timer = setTimeout(search, possiblePrefix ? 1400 : 260);
    } else message();
  }

  function reset(book, draft) {
    cancel();
    original = book;
    lastCode = null;
    automatic.clear();
    touched.clear();
    isbn.value = draft.isbn || '';
    showISBN(!!isbn.value);
    update(false);
    complete.hidden = true;
    formats.hidden = !!draft.formato || !isbn.value;
  }

  function input(field) {
    if (field === isbn) update();
    if (fields.includes(field.name)) {
      automatic.delete(field.name);
      if (field.value.trim()) touched.add(field.name);
      else touched.delete(field.name);
      if (field.name === 'nombre' && !field.value.trim()) clearSuggestions();
      if (field.name !== 'genero' && !review.hidden) {
        cancel();
        coverMessage();
      }
      updateComplete();
    }
    if (field.name === 'formato') formats.hidden = !!field.value || !isbn.value;
  }

  function scanned(code, photo) {
    clearSuggestions();
    coverMessage();
    showISBN(true);
    isbn.value = code;
    update(false);
    changed();
    entry.scrollIntoView({block:'nearest'});
    search(photo);
  }

  function manual() {
    showISBN(true);
    isbn.focus();
    isbn.select();
  }

  manualButton.addEventListener('click', manual);
  complete.addEventListener('click', () => {
    const titulo = form.elements.nombre.value.trim();
    const autor = form.elements.autor.value.trim();
    if (titulo) readCover({manual: true, titulos: [titulo], autores: autor ? [autor] : []});
  });
  addX.addEventListener('click', () => {
    if (addX.hidden) return;
    isbn.value += 'X';
    isbn.dispatchEvent(new Event('input', {bubbles:true}));
  });
  isbn.addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    if (!isbn.reportValidity()) return;
    isbn.blur();
    if (!lookup || !retry.hidden) search();
  });
  entry.querySelector('.isbn-clear').addEventListener('click', () => {
    isbn.value = '';
    update(false);
    showISBN(false);
    scan.focus();
    changed();
  });
  formats.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    form.elements.formato.value = button.textContent;
    form.elements.formato.dispatchEvent(new Event('input', {bubbles:true}));
  });
  retry.addEventListener('click', () => search());
  editor.addEventListener('close', () => { if (!editor.open) cancel(); });
  return {reset, input, scanned, readCover, cancel, manual};
}
