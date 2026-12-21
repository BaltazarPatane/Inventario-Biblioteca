// Catálogo de demostración. Las ediciones y ubicaciones son ejemplos,
// no un relevamiento de los ejemplares reales de la biblioteca.
// Cada libro referencia el identificador estable de un espacio de guardado.
const demoBooks = [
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

function findDemoBooks(query, filter = 'todo') {
  const terms = normalizeSearch(query).split(/\s+/).filter(Boolean);
  const fields = searchFields.includes(filter) ? [filter] : searchFields;
  return demoBooks.filter(book => {
    const text = fields.map(field => normalizeSearch(book[field])).join(' ');
    return terms.every(term => text.includes(term));
  });
}

function bookLocation(book) {
  return {
    biblioteca: libraryNames[book.biblioteca],
    estante: shelfMaps[book.biblioteca].zones.find(zone => zone.id === book.estante).label
  };
}
