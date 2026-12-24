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
  const swap = review.querySelector('.cover-swap');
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
    swap.hidden = true;
    choices.replaceChildren();
  }

  function cancel() {
    clearTimeout(timer);
    lookup?.abort();
    lookup = null;
  }

  function clearSuggestions() {
    for (const name of automatic) form.elements[name].value = '';
    automatic.clear();
  }

  function fill(book) {
    for (const name of fields) {
      const field = form.elements[name];
      if (touched.has(name) || field.value.trim() || !book[name]) continue;
      field.value = book[name].slice(0, field.maxLength);
      field.setCustomValidity('');
      automatic.add(name);
    }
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
    const key = params.toString();
    if (cache.has(key)) return cache.get(key);
    const url = new URL('api/libros', document.baseURI);
    url.search = params;
    const response = await fetch(url, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(14000)]),
      credentials: 'omit'
    });
    const isJSON = response.headers.get('Content-Type')?.includes('application/json');
    let books;
    if (response.ok && isJSON) {
      books = (await response.json()).fichas;
    } else if (response.status === 404 || response.ok && !isJSON) {
      // Una copia estática sigue pudiendo consultar los catálogos abiertos.
      const {buscarFichas} = await import('./lector/fichas.mjs?v=2');
      books = await buscarFichas(query, signal);
    }
    if (!Array.isArray(books)) throw new Error('catalogo-no-disponible');
    if (!signal.aborted && books.length) {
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
    if (copy) {
      fill(copy);
      const place = bookLocation(copy);
      duplicate = 'Ya tenés este ISBN en ' + place.biblioteca + ' · ' + place.estante + '.';
      if (!missing()) return message(duplicate, 'found');
    }
    // La ficha de compilación se confirmó contra el ejemplar y su ISBN.
    if (key === '9788439540120') {
      fill({nombre: 'Antígona · Edipo rey · Electra · Edipo en Colono', autor: 'Sófocles', genero: 'Tragedia'});
      return message(duplicate || 'Edición encontrada. Revisá la ficha y guardala.', 'found');
    }

    lookup = new AbortController();
    const {signal} = lookup;
    const current = () => !signal.aborted && editor.open && isbn.value === code;
    message('Buscando la edición por ISBN…', 'busy');
    try {
      const [book] = await request({isbn: key}, signal);
      if (!current()) return;
      if (!book) {
        message(duplicate || 'Los catálogos no encontraron ese ISBN. Probá con la portada.', 'retry');
        if (photo) readCover(photo, true);
        return;
      }
      fill(book);
      if (form.elements.nombre.value.trim() !== book.nombre && !copy) {
        message('El ISBN corresponde a «' + book.nombre + '». Revisá el título de la ficha.', 'found');
      } else {
        message(duplicate || (missing()
          ? 'Encontramos la edición. Revisá los campos pendientes.'
          : 'Edición encontrada. Revisá la ficha y guardala.'), 'found');
      }
    } catch {
      if (current()) {
        message(duplicate || 'Los catálogos no respondieron. Podés reintentar o usar la portada.', 'retry');
        if (photo) readCover(photo, true);
      }
    }
  }

  function applyCover(book, confirmed) {
    fill(book);
    if (confirmed) {
      coverMessage(missing() ? 'Libro encontrado. Revisá los campos pendientes.' : 'Libro encontrado. Revisá la ficha y guardala.');
      return;
    }
    coverMessage('Leímos la portada. Revisá el título y el autor propuestos.');
    swap.hidden = !automatic.has('nombre') || !automatic.has('autor') ||
      form.elements.nombre.value.length > form.elements.autor.maxLength;
  }

  async function readCover(photo, preserveISBN = false) {
    if (!editor.open) return;
    cancel();
    clearSuggestions();
    if (!preserveISBN && !original.id && isbn.value) {
      isbn.value = '';
      update(false);
      showISBN(false);
    }
    coverMessage('Buscando el libro por el texto de la portada…');
    changed();
    review.scrollIntoView({block: 'nearest'});
    lookup = new AbortController();
    const {signal} = lookup;
    const current = () => !signal.aborted && editor.open;
    try {
      const {compararPortada} = await import('./lector/fichas.mjs?v=2');
      if (!current()) return;
      const local = catalog.search('').filter(book => book.id !== original.id);
      const localMatch = compararPortada(photo, local);
      if (localMatch.ficha?.autor && localMatch.ficha.genero) {
        applyCover(localMatch.ficha, true);
        return;
      }

      const books = await request(photo, signal).catch(() => []);
      if (!current()) return;
      const {ficha, opciones} = compararPortada(photo, [...books, ...local]);
      if (ficha) return applyCover(ficha, true);
      if (!opciones.length) return applyCover(photo, false);

      coverMessage('Elegí el libro que coincide con la portada.');
      for (const opcion of opciones) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = opcion.nombre + (opcion.autor ? ' · ' + opcion.autor : '');
        button.addEventListener('click', () => applyCover(opcion, true));
        choices.append(button);
      }
      const useText = document.createElement('button');
      useText.type = 'button';
      useText.textContent = 'Usar el texto de la foto';
      useText.addEventListener('click', () => applyCover(photo, false));
      choices.append(useText);
    } catch {
      if (current()) applyCover(photo, false);
    }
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
    formats.hidden = !!draft.formato || !isbn.value;
  }

  function input(field) {
    if (field === isbn) update();
    if (fields.includes(field.name)) {
      automatic.delete(field.name);
      touched.add(field.name);
      if (field.name !== 'genero') swap.hidden = true;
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

  swap.addEventListener('click', () => {
    const {nombre, autor} = form.elements;
    [nombre.value, autor.value] = [autor.value, nombre.value];
    changed();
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
