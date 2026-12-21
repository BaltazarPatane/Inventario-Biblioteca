// Las listas, la ficha y el editor comparten el mismo estado por ejemplar.
const reading = (() => {
  const form = document.querySelector('#book-editor form');
  const page = form.elements.pagina;
  const pageRow = form.querySelector('#reading-page');
  const stars = form.querySelector('.rating-stars');
  const clear = form.querySelector('.rating-clear');
  const star = document.querySelector('#reading-star').content.firstElementChild;
  const ratings = [];

  function starsLabel(score) {
    if (!score) return 'Sin valoración';
    return score === 1 ? '1 estrella' : score + ' estrellas';
  }

  for (let score = 1; score <= 5; score++) {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'valoracion';
    input.value = String(score);
    input.setAttribute('aria-label', starsLabel(score));
    label.append(input, star.cloneNode(true));
    stars.append(label);
    ratings.push(input);
  }

  function values() {
    return {
      estadoLectura: form.elements.estadoLectura.value,
      pagina: page.disabled || !page.value ? null : Number(page.value),
      valoracion: Number(form.elements.valoracion.value)
    };
  }

  function update() {
    pageRow.hidden = page.disabled = form.elements.estadoLectura.value !== 'leyendo';
    const { pagina, valoracion } = values();
    const invalid = pagina !== null && (!/^\d+$/.test(page.value) || !Number.isSafeInteger(pagina) || pagina < 1);
    page.setCustomValidity(invalid ? 'Ingresá un número de página entero mayor que cero.' : '');
    clear.hidden = !valoracion;
    ratings.forEach((input, index) => input.parentElement.classList.toggle('filled', index < valoracion));
  }

  function fill(book) {
    form.elements.estadoLectura.value = book.estadoLectura ?? defaultReadingState;
    page.value = book.pagina ?? '';
    ratings.forEach(input => { input.checked = Number(input.value) === book.valoracion; });
    update();
  }

  function changed(book) {
    const { estadoLectura, pagina, valoracion } = values();
    return estadoLectura !== (book.estadoLectura ?? defaultReadingState) ||
      pagina !== (book.pagina ?? null) || valoracion !== (book.valoracion ?? 0);
  }

  clear.addEventListener('click', () => {
    ratings.forEach(input => { input.checked = false; });
    ratings[0].dispatchEvent(new Event('input', { bubbles: true }));
    ratings[0].focus({ preventScroll: true });
  });

  function describe(book, target, compact = false) {
    const state = book.estadoLectura ?? defaultReadingState;
    const score = book.valoracion ?? 0;
    const label = readingStates[state] +
      (state === 'leyendo' && book.pagina ? ' (pág. ' + book.pagina + ')' : '');
    target.textContent = label;
    if (!compact || score) {
      const group = document.createElement('span');
      group.className = 'reading-score';
      group.setAttribute('role', 'img');
      group.setAttribute('aria-label', starsLabel(score));
      for (let i = 0; i < 5; i++) {
        const icon = star.cloneNode(true);
        if (i < score) icon.classList.add('filled');
        group.append(icon);
      }
      target.append(group);
    }
    return label + ', ' + starsLabel(score);
  }

  return { values, update, fill, changed, describe };
})();
