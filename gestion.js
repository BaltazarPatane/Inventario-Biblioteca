// Las marcas comparten las coordenadas de cada imagen. Para los estantes
// irregulares buscamos el borde superior del polígono bajo el señalador.
function refreshMarkers() {
  for (const group of zoneGroups) {
    group.querySelectorAll('.section-mark').forEach(mark => mark.remove());
    for (const zone of group.querySelectorAll('.zone')) {
      const count = catalog.inZone(zone.dataset.zone).length;
      zone.setAttribute('aria-description', count === 1 ? '1 libro' : count + ' libros');
      if (!count) continue;
      const points = Array.from(zone.points);
      const xs = points.map(p => p.x);
      const x = Math.min(...xs) * .22 + Math.max(...xs) * .78;
      let y = Infinity;
      points.forEach((p, i) => {
        const q = points[(i + 1) % points.length];
        if ((p.x > x) !== (q.x > x)) {
          y = Math.min(y, p.y + (x - p.x) * (q.y - p.y) / (q.x - p.x));
        }
      });
      const mark = document.createElementNS(group.namespaceURI, 'path');
      mark.classList.add('section-mark');
      mark.setAttribute('aria-hidden', 'true');
      mark.setAttribute('d', `M${x - 16} ${y} h32 v48 l-16 -11 -16 11Z`);
      group.append(mark);
    }
  }
}

