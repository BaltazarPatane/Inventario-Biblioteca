// Clave publicable de Supabase. La app solo llama a la función pública del catálogo.
const librarySync = (() => {
  const url = 'https://pppbngpnsylbagtastgq.supabase.co/rest/v1/rpc/biblioteca_sincronizar';
  const apikey = 'sb_publishable_P9oojT4FqvAoWS1-5txMsw_ZGCwsu55';
  const fields = ['nombre','autor','genero','idioma','formato','isbn','biblioteca','estante',
    'estadoLectura','pagina','valoracion','nota'];
  const same = (a, b) => fields.every(field => (a[field] ?? null) === (b[field] ?? null));
  const queued = book => book.pending && !book.conflict && !book.invalid && !book.localOnly;

  function payload(book) {
    const data = {id: book.id, base: book.base};
    for (const field of fields) data[field] = book[field] ?? null;
    return data;
  }

  async function exchange(version, batch) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const body = JSON.stringify({p_version: version, p_cambios: batch.map(payload)});
      const response = await fetch(url, {
        method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer',
        headers: {apikey, 'Content-Type': 'application/json'},
        body, signal: controller.signal, keepalive: batch.length > 0 && body.length < 15000
      });
      if (!response.ok) throw new Error('Error de sincronización ' + response.status);
      const result = await response.json();
      if (typeof result?.version !== 'string' || !Array.isArray(result.invalidos) ||
          !Array.isArray(result.conflictos) ||
          (!Array.isArray(result.libros) && (batch.length || result.libros !== null))) {
        throw new Error('Respuesta incompleta');
      }
      return result;
    } finally {
      clearTimeout(timeout);
    }
  }

  // La revisión local evita guardar formularios viejos. La base es la última
  // revisión confirmada por PostgreSQL. Son independientes al trabajar sin red.
  function confirmed(remote, local) {
    return {...remote, order: remote.order - 1, base: remote.revision,
      revision: local ? local.revision + Number(!same(local, remote)) : 0};
  }

  function reconcile(current, sent, result) {
    const local = new Map(current.map(book => [book.id, book]));
    const rejected = new Set(result.invalidos);
    for (const remote of result.libros || []) {
      const book = local.get(remote.id);
      if (!book) {
        local.set(remote.id, confirmed(remote));
        continue;
      }
      if (remote.revision < (book.conflict?.revision ?? book.base ?? -1)) continue;
      // Si se perdió la respuesta de una escritura, reconocer su contenido
      // evita repetir el alta, incluso después de cerrar y reabrir la página.
      if (same(book, remote)) {
        if (book.pending || book.localOnly || book.base !== remote.revision || book.order !== remote.order - 1) {
          local.set(book.id, confirmed(remote, book));
        }
      } else if (book.localOnly) {
        continue;
      } else if (!book.pending) {
        local.set(book.id, confirmed(remote, book));
      } else if (sent.has(book.id) && same(sent.get(book.id), remote)) {
        // Se volvió a editar este ejemplar antes de recibir la confirmación.
        local.set(book.id, {...book, base: remote.revision, order: remote.order - 1});
      } else if (book.base !== remote.revision && book.conflict?.revision !== remote.revision) {
        local.set(book.id, {...book, conflict: remote});
      }
    }
    for (const id of rejected) {
      const book = local.get(id);
      if (book?.pending && book.revision === sent.get(id)?.revision) {
        local.set(id, {...book, invalid: true});
      }
    }
    return [...local.values()];
  }

  function connect(read, transact, temporary) {
    const indicator = document.querySelector('#sync-button');
    const panel = document.querySelector('#sync-dialog');
    const status = panel.querySelector('.sync-status');
    const retry = panel.querySelector('.sync-retry');
    const share = panel.querySelector('.sync-share');
    const legacy = panel.querySelector('.sync-legacy');
    const warning = panel.querySelector('.sync-warning');
    const conflict = panel.querySelector('.sync-conflict');
    const notice = document.querySelector('.sync-notice');
    let version = '', running = false, requested = false, unavailable = false;
    let sharedCount;
    let dismissed = '';
    let displayed;

    function describe(book) {
      const location = bookLocation(book);
      return [book.nombre, book.autor, book.genero, book.idioma, book.formato, book.isbn,
        location.biblioteca, location.estante, readingStates[book.estadoLectura],
        book.pagina && 'Pág. ' + book.pagina, book.valoracion ? book.valoracion + '/5' : 'Sin valorar',
        book.nota && 'Nota «' + book.nota + '»']
        .filter(Boolean).join(' · ');
    }

    function render() {
      const books = read();
      const previous = books.filter(book => book.localOnly);
      const pending = books.filter(queued).length;
      const invalid = books.find(book => book.invalid);
      const duplicate = books.find(book => book.conflict);
      const offline = unavailable || !navigator.onLine;
      const state = duplicate || invalid || previous.length ? 'review' :
        offline ? 'offline' : pending || !version ? 'waiting' : 'saved';
      const message = offline ? 'Sin conexión con la biblioteca' :
        pending || !version ? 'Sincronizando…' : state === 'review' ? 'Biblioteca compartida' : 'Biblioteca sincronizada';
      const count = sharedCount ?? books.length;
      const detail = pending ? (pending === 1 ? '1 cambio pendiente' : pending + ' cambios pendientes') :
        count + (count === 1 ? ' libro' : ' libros');
      status.textContent = message + ' · ' + detail;
      const label = state === 'review' ? 'Revisá la sincronización' : status.textContent;
      indicator.dataset.state = state;
      indicator.title = label;
      indicator.setAttribute('aria-label', label);
      retry.disabled = running;
      legacy.hidden = !previous.length;
      share.textContent = previous.length === 1 ? 'Compartir 1 ficha' : 'Compartir ' + previous.length + ' fichas';
      legacy.querySelector('span').textContent = previous.map(book => book.nombre).join(' · ');
      conflict.hidden = !duplicate;
      displayed = duplicate;
      if (duplicate) {
        conflict.querySelector('.sync-here').textContent = describe(duplicate);
        conflict.querySelector('.sync-there').textContent = describe(duplicate.conflict);
      }
      warning.textContent = invalid ? 'Revisá los datos de «' + invalid.nombre + '» en su ficha para sincronizarlo.' :
        temporary ? 'Sin almacenamiento local. Esperá a que termine la sincronización antes de cerrar.' :
        offline ? 'Se conserva la copia de este navegador. Volveremos a intentarlo automáticamente.' : '';
      warning.hidden = !warning.textContent;
      const alert = duplicate ? 'Hay dos versiones de un libro' : invalid ? 'Hay una ficha para corregir' :
        previous.length ? 'Hay fichas anteriores solo en este navegador' :
        offline && pending ? 'Hay cambios sin sincronizar' : '';
      if (!alert) dismissed = '';
      notice.textContent = alert ? alert + ' · Revisar' : '';
      notice.hidden = !alert || dismissed === alert || panel.open;
      notice.onclick = () => { dismissed = alert; open(); };
    }

    async function refresh() {
      requested = true;
      if (running) return;
      running = true;
      try {
        do {
          requested = false;
          const batch = read().filter(queued).slice(0, 50);
          render();
          if (!navigator.onLine) break;
          const result = await exchange(version, batch);
          if (result.libros) {
            const sent = new Map(batch.map(book => [book.id, book]));
            await transact(rows => reconcile(rows, sent, result));
            sharedCount = result.libros.length;
          }
          version = result.version;
          unavailable = false;
          if (batch.length === 50 && read().some(book => queued(book) && !batch.some(item => item.id === book.id))) requested = true;
        } while (requested);
      } catch {
        // La cola permanece en IndexedDB. Se reintenta también al recargar.
        unavailable = true;
      } finally {
        running = false;
        render();
      }
    }

    function open() {
      panel.showModal();
      render();
    }

    async function apply(change) {
      try {
        await transact(rows => rows.map(change));
        refresh();
      } catch (error) {
        warning.hidden = false;
        warning.textContent = error.message;
      }
    }

    indicator.onclick = open;
    panel.querySelector('.sync-close').onclick = () => panel.close();
    panel.addEventListener('close', render);
    retry.onclick = refresh;
    share.onclick = () => apply(book => book.localOnly ? {...book, localOnly: false, pending: true} : book);
    for (const button of conflict.querySelectorAll('button')) {
      button.onclick = () => {
        const chosen = displayed;
        if (!chosen) return;
        apply(book => {
          if (book.id !== chosen.id || book.revision !== chosen.revision ||
              book.conflict?.revision !== chosen.conflict.revision) return book;
          if (button.dataset.keep === 'remote') return confirmed(book.conflict, book);
          return {...book, conflict: null, base: book.conflict.revision, pending: true};
        });
      };
    }
    window.addEventListener('online', refresh);
    window.addEventListener('offline', render);
    window.addEventListener('focus', refresh);
    const visible = () => { if (!document.hidden) refresh(); };
    document.addEventListener('visibilitychange', visible);
    setInterval(visible, 20000);
    return {refresh};
  }

  return {same, connect};
})();
