// Catálogo de prueba. Los primeros cinco ejemplares pertenecen a la versión 1.
// Los títulos, ediciones y ubicaciones son datos de demostración.
const initialBooks = [
  { id: 'dune', nombre: 'Dune', autor: 'Frank Herbert', genero: 'Ciencia ficción',
    idioma: 'Español', formato: 'Tapa dura', biblioteca: 'principal', estante: 'principal-f5-c2' },
  { id: 'ficciones', nombre: 'Ficciones', autor: 'Jorge Luis Borges', genero: 'Cuentos',
    idioma: 'Español', formato: 'Tapa blanda', biblioteca: 'roble', estante: 'roble-4' },
  { id: 'the-hobbit', nombre: 'The Hobbit', autor: 'J. R. R. Tolkien', genero: 'Fantasía',
    idioma: 'Inglés', formato: 'Tapa dura', biblioteca: 'flotante', estante: 'flotante-d3' },
  { id: 'le-petit-prince', nombre: 'Le Petit Prince', autor: 'Antoine de Saint-Exupéry', genero: 'Literatura infantil',
    idioma: 'Francés', formato: 'Tapa blanda', biblioteca: 'roble', estante: 'roble-2' },
  { id: '1984', nombre: '1984', autor: 'George Orwell', genero: 'Distopía',
    idioma: 'Español', formato: 'Bolsillo', biblioteca: 'principal', estante: 'principal-f3-c3' },
  { id: "demo-el-aleph", nombre: "El Aleph", autor: "Jorge Luis Borges", genero: "Cuentos",
    idioma: "Español", formato: "Tapa dura", biblioteca: "flotante", estante: "flotante-i4" },
  { id: "demo-rayuela", nombre: "Rayuela", autor: "Julio Cortázar", genero: "Novela",
    idioma: "Español", formato: "Tapa blanda", biblioteca: "principal", estante: "principal-f1-c3" },
  { id: "demo-cien-anos", nombre: "Cien años de soledad", autor: "Gabriel García Márquez", genero: "Realismo mágico",
    idioma: "Español", formato: "Bolsillo", biblioteca: "roble", estante: "roble-1" },
  { id: "demo-cronica", nombre: "Crónica de una muerte anunciada", autor: "Gabriel García Márquez", genero: "Novela",
    idioma: "Español", formato: "Tapa blanda", biblioteca: "roble", estante: "roble-5" },
  { id: "demo-lord-rings", nombre: "The Lord of the Rings", autor: "J. R. R. Tolkien", genero: "Fantasía",
    idioma: "Inglés", formato: "Tapa dura", biblioteca: "flotante", estante: "flotante-i2" },
  { id: "demo-foundation", nombre: "Foundation", autor: "Isaac Asimov", genero: "Ciencia ficción",
    idioma: "Inglés", formato: "Tapa blanda", biblioteca: "flotante", estante: "flotante-i2" },
  { id: "demo-martian", nombre: "The Martian", autor: "Andy Weir", genero: "Ciencia ficción",
    idioma: "Inglés", formato: "Bolsillo", biblioteca: "principal", estante: "principal-f1-c3" },
  { id: "demo-brave-new-world", nombre: "Brave New World", autor: "Aldous Huxley", genero: "Distopía",
    idioma: "Inglés", formato: "Tapa blanda", biblioteca: "principal", estante: "principal-f3-c2" },
  { id: "demo-fahrenheit", nombre: "Fahrenheit 451", autor: "Ray Bradbury", genero: "Distopía",
    idioma: "Español", formato: "Bolsillo", biblioteca: "principal", estante: "principal-f2-c2" },
  { id: "demo-pride-prejudice", nombre: "Pride and Prejudice", autor: "Jane Austen", genero: "Romance",
    idioma: "Inglés", formato: "Tapa dura", biblioteca: "flotante", estante: "flotante-d3" },
  { id: "demo-frankenstein", nombre: "Frankenstein", autor: "Mary Shelley", genero: "Terror",
    idioma: "Inglés", formato: "Tapa blanda", biblioteca: "roble", estante: "roble-2" },
  { id: "demo-dracula", nombre: "Drácula", autor: "Bram Stoker", genero: "Terror",
    idioma: "Español", formato: "Tapa dura", biblioteca: "principal", estante: "principal-f4-c1" },
  { id: "demo-dorian-gray", nombre: "The Picture of Dorian Gray", autor: "Oscar Wilde", genero: "Novela",
    idioma: "Inglés", formato: "Bolsillo", biblioteca: "roble", estante: "roble-1" },
  { id: "demo-sombra-viento", nombre: "La sombra del viento", autor: "Carlos Ruiz Zafón", genero: "Misterio",
    idioma: "Español", formato: "Tapa blanda", biblioteca: "principal", estante: "principal-f5-c2" },
  { id: "demo-ciudad-perros", nombre: "La ciudad y los perros", autor: "Mario Vargas Llosa", genero: "Novela",
    idioma: "Español", formato: "Tapa blanda", biblioteca: "principal", estante: "principal-f2-c1" },
  { id: "demo-tregua", nombre: "La tregua", autor: "Mario Benedetti", genero: "Romance",
    idioma: "Español", formato: "Bolsillo", biblioteca: "principal", estante: "principal-f3-c2" },
  { id: "demo-tunel", nombre: "El túnel", autor: "Ernesto Sabato", genero: "Novela psicológica",
    idioma: "Español", formato: "Tapa dura", biblioteca: "flotante", estante: "flotante-d2" },
  { id: "demo-pedro-paramo", nombre: "Pedro Páramo", autor: "Juan Rulfo", genero: "Realismo mágico",
    idioma: "Español", formato: "Tapa blanda", biblioteca: "flotante", estante: "flotante-i3" },
  { id: "demo-morel", nombre: "La invención de Morel", autor: "Adolfo Bioy Casares", genero: "Ciencia ficción",
    idioma: "Español", formato: "Bolsillo", biblioteca: "principal", estante: "principal-f1-c2" },
  { id: "demo-harry-potter-1", nombre: "Harry Potter y la piedra filosofal", autor: "J. K. Rowling", genero: "Fantasía",
    idioma: "Español", formato: "Tapa dura", biblioteca: "flotante", estante: "flotante-i2" },
  { id: "demo-ender", nombre: "El juego de Ender", autor: "Orson Scott Card", genero: "Ciencia ficción",
    idioma: "Español", formato: "Tapa blanda", biblioteca: "flotante", estante: "flotante-i4" },
  { id: "demo-monte-cristo", nombre: "Le Comte de Monte-Cristo", autor: "Alexandre Dumas", genero: "Aventura",
    idioma: "Francés", formato: "Tapa dura", biblioteca: "principal", estante: "principal-f5-c3" },
  { id: "demo-etranger", nombre: "L'Étranger", autor: "Albert Camus", genero: "Novela filosófica",
    idioma: "Francés", formato: "Bolsillo", biblioteca: "flotante", estante: "flotante-d2" },
  { id: "demo-miserables", nombre: "Les Misérables", autor: "Victor Hugo", genero: "Novela histórica",
    idioma: "Francés", formato: "Tapa dura", biblioteca: "principal", estante: "principal-f3-c3" },
  { id: "demo-nome-rosa", nombre: "Il nome della rosa", autor: "Umberto Eco", genero: "Misterio",
    idioma: "Italiano", formato: "Tapa blanda", biblioteca: "principal", estante: "principal-f2-c1" },
  { id: "demo-verwandlung", nombre: "Die Verwandlung", autor: "Franz Kafka", genero: "Novela",
    idioma: "Alemán", formato: "Bolsillo", biblioteca: "principal", estante: "principal-f3-c2" },
  { id: "demo-alquimista", nombre: "O Alquimista", autor: "Paulo Coelho", genero: "Ficción",
    idioma: "Portugués", formato: "Tapa blanda", biblioteca: "principal", estante: "principal-f1-c1" },
  { id: "demo-brief-history", nombre: "A Brief History of Time", autor: "Stephen Hawking", genero: "Divulgación científica",
    idioma: "Inglés", formato: "Tapa dura", biblioteca: "roble", estante: "roble-1" },
  { id: "demo-sapiens", nombre: "Sapiens", autor: "Yuval Noah Harari", genero: "Historia",
    idioma: "Español", formato: "Tapa blanda", biblioteca: "flotante", estante: "flotante-i2" },
  { id: "demo-diario-ana-frank", nombre: "Diario de Ana Frank", autor: "Ana Frank", genero: "Diario",
    idioma: "Español", formato: "Tapa blanda", biblioteca: "flotante", estante: "flotante-d1" }
];

