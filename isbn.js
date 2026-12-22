// Consultas puntuales por ISBN. Sólo salen del navegador los dígitos del código.
const isbnLookup = (() => {
  const cache = new Map();
  let nextRequest = 0;

  const genres = [
    [/\b(magic(al)? realism|realismo magico)\b/, 'Realismo mágico'],
    [/\b(science fiction|ciencia ficcion)\b/, 'Ciencia ficción'],
    [/\b(dystopi\w*|distopi\w*)\b/, 'Distopía'],
    [/\b(fantasy|fantasia|fantastic fiction)\b/, 'Fantasía'],
    [/\b(horror|terror)\b/, 'Terror'],
    [/\b(historical fiction|novela historica)\b/, 'Novela histórica'],
    [/\b(mystery|detective stories|misterio|policial)\b/, 'Misterio'],
    [/\b(thrillers?|suspenso)\b/, 'Suspenso'],
    [/\b(short stories|cuentos)\b/, 'Cuentos'],
    [/\b(poetry|poems|poesia)\b/, 'Poesía'],
    [/\b(comics|graphic novels?|historietas?)\b/, 'Cómic'],
    [/\b(children s (stories|fiction|literature)|literatura infantil)\b/, 'Literatura infantil'],
    [/\b(young adult fiction|juvenile fiction|ficcion juvenil|novela juvenil)\b/, 'Literatura juvenil'],
    [/\b(adventure stories|aventuras?)\b/, 'Aventura'],
    [/\b(romance fiction|love stories|novela romantica)\b/, 'Romance'],
    [/\b(novels?|novelas?)\b/, 'Novela'],
    [/\b(autobiograph\w*|autobiografia|memoirs)\b/, 'Autobiografía'],
    [/\b(biograph\w*|biografia)\b/, 'Biografía'],
    [/\b(essays?|ensayos?)\b/, 'Ensayo'],
    [/^(historia|history)$/, 'Historia'],
    [/^(philosophy|filosofia)$/, 'Filosofía'],
    [/^(non fiction|nonfiction|no ficcion)$/, 'No ficción'],
    [/\b(fiction|ficcion)\b/, 'Ficción']
  ];

  const list = value => Array.isArray(value) ? value : value ? [value] : [];
  const clean = value => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';

  function genre(values) {
    // Respetar el orden temático, dejando categorías genéricas como último recurso.
    const generic = ['Novela', 'Literatura juvenil', 'Ficción'];
    let fallback = '';
    for (const value of values) {
      const tag = normalizeSearch(clean(value?.name || value));
      const label = genres.find(([pattern]) => pattern.test(tag))?.[1];
      if (!label) continue;
      if (!generic.includes(label)) return label;
      if (!fallback || fallback === 'Ficción') fallback = label;
    }
    return fallback;
  }

  function language(item) {
    const code = clean(item?.key || item).split('/').pop();
    if (!/^[a-z]{2,3}$/i.test(code) || ['und', 'mul', 'zxx'].includes(code)) return '';
    try {
      const name = new Intl.DisplayNames('es', {type:'language', fallback:'none'}).of(code);
      if (name) return name[0].toUpperCase() + name.slice(1);
    } catch {}
    return ({spa:'Español', eng:'Inglés', fre:'Francés', fra:'Francés', ita:'Italiano',
      ger:'Alemán', deu:'Alemán', por:'Portugués'})[code] || '';
  }

  function format(values) {
    const value = normalizeSearch(values.map(clean).join(' '));
    if (/mass market|bolsillo|pocket book/.test(value)) return 'Bolsillo';
    if (/hard ?(back|cover)|tapa dura|cartone|encuadernacion en tela/.test(value)) return 'Tapa dura';
    if (/paper ?back|soft ?(cover|back)|tapa (blanda|flexible)|rustica|broche/.test(value)) return 'Tapa blanda';
    if (/audio ?book|audiolibro/.test(value)) return 'Audiolibro';
    if (/e ?book|epub|libro electronico|digital book/.test(value)) return 'Digital';
    return '';
  }

  function matches(codes, code) {
    return codes.some(value => {
      const id = clean(value).replace(/[-\s]/g, '');
      return id === code || (code.startsWith('978') && /^\d{9}[0-9Xx]$/.test(id)
        && id.slice(0, 9) === code.slice(3, 12));
    });
  }

  function fromSearch(data, code) {
    for (const work of list(data.docs)) {
      // No usar el título, idioma o encuadernación de otra traducción de la obra.
      const edition = list(work.editions?.docs).find(e => matches(list(e.isbn), code));
      if (!edition) continue;
      return {
        nombre: clean(edition.title),
        autor: list(work.author_name).map(clean).filter(Boolean).join(', '),
        genero: genre(list(work.subject)),
        idioma: language(list(edition.language)[0]),
        formato: format(list(edition.format))
      };
    }
  }

  function fromDetails(data, code) {
    const book = data['ISBN:' + code]?.details;
    if (!book) return;
    const ids = [...list(book.isbn_13), ...list(book.isbn_10)];
    if (ids.length && !matches(ids, code)) return;
    return {
      nombre: clean(book.title),
      autor: list(book.authors).map(a => clean(a?.name)).filter(Boolean).join(', '),
      genero: genre([...list(book.genres), ...list(book.subjects)]),
      idioma: language(list(book.languages)[0]),
      formato: format(list(book.physical_format))
    };
  }

  async function request(path, signal) {
    // Una consulta por segundo como máximo, incluidas las de detalle.
    while (Date.now() < nextRequest) {
      await new Promise(resolve => setTimeout(resolve, nextRequest - Date.now()));
    }
    if (signal.aborted) return;
    nextRequest = Date.now() + 1050;
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal.addEventListener('abort', cancel, {once:true});
    const timer = setTimeout(cancel, 7200);
    try {
      const result = await fetch('https://openlibrary.org/' + path, {
        signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer'
      });
      if (result.status === 429) {
        nextRequest = Date.now() + 3000;
        throw new Error('rate');
      }
      if (!result.ok) throw new Error('http');
      return await result.json();
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
    }
  }

  async function find(code, signal, partial) {
    if (isbnError(code)) throw new Error('invalid');
    if (cache.has(code)) return cache.get(code);
    const fields = 'key,title,author_name,subject,editions,editions.title,editions.language,editions.isbn,editions.format';
    const sources = [
      ['search.json?q=isbn:' + code + '&fields=' + fields + '&limit=1', fromSearch],
      ['api/books?bibkeys=ISBN:' + code + '&format=json&jscmd=details', fromDetails]
    ];
    let book = null;
    let failed = false;
    for (const [path, extract] of sources) {
      try {
        const data = await request(path, signal);
        if (signal.aborted) return;
        const match = extract(data, code);
        if (!match) continue;
        book ||= {};
        for (const field of searchFields) {
          if (match[field] && !book[field]) book[field] = match[field];
        }
      } catch (error) {
        if (signal.aborted) return;
        failed = true;
        if (error.message === 'rate' || navigator.onLine === false) break;
        continue;
      }
      if (searchFields.every(field => book[field])) break;
      if (extract === fromSearch) partial(book);
    }
    if (!book || !Object.keys(book).length) {
      if (failed) throw new Error('unavailable');
      return null;
    }
    if (!failed) cache.set(code, book);
    return book;
  }
  return { find };
})();

