// Los cinco ejemplos sólo se cargan al crear la base en este navegador.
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
    idioma: 'Español', formato: 'Bolsillo', biblioteca: 'principal', estante: 'principal-f3-c3' }
];

const libraryNames = {
  principal: 'Librería principal',
  roble: 'Librería de roble',
  flotante: 'Estantes flotantes'
};
const searchFields = ['nombre', 'autor', 'genero', 'idioma', 'formato'];

function normalizeSearch(value) {
  return String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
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

  function load() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('mi-biblioteca', 1);
      request.onupgradeneeded = () => {
        const store = request.result.createObjectStore(source, { keyPath: 'id' });
        initialBooks.forEach((book, order) => store.add({ ...book, order, revision: 0 }));
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        db = request.result;
        db.onversionchange = () => db.close();
        const read = db.transaction(source).objectStore(source).getAll();
        read.onsuccess = () => {
          books = read.result.sort((a, b) => a.order - b.order);
          resolve();
        };
        read.onerror = () => reject(read.error);
      };
    });
  }

  const ready = load().catch(() => {
    // Si el navegador bloquea IndexedDB, dejar explícito el modo temporal.
    temporary = true;
    books = initialBooks.map((book, order) => ({ ...book, order, revision: 0 }));
  });

  function search(query, filter = 'todo') {
    const terms = normalizeSearch(query).split(/\s+/).filter(Boolean);
    const fields = searchFields.includes(filter) ? [filter] : searchFields;
    return books.filter(book => {
      const text = fields.map(field => normalizeSearch(book[field])).join(' ');
      return terms.every(term => text.includes(term));
    });
  }

  function write(book, revision) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(source, 'readwrite');
      const store = tx.objectStore(source);
      const previous = store.get(book.id);
      let conflict = false;
      previous.onsuccess = () => {
        // No sobrescribir una edición más reciente de otra pestaña.
        if (previous.result?.revision !== revision) {
          conflict = true;
          tx.abort();
          return;
        }
        store.put(book);
      };
      tx.oncomplete = resolve;
      tx.onabort = () => reject(new Error(conflict
        ? 'Este libro cambió en otra pestaña. Recargá la página antes de volver a editarlo.'
        : 'No se pudo guardar. Revisá el espacio disponible y volvé a intentar.'));
    });
  }

  async function save(draft) {
    await ready;
    const index = books.findIndex(book => book.id === draft.id);
    if (index < 0 || books[index].revision !== draft.revision) {
      throw new Error('El libro cambió. Volvé a abrir su ficha.');
    }
    if (!shelfMaps[draft.biblioteca]?.zones.some(zone => zone.id === draft.estante)) {
      throw new Error('Elegí un estante válido.');
    }
    const updated = { ...books[index], biblioteca: draft.biblioteca, estante: draft.estante,
      revision: draft.revision + 1 };
    for (const field of searchFields) {
      if (!draft[field]?.trim()) throw new Error('Completá todos los campos.');
      updated[field] = draft[field].trim();
    }
    if (!temporary) await write(updated, draft.revision);
    books[index] = updated;
    return updated;
  }

  return {
    ready, search, save,
    get temporary() { return temporary; },
    inZone: id => books.filter(book => book.estante === id)
  };
})();