const libraryNames = {
  principal: 'Librería principal',
  roble: 'Librería de roble',
  flotante: 'Estantes flotantes'
};
const searchFields = ['nombre', 'autor', 'genero', 'idioma', 'formato'];
const readingStates = { sinLeer: 'Sin leer', leyendo: 'Leyendo', leido: 'Leído' };
const defaultReadingState = 'leido';

function normalizeSearch(value) {
  return String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

// Conservar ceros iniciales y el dígito de control X de los ISBN-10.
function cleanISBN(value) {
  return String(value ?? '').trim().toUpperCase().replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/^ISBN(?:[- ]?(?:10|13)(?=[\s:]))?\s*:?\s*/, '').replace(/[\s-]/g, '');
}

function check13(body) {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(body[i]) * (i % 2 ? 3 : 1);
  return String((10 - sum % 10) % 10);
}

function check10(body) {
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(body[i]) * (10 - i);
  return '0123456789X'[(11 - sum % 11) % 11];
}

// El mismo control para el teclado, la cámara y la escritura en IndexedDB.
function isbnError(code) {
  const invalid = 'El ISBN no es válido. Revisá los dígitos.';
  if (typeof code === 'string' && /^\d{9}[\dX]$/.test(code)) {
    return code === '0000000000' || check10(code) !== code[9] ? invalid : '';
  }
  if (typeof code !== 'string' || !/^\d{13}$/.test(code)) return 'Ingresá un ISBN de 10 o 13 caracteres. Solo el último del ISBN-10 puede ser X.';
  if (!/^97(8|9[1-9])/.test(code)) return 'Ese código no es un ISBN. Buscá el que empieza con 978 o 979.';
  return check13(code) === code[12] ? '' : invalid;
}

