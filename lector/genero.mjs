export const normalizar = value => String(value ?? '').normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// Las materias explícitas del catálogo tienen prioridad sobre una inferencia.
const materias = [
  [/\b(realismo magico|magic(?:al)? realism)\b/, 'Realismo mágico'],
  [/\b(ciencia ficcion|science fiction)\b/, 'Ciencia ficción'],
  [/\b(distopi\w*|dystopi\w*)\b/, 'Distopía'],
  [/\b(fantasia|fantasy|fantastic fiction)\b/, 'Fantasía'],
  [/\b(terror|horror)\b/, 'Terror'],
  [/\b(novela historica|historical fiction)\b/, 'Novela histórica'],
  [/\b(misterio|policial|mystery|detective stories|crime fiction)\b/, 'Misterio'],
  [/\b(suspenso|thrillers?)\b/, 'Suspenso'],
  [/\b(cuentos|short stories)\b/, 'Cuentos'],
  [/\b(poesia|poetry|poems)\b/, 'Poesía'],
  [/\b(historietas?|comics?|graphic novels?)\b/, 'Cómic'],
  [/\b(literatura infantil|children s (stories|fiction|literature)|juvenile fiction)\b/, 'Literatura infantil'],
  [/\b(novela juvenil|literatura juvenil|young adult fiction)\b/, 'Literatura juvenil'],
  [/\b(aventuras?|adventure stories)\b/, 'Aventura'],
  [/\b(romance|novela romantica|love stories)\b/, 'Romance'],
  [/\b(autobiograf\w*|autobiograph\w*|memoirs)\b/, 'Autobiografía'],
  [/\b(biograf\w*|biograph\w*)\b/, 'Biografía'],
  [/\b(ensayos?|essays?)\b/, 'Ensayo'],
  [/\b(tragedia|tragedy|tragedies)\b/, 'Tragedia'],
  [/\b(teatro|drama|plays)\b/, 'Teatro'],
  [/\b(divulgacion cientifica|popular science)\b/, 'Divulgación científica'],
  [/^(historia|history)$/, 'Historia'],
  [/^(filosofia|philosophy)$/, 'Filosofía'],
  [/\b(no ficcion|non fiction|nonfiction)\b/, 'No ficción'],
  [/\b(novels?|novelas?)\b/, 'Novela'],
  [/\b(fiction|ficcion)\b/, 'Ficción']
];
const genericos = new Set(['Ficción', 'Novela', 'No ficción']);
export const generoEspecifico = genero => !!genero && !genericos.has(genero);

// Clasificador multinomial de Bayes, entrenado con ejemplos cortos de materias
// y sinopsis. Con poca evidencia deja el género para revisión manual.
const ejemplos = {
  'Ciencia ficción': [
    'naves espaciales planetas colonias extraterrestres exploración espacial',
    'spacecraft spaceflight alien planets interstellar space colony',
    'tecnología futurista inteligencia artificial robots viajes interestelares'
  ],
  'Fantasía': [
    'magia hechizos magos dragones reinos criaturas mitológicas',
    'magic spells wizards dragons enchanted kingdoms mythical creatures',
    'hechicería profecía reinos élficos criaturas fantásticas'
  ],
  'Misterio': [
    'detective investiga asesinato crimen sospechosos pistas enigma',
    'detective investigates murder crime suspects clues investigation',
    'investigación criminal asesinatos detective pruebas culpable'
  ],
  'Terror': [
    'vampiros fantasmas posesiones sobrenaturales pesadillas monstruos',
    'vampires ghosts haunted nightmares monsters possession',
    'apariciones macabras demonios horror psicológico'
  ],
  'Distopía': [
    'sociedad totalitaria vigilancia censura régimen opresivo propaganda',
    'dystopian totalitarian government surveillance censorship oppressive regime',
    'estado autoritario control social vigilancia totalitaria'
  ],
  'Romance': [
    'enamorados relación sentimental pareja amor prohibido reconciliación',
    'falling in love romantic relationship forbidden love couple',
    'enamoramiento pareja pasión matrimonio relación sentimental'
  ],
  'Biografía': [
    'trayectoria vital infancia carrera vida obra retrato biográfico',
    'life career childhood adulthood biography portrait legacy',
    'testimonios trayectoria vida retrato personal legado'
  ],
  'Divulgación científica': [
    'explicación científica universo física astronomía ciencia experimentos',
    'science explained astronomy physics universe scientific discoveries',
    'descubrimientos científicos cosmología teorías experimentos'
  ]
};

const stop = new Set('about como con del desde entre for las los para por que sobre the una uno and este esta with sus their'.split(' '));
const tokens = value => normalizar(value).split(' ').filter(word => word.length >= 3 && !stop.has(word));
const clases = Object.entries(ejemplos).map(([genero, textos]) => {
  const palabras = tokens(textos.join(' '));
  const frecuencias = new Map();
  for (const palabra of palabras) frecuencias.set(palabra, (frecuencias.get(palabra) || 0) + 1);
  return {genero, frecuencias, total: palabras.length};
});
const vocabulario = new Set(clases.flatMap(clase => [...clase.frecuencias.keys()]));

function inferir(texto) {
  const palabras = [...new Set(tokens(texto))].filter(palabra => vocabulario.has(palabra));
  if (palabras.length < 2) return '';
  const resultados = clases.map(clase => {
    let evidencia = 0;
    let puntaje = 0;
    for (const palabra of palabras) {
      const frecuencia = clase.frecuencias.get(palabra) || 0;
      if (frecuencia) evidencia++;
      puntaje += Math.log((frecuencia + 0.5) / (clase.total + 0.5 * vocabulario.size));
    }
    return {...clase, evidencia, puntaje};
  }).sort((a, b) => b.puntaje - a.puntaje);
  const [primero, segundo] = resultados;
  return primero.evidencia >= 2 && primero.puntaje - segundo.puntaje >= 1.4 ? primero.genero : '';
}

export function elegirGenero(etiquetas, descripcion = '') {
  const temas = etiquetas.map(value => typeof value === 'string' ? value : value?.name || '');
  const claves = temas.map(normalizar);
  // Una colección puede tener cuentos de distintos géneros. Una etiqueta
  // explícita sobre su forma vale más que un tema de un solo relato.
  if (claves.some(x => x === 'short stories' || x === 'cuentos')) return 'Cuentos';
  const coincidencias = materias.filter(([patron]) => claves.some(tema => patron.test(tema)));
  const especifico = coincidencias.find(([, etiqueta]) => !genericos.has(etiqueta))?.[1];
  if (especifico) return especifico;
  const amplio = coincidencias[0]?.[1] || '';
  return inferir(temas.join(' ') + ' ' + descripcion) || amplio;
}
