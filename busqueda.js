// El buscador y el estante comparten la misma fila de libro.
function bookRow(book, onSelect, editing = false) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'book-result';
  button.dataset.book = book.id;
  const info = document.createElement('span');
  info.className = 'book-result-info';
  const name = document.createElement('strong');
  name.textContent = book.nombre;
  const author = document.createElement('span');
  author.textContent = book.autor;
  const tags = document.createElement('small');
  tags.textContent = [book.genero, book.idioma, book.formato].filter(Boolean).join(' · ');
  author.hidden = !author.textContent;
  tags.hidden = !tags.textContent;
  info.append(name, author, tags);
  const line = document.createElement('span');
  line.className = 'reading-details';
  const details = reading.describe(book, line, true);
  info.append(line);
  button.append(info);
  if (!editing) {
    const where = document.createElement('span');
    where.className = 'book-result-location';
    where.textContent = libraryNames[book.biblioteca];
    button.append(where);
  } else {
    button.setAttribute('aria-label', 'Editar ' + book.nombre + (book.autor ? ', de ' + book.autor : '') + '. ' + details);
    button.setAttribute('aria-haspopup', 'dialog');
  }
  const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', editing
    ? 'm4 15 12-12a2.8 2.8 0 0 1 4 4L8 19l-5 1 1-5ZM14 5l4 4M13 21h8'
    : 'm9 5 7 7-7 7');
  icon.append(path);
  button.append(icon);
  button.addEventListener('click', () => onSelect(book));
  return button;
}