// Una sola clave para buscar y detectar duplicados. El ejemplar conserva el número impreso.
function isbnKey(value) {
  const code = cleanISBN(value);
  if (isbnError(code)) return '';
  if (code.length === 13) return code;
  const body = '978' + code.slice(0, 9);
  return body + check13(body);
}

function isbnVariants(code) {
  const key = isbnKey(code);
  if (!key) return [];
  if (!key.startsWith('978')) return [key];
  const body = key.slice(3, 12);
  return [key, body + check10(body)];
}

function bookLocation(book) {
  return {
    biblioteca: libraryNames[book.biblioteca],
    estante: shelfMaps[book.biblioteca].zones.find(zone => zone.id === book.estante).label
  };
}

// Una sola fila por ejemplar. La biblioteca y el estante forman parte de la
// misma escritura que sus datos, incluso si se edita y transfiere a la vez.
const catalog = (() => {
  let db;
  let books = [];
  let temporary = false;
  const source = 'libros';
  let sync;
  const byOrder = (a,b) => a.order - b.order || a.id.localeCompare(b.id);
  const original = new Map(initialBooks.map(book => [book.id, book]));

  // En una instalación anterior puede haber altas o ediciones privadas.
  // Se conservan en este navegador hasta que su dueño elija compartirlas.
  function restore(row) {
    const book = { estadoLectura: defaultReadingState, valoracion: 0, revision: 0, ...row };
    if (Object.hasOwn(book, 'base')) return book;
    const seed = original.get(book.id);
    book.base = seed ? 0 : null;
    book.localOnly = !seed || Object.keys(seed).some(key => book[key] !== seed[key]) ||
      !!book.isbn || !!book.nota || book.estadoLectura !== defaultReadingState || !!book.valoracion || !!book.pagina;
    return book;
  }

  function replace(next) {
    const before = new Map(books.map(book => [book.id, book]));
    const changed = next.filter(book => before.get(book.id)?.revision !== book.revision);
    books = next.sort(byOrder);
    if (changed.length) {
      window.dispatchEvent(new CustomEvent('catalog-change', {detail: changed.map(book => book.id)}));
    }
  }

  // Releer y escribir en la misma transacción evita pisar cambios de otra
  // pestaña mientras viajaba la petición. La red nunca bloquea IndexedDB.
  function transact(change) {
    if (temporary) {
      replace(change(books));
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const tx = db.transaction(source, 'readwrite');
      const store = tx.objectStore(source);
      const read = store.getAll();
      let next, failure;
      read.onsuccess = () => {
        try {
          const current = read.result.map(restore);
          const before = new Map(current.map(book => [book.id, book]));
          next = change(current);
          for (const book of next) {
            if (before.get(book.id) !== book) store.put(book);
          }
        } catch (error) {
          failure = error;
          tx.abort();
        }
      };
      tx.oncomplete = () => { replace(next); resolve(); };
      tx.onabort = () => reject(failure || new Error('No se pudo guardar. Revisá el espacio disponible.'));
    });
  }

  function load() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('mi-biblioteca', 2);
      request.onupgradeneeded = event => {
        const store = event.oldVersion === 0
          ? request.result.createObjectStore(source, { keyPath: 'id' })
          : request.transaction.objectStore(source);
        // En bases existentes agregamos sólo los 30 ejemplares nuevos.
        // Nunca reemplazamos un libro que ya haya sido editado o trasladado.
        initialBooks.forEach((book, order) => {
          if (event.oldVersion === 0) {
            store.add({ ...book, order, revision: 0 });
          } else if (event.oldVersion < 2 && order >= 5) {
            const existing = store.get(book.id);
            existing.onsuccess = () => {
              if (!existing.result) store.add({ ...book, order, revision: 0 });
            };
          }
        });
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        db = request.result;
        db.onversionchange = () => db.close();
        const read = db.transaction(source).objectStore(source).getAll();
        read.onsuccess = () => {
          books = read.result.map(restore).sort(byOrder);
          resolve();
        };
        read.onerror = () => reject(read.error);
      };
    });
  }

  // El catálogo local debe abrirse incluso si el navegador recibió una
  // versión incompleta de la página mientras se publicaba una actualización.
  function startSync() {
    const button = document.querySelector('#sync-button');
    if (!button || sync) return;
    if (typeof librarySync !== 'undefined') {
      sync = librarySync.connect(() => books, transact, temporary);
      sync.refresh();
      return;
    }
    button.dataset.state = 'offline';
    button.title = 'Solo en este navegador. Tocá para volver a conectar.';
    button.setAttribute('aria-label', button.title);
    let loading = false;
    const retry = () => {
      if (loading || sync || !navigator.onLine) return;
      loading = true;
      const script = document.createElement('script');
      script.src = 'sincronizacion.js?v=2&reintento=1';
      script.onload = script.onerror = () => {
        loading = false;
        script.remove();
        if (typeof librarySync !== 'undefined') {
          window.removeEventListener('online', retry);
          startSync();
        }
      };
      document.head.append(script);
    };
    window.addEventListener('online', retry);
    button.onclick = retry;
    setTimeout(retry, 2500);
  }

  const ready = load().catch(() => {
    // Si el navegador bloquea IndexedDB, dejar explícito el modo temporal.
    temporary = true;
    books = initialBooks.map((book, order) => restore({ ...book, order }));
  }).then(startSync);

  function search(query, filter = 'todo', { estadoLectura, valoracion } = {}) {
    const terms = normalizeSearch(query).split(/\s+/).filter(Boolean);
    const fields = searchFields.includes(filter) ? [filter] : searchFields;
    const code = filter === 'todo' && isbnKey(query);
    return books.filter(book => {
      if (estadoLectura != null && book.estadoLectura !== estadoLectura) return false;
      // El cero representa los ejemplares sin valorar. Sólo null o undefined quitan el filtro.
      if (valoracion != null && book.valoracion !== valoracion) return false;
      if (!terms.length) return true;
      if (code && book.isbn && isbnKey(book.isbn) === code) return true;
      const text = fields.map(field => normalizeSearch(book[field])).join(' ');
      return terms.every(term => text.includes(term));
    });
  }

  async function save(draft) {
    await ready;
    const creating = draft.id === undefined;
    const index = creating ? books.length : books.findIndex(book => book.id === draft.id);
    if (!creating && (index < 0 || books[index].revision !== draft.revision)) {
      throw new Error('El libro cambió. Volvé a abrir su ficha.');
    }
    if (!shelfMaps[draft.biblioteca]?.zones.some(zone => zone.id === draft.estante)) {
      throw new Error('Elegí un estante válido.');
    }
    // Cada ejemplar conserva su identidad incluso si comparte ISBN con otro.
    const updated = creating
      ? { id: crypto.randomUUID(), order: (books.at(-1)?.order ?? -1) + 1, revision: 0 }
      : { ...books[index], revision: draft.revision + 1 };
    updated.biblioteca = draft.biblioteca;
    updated.estante = draft.estante;
    if (draft.isbn) {
      const issue = isbnError(draft.isbn);
      if (issue) throw new Error(issue);
    }
    if (draft.isbn) updated.isbn = draft.isbn;
    else delete updated.isbn;
    // Los ejemplares anteriores siguen siendo válidos sin migrar la base.
    updated.estadoLectura = draft.estadoLectura ?? defaultReadingState;
    updated.valoracion = draft.valoracion ?? 0;
    if (!Object.hasOwn(readingStates, updated.estadoLectura)) {
      throw new Error('Elegí un estado de lectura.');
    }
    if (!Number.isInteger(updated.valoracion) || updated.valoracion < 0 || updated.valoracion > 5) {
      throw new Error('La valoración debe ser de 1 a 5 estrellas o quedar sin asignar.');
    }
    if (updated.estadoLectura === 'leyendo' && draft.pagina != null) {
      if (!Number.isSafeInteger(draft.pagina) || draft.pagina < 1) {
        throw new Error('Ingresá un número de página entero mayor que cero.');
      }
      updated.pagina = draft.pagina;
    } else {
      delete updated.pagina;
    }
    if (!draft.nombre?.trim()) throw new Error('Completá el nombre del libro.');
    for (const field of searchFields) updated[field] = draft[field]?.trim() || '';
    // La nota es parte del ejemplar y queda fuera del índice de búsqueda.
    if (Object.hasOwn(draft, 'nota')) updated.nota = draft.nota?.trim() || null;
    if (updated.nota && Array.from(updated.nota).length > 200) {
      throw new Error('La nota admite hasta 200 caracteres.');
    }
    if (temporary && (!navigator.onLine || !sync)) {
      throw new Error('Sin almacenamiento local ni conexión. Volvé a conectarte para guardar.');
    }
    await transact(rows => {
      const previous = rows.find(book => book.id === updated.id);
      if (!creating && previous?.revision !== draft.revision) {
        throw new Error('El libro cambió en otra pestaña. Volvé a abrir su ficha.');
      }
      if (previous?.conflict) {
        throw new Error('Hay dos versiones. Tocá la nube para elegir cuál conservar antes de editar.');
      }
      // Una confirmación de la nube puede haber llegado mientras se editaba.
      updated.base = previous?.base ?? null;
      updated.order = previous?.order ?? updated.order;
      updated.pending = true;
      delete updated.localOnly;
      delete updated.invalid;
      return creating ? [...rows, updated] : rows.map(book => book === previous ? updated : book);
    });
    sync?.refresh();
    return updated;
  }

  return {
    ready, search, save,
    byISBN(code, except) {
      const key = isbnKey(code);
      if (key) return books.find(book => book.id !== except && book.isbn && isbnKey(book.isbn) === key);
    },
    get temporary() { return temporary; },
    inZone: id => books.filter(book => book.estante === id)
  };
})();
