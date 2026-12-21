// Interfaz de búsqueda. Las consultas y los resultados se conectarán al
// inventario en una etapa posterior; aquí sólo se controla el estado visual.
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
  let activeChip = chips[0];
  let isOpen = false;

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

  function selectChip(chip) {
    activeChip = chip;
    chips.forEach(button => button.setAttribute('aria-pressed', String(button === chip)));
    placeSlider();
  }

  function openSearch() {
    if (library.classList.contains('expanded')) return;
    if (isOpen) {
      input.focus({ preventScroll: true });
      return;
    }
    isOpen = true;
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

  function closeSearch() {
    if (!isOpen) return;
    isOpen = false;
    root.classList.remove('is-open');
    library.classList.remove('searching');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.focus({ preventScroll: true });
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
      input.focus({ preventScroll: true });
    } else closeSearch();
  });
  veil.addEventListener('click', closeSearch);
  input.addEventListener('input', updateDismiss);
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter') event.preventDefault();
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
  placeSlider();
})();