(() => {
  const library = document.querySelector('.library');
  const stage = library.querySelector('.stage');
  const root = library.querySelector('.search-root');
  const pill = root.querySelector('.search-pill');
  const trigger = root.querySelector('.search');
  const input = root.querySelector('.search-input');
  const dismiss = root.querySelector('.search-dismiss');
  const drawer = root.querySelector('.search-drawer');
  const group = root.querySelector('.search-filters');
  const slider = root.querySelector('.filter-slider');
  const chips = [...group.querySelectorAll('.filter-chip')];
  const veil = library.querySelector('.search-veil');
  const resultsList = root.querySelector('.results-list');
  const status = root.querySelector('.results-status');
  const clearFilters = root.querySelector('.filters-clear');
  const choices = root.querySelector('.filter-choices');
  const toggles = [...root.querySelectorAll('.filter-toggle')];
  const stateGroup = root.querySelector('#filter-state');
  const ratingGroup = root.querySelector('#filter-rating');
  const filters = { estadoLectura: null, valoracion: null };
  let expandedFilter = null;
  let activeChip = chips[0];
  let isOpen = false;

  function addChoice(container, value, label, isRating = false) {
    const button = document.createElement('button');
    button.type = 'button';
    button.value = value;
    button.setAttribute('aria-pressed', 'false');
    button.textContent = isRating ? String(value) : label;
    if (isRating) {
      button.setAttribute('aria-label', label);
      button.append(document.querySelector('#reading-star').content.cloneNode(true));
    }
    container.append(button);
  }

  for (const [value, label] of Object.entries(readingStates)) addChoice(stateGroup, value, label);
  for (let n = 1; n <= 5; n++) addChoice(ratingGroup, n, n === 1 ? '1 estrella' : n + ' estrellas', true);

  function expandFilter(toggle) {
    expandedFilter = toggle;
    choices.inert = !toggle;
    for (const button of toggles) {
      button.setAttribute('aria-expanded', String(button === toggle));
    }
    // Dejar el contenido visible durante la animación de cierre.
    if (toggle) {
      stateGroup.hidden = toggle.getAttribute('aria-controls') !== stateGroup.id;
      ratingGroup.hidden = !stateGroup.hidden;
    }
  }

  function choose(group, button) {
    const value = button.value;
    const active = value !== '';
    if (group === stateGroup) filters.estadoLectura = active ? value : null;
    else filters.valoracion = active ? Number(value) : null;
    const toggle = toggles.find(item => item.getAttribute('aria-controls') === group.id);
    const title = group.getAttribute('aria-label');
    const label = button.getAttribute('aria-label') || button.textContent;
    toggle.classList.toggle('filtered', active);
    toggle.querySelector('span').textContent = active ? label : title;
    toggle.setAttribute('aria-label', active ? title + ', ' + label : title);
    for (const option of group.children) {
      option.setAttribute('aria-pressed', String(option === button));
    }
  }

  toggles.forEach(toggle => {
    toggle.addEventListener('click', event => {
      expandFilter(expandedFilter === toggle ? null : toggle);
      if (expandedFilter && !event.detail) {
        choices.querySelector('[role=group]:not([hidden]) [aria-pressed=true]').focus();
      }
    });
  });
  choices.addEventListener('click', event => {
    const option = event.target.closest('button');
    if (!option || !expandedFilter) return;
    choose(option.parentElement, option);
    expandedFilter.focus({ preventScroll: true });
    expandFilter(null);
    renderResults();
  });
  choices.addEventListener('keydown', event => {
    const option = event.target.closest('button');
    if (!option || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const options = [...option.parentElement.children];
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1 :
      (options.indexOf(option) + (event.key === 'ArrowRight' ? 1 : -1) + options.length) % options.length;
    options[next].focus();
  });
  clearFilters.addEventListener('click', () => {
    choose(stateGroup, stateGroup.firstElementChild);
    choose(ratingGroup, ratingGroup.firstElementChild);
    selectChip(chips[0]);
    chips[0].focus({ preventScroll: true });
  });

  function placeSlider() {
    // Medidas del layout, no los rectángulos animados de los botones.
    // Así la pastilla sigue el filtro también al girar el teléfono.
    slider.style.setProperty('--slider-x', activeChip.offsetLeft + 'px');
    slider.style.setProperty('--slider-y', activeChip.offsetTop + 'px');
    slider.style.setProperty('--slider-width', activeChip.offsetWidth + 'px');
    slider.style.setProperty('--slider-height', activeChip.offsetHeight + 'px');
  }

  function updateDismiss() {
    dismiss.setAttribute('aria-label', input.value ? 'Limpiar búsqueda' : 'Cerrar búsqueda');
  }

  function renderResults() {
    const books = catalog.search(input.value, activeChip.dataset.filter, filters);
    clearFilters.hidden = activeChip === chips[0] && filters.estadoLectura == null && filters.valoracion == null;
    const fragment = document.createDocumentFragment();
    status.textContent = books.length ? `${books.length} ${books.length === 1 ? 'libro' : 'libros'}` : 'No se encontraron libros';
    books.forEach(book => {
      fragment.append(bookRow(book, () => {
        closeSearch(false);
        locateBook(book);
      }));
    });
    resultsList.replaceChildren(fragment);
    resultsList.scrollTop = 0;
  }

  function fitResults() {
    const viewport = window.visualViewport;
    root.style.setProperty('--visible-bottom', (viewport
      ? Math.min(library.clientHeight, viewport.height + viewport.offsetTop - library.getBoundingClientRect().top)
      : library.clientHeight) + 'px');
  }

  function selectChip(chip) {
    expandFilter(null);
    activeChip = chip;
    chips.forEach(button => button.setAttribute('aria-pressed', String(button === chip)));
    placeSlider();
    renderResults();
  }

  function openSearch() {
    if (library.matches('.expanded, .routing, .transferring')) return;
    if (isOpen) {
      input.focus({ preventScroll: true });
      return;
    }
    isOpen = true;
    drawer.querySelector('.search-drawer-inner').scrollTop = 0;
    renderResults();
    fitResults();
    placeSlider();
    library.classList.add('searching');
    root.classList.add('is-open');
    trigger.setAttribute('aria-expanded', 'true');
    input.inert = false;
    dismiss.inert = false;
    drawer.inert = false;
    stage.inert = true;
    // En iOS el foco debe ocurrir en el mismo gesto para invocar el teclado.
    input.focus({ preventScroll: true });
    updateDismiss();
  }

  function closeSearch(restoreFocus = true) {
    if (!isOpen) return;
    isOpen = false;
    expandFilter(null);
    root.classList.remove('is-open');
    library.classList.remove('searching');
    trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus) trigger.focus({ preventScroll: true });
    else document.activeElement?.blur();
    input.inert = true;
    dismiss.inert = true;
    drawer.inert = true;
    stage.inert = false;
  }

  trigger.addEventListener('click', openSearch);
  pill.addEventListener('click', event => {
    if (!isOpen && event.target === pill) openSearch();
  });
  dismiss.addEventListener('click', () => {
    if (input.value) {
      input.value = '';
      updateDismiss();
      renderResults();
      input.focus({ preventScroll: true });
    } else closeSearch();
  });
  veil.addEventListener('click', () => closeSearch());
  input.addEventListener('focus', () => expandFilter(null));
  input.addEventListener('input', () => { updateDismiss(); renderResults(); });
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === 'ArrowDown') {
      event.preventDefault();
      resultsList.querySelector('.book-result')?.focus({ preventScroll: true });
    }
  });
  chips.forEach(chip => {
    // No ocultar el teclado al alternar filtros con el campo enfocado.
    chip.addEventListener('pointerdown', event => {
      if (document.activeElement === input && event.isPrimary && event.button === 0) {
        event.preventDefault();
      }
    });
    chip.addEventListener('click', () => selectChip(chip));
    chip.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const index = chips.indexOf(chip);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? chips.length - 1 :
        (index + (event.key === 'ArrowRight' ? 1 : -1) + chips.length) % chips.length;
      chips[next].focus({ preventScroll: true });
      selectChip(chips[next]);
    });
  });
  root.addEventListener('keydown', event => {
    if (isOpen && event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (expandedFilter) {
        expandedFilter.focus({ preventScroll: true });
        expandFilter(null);
        return;
      }
      closeSearch();
    }
  });
  // Si el usuario salió del buscador con el teclado, Escape también lo cierra.
  document.addEventListener('keydown', event => {
    if (isOpen && event.key === 'Escape') {
      event.preventDefault();
      closeSearch();
    }
  });
  new ResizeObserver(placeSlider).observe(group);
  new ResizeObserver(fitResults).observe(library);
  window.visualViewport?.addEventListener('resize', fitResults);
  window.visualViewport?.addEventListener('scroll', fitResults);
  placeSlider();
  fitResults();
  catalog.ready.then(renderResults);
  window.addEventListener('catalog-change', () => {
    const scroll = resultsList.scrollTop;
    renderResults();
    resultsList.scrollTop = scroll;
  });
})();