window.inventory = (() => {
  const editor = document.querySelector('#book-editor');
  const form = editor.querySelector('form');
  const transferHint = editor.querySelector('.editor-note');
  const noteBox = editor.querySelector('.book-note');
  const noteInput = form.elements.nota;
  const noteCount = editor.querySelector('#note-count');
  const noteTitle = editor.querySelector('.note-title');
  const error = editor.querySelector('.editor-error');
  const isbn = form.elements.isbn;
  const isbnEntry = bindISBN(editor, showChanges);
  const review = form.querySelector('.cover-review');
  const swap = review.querySelector('.cover-swap');
  const proposed = new Set();
  const bar = library.querySelector('.transfer-bar');
  const back = bar.querySelector('.transfer-back');
  const cancelButton = bar.querySelector('.transfer-cancel');
  const stepText = bar.querySelector('.transfer-step');
  let original = null;
  let pending = null;
  let saving = false;

  function fitEditor() {
    const viewport = window.visualViewport;
    if (!viewport || !editor.open) return;
    editor.style.setProperty('--visible-height', viewport.height + 'px');
    editor.style.setProperty('--visible-top', viewport.offsetTop + 'px');
  }

  function updateNote() {
    noteTitle.textContent = noteBox.open || noteInput.value.trim() ? 'Nota' : 'Agregar nota';
    noteCount.textContent = noteInput.value.length + ' / ' + noteInput.maxLength;
  }

  // El HTML anterior puede seguir en caché durante una publicación.
  noteBox?.addEventListener('toggle', updateNote);
  noteBox?.querySelector('summary').addEventListener('click', () => {
    requestAnimationFrame(() => {
      if (noteBox.open && editor.open) noteBox.scrollIntoView({block: 'nearest'});
    });
  });

  function showChanges() {
    transferHint.hidden = !original.id || (!reading.changed(original) && isbn.value === (original.isbn || '') &&
      (!noteInput || noteInput.value.trim() === (original.nota || '')) &&
      searchFields.every(field => form.elements[field].value.trim() === original[field]));
    error.textContent = '';
  }

  function add(biblioteca, estante) {
    edit({ biblioteca, estante });
  }

  function edit(book, draft = book, focusNote = false) {
    original = book;
    const creating = !book.id;
    editor.classList.toggle('creating', creating);
    editor.querySelector('#editor-title').textContent = creating ? 'Añadir libro' : 'Editar libro';
    form.querySelector('.editor-save').textContent = creating ? 'Guardar libro' : 'Guardar cambios';
    form.querySelector('.editor-transfer').hidden = creating;
    proposed.clear();
    review.hidden = true;
    isbnEntry.reset(book, draft);
    reading.fill(draft);
    if (noteBox) {
      noteInput.value = draft.nota || '';
      noteBox.open = focusNote || !!noteInput.value;
      updateNote();
    }
    const location = bookLocation(book);
    editor.querySelector('#editor-location').textContent = location.biblioteca + ' · ' + location.estante;
    const warning = editor.querySelector('.editor-warning');
    warning.hidden = !catalog.temporary && !book.localOnly;
    warning.textContent = book.localOnly
      ? 'Esta ficha está solo en este navegador. Si guardás los cambios, se compartirá en la biblioteca pública.'
      : 'Este navegador bloqueó el almacenamiento local. Esperá a que se sincronice antes de cerrar.';
    for (const field of searchFields) {
      const input = form.elements[field];
      input.value = draft[field] || '';
      input.setCustomValidity('');
    }
    showChanges();
    editor.showModal();
    editor.scrollTop = 0;
    fitEditor();
    if (focusNote && noteBox) {
      noteInput.focus({preventScroll: true});
      noteBox.scrollIntoView({block: 'nearest'});
    }
  }

  // Repetir una foto solo reemplaza sugerencias anteriores, nunca correcciones del usuario.
  function readCover(book) {
    if (!editor.open || saving) return;
    for (const name of proposed) form.elements[name].value = '';
    proposed.clear();
    for (const name of ['nombre', 'autor', 'idioma']) {
      const field = form.elements[name];
      if (!book[name] || field.value.trim()) continue;
      field.value = book[name].slice(0, field.maxLength);
      field.setCustomValidity('');
      proposed.add(name);
    }
    review.hidden = false;
    review.querySelector('span').textContent = proposed.size
      ? 'Revisá lo que leímos en la portada.' : 'Conservamos los datos que ya estaban completos.';
    swap.hidden = !proposed.has('nombre') || !proposed.has('autor') || form.elements.nombre.value.length > form.elements.autor.maxLength;
    showChanges();
    review.scrollIntoView({block:'nearest'});
  }

  swap.addEventListener('click', () => {
    const {nombre, autor, idioma} = form.elements;
    [nombre.value, autor.value] = [autor.value, nombre.value];
    if (proposed.has('idioma') || !idioma.value.trim()) {
      idioma.value = coverReader.language(nombre.value);
      proposed.add('idioma');
    }
    showChanges();
  });

  function setSaving(busy) {
    saving = busy;
    stage.inert = busy;
    for (const button of document.querySelectorAll('#book-editor button, .transfer-bar button')) {
      button.disabled = busy;
    }
  }

  function updateStep() {
    back.hidden = !expanded;
    stepText.textContent = expanded ? 'Elegí el estante de destino' : 'Elegí una librería';
  }

  // Al girar el celular la barra puede quedar sobre el primer estante.
  // Desplazar el mueble sólo lo necesario y reservar espacio para su base.
  function fitTransfer() {
    if (!pending) return;
    const height = library.clientHeight;
    const top = bar.offsetTop + bar.offsetHeight + 10;
    const available = Math.min(height * .8, height - top - 14);
    library.style.setProperty('--transfer-top', top + 'px');
    library.style.setProperty('--transfer-shift', Math.max(0, top - (height - available) / 2) + 'px');
    library.style.setProperty('--transfer-zoom', available / shelves[0].offsetHeight);
  }

  function startTransfer(draft) {
    pending = draft;
    editor.close();
    bar.querySelector('.transfer-title').textContent = 'Transferir · ' + draft.nombre;
    bar.hidden = false;
    library.classList.add('transferring');
    setExpanded(false);
    fitTransfer();
  }

  function endTransfer() {
    pending = null;
    bar.hidden = true;
    library.classList.remove('transferring');
    closeButton.inert = !expanded;
    searchRoot.inert = expanded;
  }

  function cancel() {
    if (!pending || saving) return;
    const draft = pending;
    endTransfer();
    // Si se cancela mientras gira el carrusel, sustituir también ese recorrido.
    if (library.classList.contains('routing')) {
      cancelAnimationFrame(frame);
      library.classList.remove('routing');
      stage.inert = false;
    }
    setExpanded(false);
    locateBook(original, zone => {
      showSection(zone, original.id);
      edit(original, draft);
    });
  }

  async function save(draft, zone) {
    if (saving) return;
    const moving = !!pending;
    setSaving(true);
    let updated;
    try {
      updated = await catalog.save(draft);
    } catch (failure) {
      const target = moving ? stepText : error;
      target.textContent = failure instanceof DOMException
        ? 'No se pudo guardar. Volvé a intentar.' : failure.message;
      return;
    } finally {
      setSaving(false);
    }
    if (moving) endTransfer();
    else editor.close();
    refreshMarkers();
    if (!moving && window.bookLocator.isOpen() && !window.bookLocator.isList(zone)) {
      window.bookLocator.show(updated, zone, shelves[active]);
      return;
    }
    const notice = !draft.id ? 'Libro añadido' : moving ? 'Libro transferido' : 'Cambios guardados';
    showSection(zone, updated.id, notice);
  }

  function moveTo(zone) {
    if (saving || !pending) return;
    if (pending.estante === zone.dataset.zone) {
      stepText.textContent = 'Ya está acá. Elegí otro estante.';
      return;
    }
    stepText.textContent = 'Transfiriendo…';
    save({ ...pending, biblioteca: shelves[active].dataset.library, estante: zone.dataset.zone }, zone);
  }

  form.addEventListener('input', event => {
    event.target.setCustomValidity('');
    proposed.delete(event.target.name);
    if (['nombre', 'autor'].includes(event.target.name)) swap.hidden = true;
    isbnEntry.input(event.target);
    if (event.target === noteInput) updateNote();
    if (['estadoLectura', 'pagina', 'valoracion'].includes(event.target.name)) reading.update();
    showChanges();
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (saving) return;
    const draft = { ...original, isbn: isbn.value, ...reading.values() };
    if (noteInput) draft.nota = noteInput.value.trim();
    for (const field of searchFields) {
      const input = form.elements[field];
      draft[field] = input.value.trim();
      if (input.required && !draft[field]) {
        input.setCustomValidity('Completá este campo.');
        input.reportValidity();
        return;
      }
    }
    isbnEntry.cancel();
    if (original.id && event.submitter?.classList.contains('editor-transfer')) startTransfer(draft);
    else save(draft, selectedZone);
  });
  editor.addEventListener('cancel', event => { if (saving) event.preventDefault(); });
  editor.querySelector('.editor-dismiss').addEventListener('click', () => editor.close());
  back.addEventListener('click', () => setExpanded(false));
  cancelButton.addEventListener('click', cancel);
  window.visualViewport?.addEventListener('resize', fitEditor);
  window.visualViewport?.addEventListener('scroll', fitEditor);
  const transferResize = new ResizeObserver(fitTransfer);
  transferResize.observe(library);
  transferResize.observe(bar);
  catalog.ready.then(refreshMarkers);
  window.addEventListener('catalog-change', refreshMarkers);

  return { add, edit, updateStep, cancel, moveTo, scannedISBN: isbnEntry.scanned,
    manualISBN: isbnEntry.manual, readCover,
    get moving() { return !!pending; },
    get saving() { return saving; }
  };
})();