// La búsqueda propone datos en el borrador. Sólo el botón Guardar escribe en el catálogo.
function bindISBN(editor, changed) {
  const form = editor.querySelector('form');
  const isbn = form.elements.isbn;
  const entry = form.querySelector('#isbn-entry');
  const manual = form.querySelector('.isbn-manual');
  const status = entry.querySelector('#isbn-status');
  const retry = entry.querySelector('.isbn-retry');
  const formats = form.querySelector('.isbn-formats');
  const automatic = new Set();
  const touched = new Set();
  let original, lastCode, lookup, timer;

  function show(visible) {
    entry.hidden = isbn.disabled = !visible;
    manual.setAttribute('aria-expanded', String(visible));
  }

  function message(text = '', state = '') {
    status.textContent = text;
    status.dataset.state = state;
    retry.hidden = state !== 'retry';
  }

  function cancel() {
    clearTimeout(timer);
    lookup?.abort();
    lookup = null;
  }

  function fill(book) {
    for (const name of searchFields) {
      const field = form.elements[name];
      if (touched.has(name) || field.value.trim() || !book[name]) continue;
      field.value = book[name].slice(0, field.maxLength);
      field.setCustomValidity('');
      automatic.add(name);
    }
    formats.hidden = !!form.elements.formato.value;
    changed();
  }

  async function search() {
    cancel();
    const code = isbn.value;
    if (!editor.open || isbnError(code)) return;
    if (document.activeElement === isbn) isbn.blur();
    const copy = catalog.byISBN(code, original.id);
    if (copy) {
      fill(copy);
      const place = bookLocation(copy);
      const extra = original.id ? '' : ' Al guardar se agrega otro ejemplar.';
      message('Ya tenés este ISBN en ' + place.biblioteca + ' · ' + place.estante + '.' + extra, 'found');
      return;
    }
    lookup = new AbortController();
    const {signal} = lookup;
    const current = () => !signal.aborted && editor.open && isbn.value === code;
    message('Buscando en Open Library…', 'busy');
    try {
      const book = await isbnLookup.find(code, signal, partial => {
        if (current()) fill(partial);
      });
      if (!current()) return;
      if (!book) {
        message('No encontramos ese ISBN. Podés completar la ficha a mano.', 'retry');
        return;
      }
      fill(book);
      if (book.nombre && form.elements.nombre.value !== book.nombre) {
        message('El ISBN corresponde a «' + book.nombre + '». Conservamos el nombre que escribiste.', 'found');
      } else {
        const missing = searchFields.some(name => !form.elements[name].value.trim());
        message(missing ? 'Revisá los datos y completá los campos vacíos.' : 'Datos encontrados. Revisalos antes de guardar.', 'found');
      }
    } catch {
      if (current()) message('No pudimos consultar el ISBN. Podés cargar los datos a mano.', 'retry');
    }
  }

  function update(run = true) {
    const code = isbn.value.replace(/^\s*isbn(?:[- ]?13)?\s*:?/i, '').replace(/[\s\u2010-\u2015-]/g, '');
    if (code !== isbn.value) isbn.value = code;
    const issue = code && code !== original.isbn ? isbnError(code) : '';
    isbn.setCustomValidity(issue);
    entry.querySelector('.isbn-count').textContent = code.length + ' / 13';
    if (code === lastCode) return;
    lastCode = code;
    cancel();
    // Retirar sólo los datos propuestos para el ISBN anterior.
    for (const field of automatic) form.elements[field].value = '';
    automatic.clear();
    formats.hidden = true;
    if (!code) message('Al completar los 13 dígitos, buscamos los datos del libro.');
    else if (issue) {
      if (code.length >= 13 || /\D/.test(code)) message(issue, 'error');
      else message('La búsqueda empieza con el último dígito.');
    } else if (run && code !== original.isbn) {
      message('Buscando en Open Library…', 'busy');
      timer = setTimeout(search, 260);
    } else message();
  }

  function reset(book, draft) {
    original = book;
    lastCode = null;
    automatic.clear();
    touched.clear();
    isbn.value = draft.isbn || '';
    show(!!isbn.value);
    update(false);
  }

  function input(field) {
    if (field === isbn) update();
    if (searchFields.includes(field.name)) {
      automatic.delete(field.name);
      touched.add(field.name);
      if (field.name === 'formato') formats.hidden = !!field.value || !isbn.value;
    }
  }

  function scanned(code) {
    show(true);
    isbn.value = code;
    update(false);
    changed();
    entry.scrollIntoView({block:'nearest'});
    search();
  }

  manual.addEventListener('click', () => {
    show(true);
    isbn.focus();
    isbn.select();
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
    show(false);
    manual.focus();
    changed();
  });
  formats.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    form.elements.formato.value = button.textContent;
    form.elements.formato.dispatchEvent(new Event('input', { bubbles: true }));
  });
  retry.addEventListener('click', search);
  editor.addEventListener('close', () => { if (!editor.open) cancel(); });
  return {reset, input, scanned, cancel};
}
