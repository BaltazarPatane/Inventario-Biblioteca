// La ficha se dibuja en coordenadas de pantalla y el enlace apunta al
// polígono real del estante, incluso al rotar o redimensionar la pantalla.
(() => {
  const library = document.querySelector('.library');
  const layer = library.querySelector('.locator-layer');
  const card = layer.querySelector('.locator-card');
  const wire = layer.querySelector('.locator-wire');
  const path = wire.querySelector('.locator-path');
  const ring = wire.querySelector('.locator-ring');
  const dot = wire.querySelector('.locator-dot');
  const title = card.querySelector('#locator-title');
  const label = card.querySelector('.section-label');
  const list = card.querySelector('.section-list');
  const add = card.querySelector('.section-add');
  const summary = card.querySelector('.book-summary');
  const readingButton = summary.querySelector('.reading-summary');
  const noteButton = summary.querySelector('.locator-note');
  const dismiss = card.querySelector('.locator-dismiss');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let current = null;
  let revealTimer = 0;
  let layoutFrame = 0;
  let followUntil = 0;

  const clamp = (value, min, max) => Math.max(min, Math.min(Math.max(min, max), value));

  // Rectángulo reservado al mueble y rectángulo independiente para la ficha.
  function layout() {
    if (!current) return;
    const { shelf, zone } = current;
    const w = library.clientWidth;
    const h = library.clientHeight;
    const origin = library.getBoundingClientRect();
    const headerBottom = library.querySelector('header').getBoundingClientRect().bottom - origin.top;
    const top = Math.max(12, headerBottom + 12);
    const pad = clamp(w * .028, 14, 40);
    const side = w >= 860 || (w >= 560 && w > h);
    const safe = getComputedStyle(layer);
    const safeLeft = parseFloat(safe.paddingLeft) || 0;
    const safeRight = parseFloat(safe.paddingRight) || 0;
    const safeBottom = parseFloat(safe.paddingBottom) || 0;
    const leftPad = Math.max(pad, safeLeft + 8);
    const rightPad = Math.max(pad, safeRight + 8);
    const bottomPad = Math.max(14, safeBottom + 8);

    // La ficha queda del lado más cercano a la zona elegida.
    const bbox = zone.getBBox();
    const right = bbox.x + bbox.width / 2 >= zone.ownerSVGElement.viewBox.baseVal.width / 2;
    const cardWidth = side
      ? (current.listing ? clamp(w * .32, 242, 362) : clamp(w * .265, 225, 304))
      : Math.min(420, w - leftPad - rightPad);
    card.style.width = cardWidth + 'px';
    card.style.maxHeight = (side ? h - top - bottomPad :
      Math.min(h - top - bottomPad - 100, Math.max(180, h * (current.listing ? .42 : .5)))) + 'px';
    const cardHeight = card.offsetHeight;
    const cardLeft = side ? (right ? w - rightPad - cardWidth : leftPad) :
      clamp((w - cardWidth) / 2, leftPad, w - rightPad - cardWidth);
    const bottomY = h - bottomPad - cardHeight;
    const gap = side ? 26 : 23;
    const area = side
      ? { left: right ? leftPad : cardLeft + cardWidth + gap,
          right: right ? cardLeft - gap : w - rightPad, top, bottom: h - bottomPad }
      : { left: leftPad, right: w - rightPad, top, bottom: bottomY - gap };

    const baseZoom = parseFloat(shelf.style.getPropertyValue('--zoom')) || 1;
    const zoom = Math.max(.12, Math.min(baseZoom,
      (area.right - area.left) / (shelf.offsetWidth * 1.035),
      (area.bottom - area.top) / (shelf.offsetHeight * 1.035)));
    const halfW = shelf.offsetWidth * zoom * .5175;
    const halfH = shelf.offsetHeight * zoom * .5175;
    const centerX = clamp(w / 2, area.left + halfW, area.right - halfW);
    const centerY = clamp(h / 2, area.top + halfH, area.bottom - halfH);

    current.geometry = { origin, w, h, side, right, top, bottomY, cardLeft, cardWidth, cardHeight };
    library.style.setProperty('--locator-x', (centerX - w / 2) + 'px');
    library.style.setProperty('--locator-y', (centerY - h / 2) + 'px');
    shelf.style.setProperty('--locator-zoom', zoom);
    card.style.left = cardLeft + 'px';
    wire.setAttribute('viewBox', `0 0 ${w} ${h}`);
    followAnimation();
  }

  function updateConnection() {
    if (!current?.geometry) return;
    const { zone } = current;
    const { side, right, top, bottomY, cardLeft, cardWidth, cardHeight } = current.geometry;
    const origin = library.getBoundingClientRect();
    const rect = zone.getBoundingClientRect();
    // La diana se sitúa en el interior de la sección resaltada.
    const x = rect.left - origin.left + rect.width / 2;
    const y = rect.top - origin.top + rect.height / 2;
    const cardTop = side ? clamp(y - cardHeight * .45, top, bottomY) : bottomY;
    card.style.top = cardTop + 'px';
    let endX, endY, d;
    if (side) {
      endX = right ? cardLeft : cardLeft + cardWidth;
      endY = clamp(y, cardTop + 22, cardTop + cardHeight - 22);
      const bend = (endX - x) * .58;
      d = `M ${x} ${y} C ${x + bend} ${y}, ${endX - bend * .55} ${endY}, ${endX} ${endY}`;
    } else {
      endX = clamp(x, cardLeft + 22, cardLeft + cardWidth - 22);
      endY = cardTop;
      const bend = (endY - y) * .55;
      d = `M ${x} ${y} C ${x} ${y + bend}, ${endX} ${endY - bend * .5}, ${endX} ${endY}`;
    }
    path.setAttribute('d', d);
    [ring, dot].forEach(point => {
      point.setAttribute('cx', x);
      point.setAttribute('cy', y);
    });
  }

  function followAnimation(duration = 860) {
    followUntil = Math.max(followUntil, performance.now() + (motion.matches ? 0 : duration));
    if (layoutFrame) return;
    function tick(now) {
      layoutFrame = 0;
      if (!current) return;
      updateConnection();
      if (now < followUntil) layoutFrame = requestAnimationFrame(tick);
    }
    layoutFrame = requestAnimationFrame(tick);
  }

  function reveal() {
    if (!current || layer.classList.contains('visible')) return;
    updateConnection();
    layer.classList.add('visible');
    card.inert = false;
    const highlighted = list.querySelector('.highlighted');
    if (current.listing && highlighted) {
      list.scrollTop = highlighted.offsetTop - (list.clientHeight - highlighted.offsetHeight) / 2;
      highlighted.focus({ preventScroll: true });
    } else title.focus({ preventScroll: true });
    // Un navegador puede arrancar la transición CSS después del temporizador
    // JS. Continuamos siguiendo la geometría real tras mostrar la ficha.
    followAnimation(1000);
  }

  function onTransform(event) {
    if (!current || event.propertyName !== 'transform') return;
    if (event.target !== current.shelf.querySelector('.model') &&
        !event.target.classList.contains('shelves')) return;
    updateConnection();
    followAnimation(event.type === 'transitionend' ? 160 : 900);
    // El último cuadro de la transición debe recalcularse, no estimarse.
    if (event.type === 'transitionend' && event.target === current.shelf.querySelector('.model')) {
      reveal();
    }
  }

  function show(book, zone, shelf) {
    const refreshing = current?.zone === zone && !current.listing;
    if (!refreshing) hide();
    const location = bookLocation(book);
    title.textContent = book.nombre;
    card.querySelector('.locator-author').textContent = book.autor;
    card.querySelectorAll('[data-meta]').forEach(item => { item.textContent = book[item.dataset.meta] || '—'; });
    card.querySelector('.locator-library').textContent = location.biblioteca;
    card.querySelector('.locator-shelf').textContent = location.estante;
    const description = reading.describe(book, readingButton.querySelector('.reading-details'));
    readingButton.setAttribute('aria-label', 'Editar lectura, valoración y nota. ' + description);
    readingButton.onclick = () => window.inventory.edit(book);
    readingButton.dataset.book = book.id;
    if (noteButton) {
      noteButton.hidden = !book.nota;
      noteButton.querySelector('.note-preview').textContent = book.nota || '';
      noteButton.onclick = () => window.inventory.edit(book, book, true);
    }
    if (refreshing) {
      layout();
      if (!document.querySelector('dialog[open]')) readingButton.focus({ preventScroll: true });
      return;
    }
    present(zone, shelf, false);
  }

  function showShelf(zone, shelf, highlight, notice) {
    const refreshing = current?.zone === zone && current.listing && !highlight;
    const scroll = refreshing ? list.scrollTop : 0;
    if (!refreshing) hide();
    const books = catalog.inZone(zone.dataset.zone);
    const count = books.length === 1 ? '1 libro' : `${books.length} libros`;
    label.textContent = `${libraryNames[shelf.dataset.library]} · ${count}`;
    title.textContent = zone.getAttribute('aria-label');
    list.replaceChildren();
    if (!books.length) {
      const empty = document.createElement('p');
      empty.className = 'section-empty';
      empty.textContent = 'Todavía no hay libros en este estante.';
      list.append(empty);
    }
    for (const book of books) {
      const row = bookRow(book, window.inventory.edit, true);
      if (book.id === highlight) {
        row.classList.add('highlighted');
        if (notice) {
          const message = document.createElement('span');
          message.className = 'section-notice';
          message.textContent = notice;
          row.querySelector('.book-result-info').prepend(message);
          row.setAttribute('aria-label', notice + '. ' + row.getAttribute('aria-label'));
        }
      }
      list.append(row);
    }
    list.scrollTop = scroll;
    if (refreshing) layout();
    else present(zone, shelf, true);
  }

  window.addEventListener('catalog-change', event => {
    if (!current || window.inventory?.saving) return;
    const {zone, shelf, listing} = current;
    if (listing) return showShelf(zone, shelf);
    if (!event.detail.includes(readingButton.dataset.book)) return;
    const book = catalog.inZone(zone.dataset.zone).find(item => item.id === readingButton.dataset.book);
    if (book) show(book, zone, shelf);
    else hide(true);
  });

  function present(zone, shelf, listing) {
    current = { zone, shelf, listing };
    summary.hidden = listing;
    label.hidden = list.hidden = add.hidden = !listing;
    card.classList.toggle('listing', listing);
    dismiss.setAttribute('aria-label', listing ? 'Cerrar lista del estante' : 'Cerrar ficha del libro');
    layer.hidden = false;
    card.scrollTop = 0;
    card.inert = true;
    library.classList.add('locating');
    zone.classList.add('located-zone');
    layout();
    // Fallback para movimientos reducidos o si no hay transición CSS.
    if (listing) reveal();
    else revealTimer = setTimeout(reveal, motion.matches ? 0 : 1000);
  }

  function hide(restoreFocus = false) {
    if (!current) return;
    const { zone, shelf } = current;
    current = null;
    clearTimeout(revealTimer);
    cancelAnimationFrame(layoutFrame);
    layoutFrame = 0;
    followUntil = 0;
    library.classList.remove('locating');
    layer.classList.remove('visible');
    card.inert = true;
    layer.hidden = true;
    shelf.style.removeProperty('--locator-zoom');
    zone.classList.remove('located-zone');
    if (restoreFocus) {
      selectZone(null);
      zone.focus({ preventScroll: true });
    }
  }

  ['transitionrun', 'transitionstart', 'transitionend', 'transitioncancel'].forEach(type => {
    library.addEventListener(type, onTransform);
  });
  dismiss.addEventListener('click', () => hide(true));
  add.addEventListener('click', () => {
    if (current?.listing) window.inventory.add(current.shelf.dataset.library, current.zone.dataset.zone);
  });
  card.querySelector('.show-section').addEventListener('click', () => showSection(current.zone));
  // Recalcula cuando se gira la pantalla; la línea sigue la transición.
  const resize = new ResizeObserver(() => { if (current) layout(); });
  resize.observe(library);
  window.bookLocator = {
    show, showShelf, hide, isOpen: () => current !== null,
    isList: zone => current?.listing && current.zone === zone
  };
})();
