// OCR local. El tamaño, la posición y el texto de cada renglón son pistas,
// no una identificación de la edición. La ficha queda siempre editable.
const coverReader = (() => {
  const nextToTitle = /^(?:el|la|los|las|un|una|en|de|del|por|con|sin|y|o|para|a|al|the|of|and|in|le|les|du|des|et|il|di|da|do|der|die|das)\b/;
  const credit = /^(?:edito(?:rial|ra)|ediciones|edicion|coleccion|isbn|premio|prologo|traduccion|ilustraciones|traducido|editor|best seller|bestseller)\b|^(?:una novela|novela|relatos|poesia|cuentos)$/;
  const imprint = /^(?:planeta|planeta deagostini|planeta de agostini|penguin(?: random house| books| clasicos)?|debolsillo|de bolsillo|alfaguara|anagrama|sudamericana|booket|seix barral|minotauro|espasa|tusquets|austral|catedra|em[e]?ce|alianza editorial|pocket books|random house)$/;

  // Usar solo indicios del título. Un nombre propio o un número no bastan.
  function language(title) {
    const words = title.toLocaleLowerCase().match(/\p{L}+/gu) || [];
    if (words.length < 2) return '';
    const markers = [
      ['Español', /^(?:el|los|las|una|del|al|por|para|sin|con|que|en|y|años|año|español|cuentos|rey|muerte|amor|mundo|vida|libro|noche|tiempo|hombre|mujer|historia)$/],
      ['Inglés', /^(?:the|of|and|an|with|from|to|for|is|his|her|my|your|english)$/],
      ['Francés', /^(?:le|les|du|des|une|et|aux|sur|dans|avec|français|petit|petite)$/],
      ['Italiano', /^(?:il|lo|gli|della|delle|dello|degli|di|italiano)$/],
      ['Portugués', /^(?:os|dos|uma|não|àquela|português|são|coração)$/],
      ['Alemán', /^(?:der|die|das|den|dem|ein|eine|und|über|deutsch)$/]
    ];
    if (/^[¿¡]/.test(title) || words.some(w => w.includes('ñ'))) return 'Español';
    const matches = markers.filter(([, test]) => words.some(w => test.test(w)));
    if (matches.length === 1) return matches[0][0];
    if (!matches.length && words.includes('la') && words.includes('de') && /[áíóú]/i.test(title)) return 'Español';
    return '';
  }

  function lines(tsv) {
    const rows = [];
    let row;
    for (const line of tsv.split('\n')) {
      const [level, , , , , , x, y, w, h, confidence, text] = line.split('\t');
      if (level === '4') {
        row = {x:+x, y:+y, w:+w, h:+h, words:[]};
        rows.push(row);
      } else if (level === '5' && row && text?.trim()) {
        row.words.push({text:text.trim(), confidence:+confidence});
      }
    }
    return rows.filter(r => r.words.length).map(r => {
      const text = r.words.map(word => word.text).join(' ').replace(/\s+([,.!?])/g, '$1');
      const confidence = r.words.reduce((sum, word) => sum + word.confidence, 0) / r.words.length;
      return {...r, text, key:normalizeSearch(text), confidence};
    }).sort((a,b) => a.y - b.y);
  }

  function printedISBN(tsv) {
    const ids = new Map();
    for (const {text} of lines(tsv)) {
      const row = text.toUpperCase().replace(/ISBN\s*[-–]?\s*(?:10|13)\s*:/g, 'ISBN ');
      for (const [match] of row.matchAll(/\b\d(?:[\s\u2010-\u2015-]*[\dX]){9,}\b/g)) {
        const id = cleanISBN(match);
        const key = isbnKey(id);
        if (key) ids.set(key, id);
      }
    }
    // Nunca elegir a ciegas entre varios ISBN impresos juntos.
    return ids.size > 1 ? null : ids.values().next().value || '';
  }

  function parse(tsv, height) {
    const candidates = lines(tsv).filter(row => {
      if (row.confidence < 42 || row.h < Math.max(10, height * .012) || row.h > height * .48) return false;
      if (!row.key || credit.test(row.key) || imprint.test(row.key)) return false;
      const letters = row.key.replace(/\s/g, '').length;
      return (letters >= 2 || /^[ayio]$/.test(row.key)) && letters >= row.text.length * .52;
    });
    if (!candidates.length) return null;

    // Agrupar títulos partidos en varios renglones, sin unir bloques alejados.
    const groups = [];
    for (const row of candidates) {
      const prev = groups.at(-1);
      const size = prev && Math.max(row.h, prev.h);
      const gap = prev && row.y - prev.bottom;
      const related = prev && (nextToTitle.test(row.key) || /^(?:el|la|las|los|the|un|una|le|les)$/.test(prev.key)
        || /(?:\bde|\bdel|\bla|\blos|\by|\bof|\bthe|\band)$/.test(prev.key));
      if (prev && gap > -size * .22 && gap < size * (related ? 1.25 : .65)
          && Math.min(row.h, prev.h) >= size * (related ? .49 : .78)
          && (related || candidates.length > 2 && !nextToTitle.test(row.key))) {
        prev.text += ' ' + row.text;
        prev.key += ' ' + row.key;
        prev.h = size;
        prev.bottom = row.y + row.h;
        prev.multi = true;
      } else groups.push({...row, bottom:row.y + row.h});
    }
    const score = r => r.h * (.6 + r.confidence / 250) * (r.multi ? 1.35 : 1)
      * (nextToTitle.test(r.key) || /\d/.test(r.key) ? 1.5 : 1);
    groups.sort((a,b) => score(b) - score(a));
    const title = groups[0];
    if (title.key.length < 2) return null;
    const author = groups.slice(1).filter(r => r.h >= title.h * .22 && r.confidence >= 51
      && !nextToTitle.test(r.key) && !/\d/.test(r.text) && !/[!?“”«»]/.test(r.text)
      && r.key.length >= 3 && r.key.split(' ').length <= 6 && r.key !== title.key)
      .sort((a,b) => b.h * (b.words.length > 1 ? 1.35 : 1) - a.h * (a.words.length > 1 ? 1.35 : 1))[0];
    return {nombre:title.text, autor:author?.text || '', idioma:language(title.text)};
  }

  function read(canvas, signal) {
    return new Promise((resolve, reject) => {
      if (signal.aborted) return reject(new Error('cancel'));
      const worker = new Worker('./lector/ocr/leer.js?v=1');
      const cancel = () => finish(null, 'cancel');
      const timeout = setTimeout(() => finish(null, 'timeout'), 45000);
      function finish(value, error) {
        clearTimeout(timeout);
        signal.removeEventListener('abort', cancel);
        worker.terminate();
        if (error) reject(new Error(error));
        else resolve(value);
      }
      signal.addEventListener('abort', cancel, {once:true});
      worker.onmessage = ({data}) => finish(data.tsv, data.error && 'ocr');
      worker.onerror = () => finish(null, 'ocr');
      canvas.toBlob(blob => {
        if (signal.aborted) return;
        if (!blob) finish(null, 'image');
        else worker.postMessage(blob);
      }, 'image/png');
    });
  }

  return { read, parse, printedISBN, language };
})();
