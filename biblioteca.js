const library = document.querySelector('.library');
const stage = library.querySelector('.stage');
const shelves = [...stage.querySelectorAll('.shelf')];
const triggers = shelves.map(shelf => shelf.querySelector('.shelf-trigger'));
const zoneGroups = shelves.map(shelf => shelf.querySelector('.zones'));

// El identificador de cada polígono es el del estante del catálogo.
shelves.forEach((shelf, index) => {
  const map = shelfMaps[shelf.dataset.library];
  const group = zoneGroups[index];
  for (const zone of map.zones) {
    const polygon = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    polygon.classList.add('zone');
    polygon.dataset.zone = zone.id;
    polygon.setAttribute('points', zone.points);
    polygon.setAttribute('role', 'button');
    polygon.setAttribute('tabindex', '-1');
    polygon.setAttribute('aria-label', zone.label);
    polygon.setAttribute('aria-pressed', 'false');
    polygon.setAttribute('aria-haspopup', 'dialog');
    group.append(polygon);
  }
});
const heading = library.querySelector('h2');
const searchRoot = library.querySelector('.search-root');
const closeButton = library.querySelector('.close');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

let position = 0;
let destination = 0;
let active = 0;
let frame = 0;
let drag = null;
let suppressClick = false;
let expanded = false;
let selectedZone = null;

function wrap(value) {
  return (value % shelves.length + shelves.length) % shelves.length;
}

// Ubica cada mueble en la copia más cercana del carrusel circular.
function distanceTo(index) {
  const half = shelves.length / 2;
  return wrap(index - position + half) - half;
}

function render() {
  shelves.forEach((shelf, index) => {
    const distance = distanceTo(index);
    const depth = Math.min(1, Math.abs(distance));
    const fade = Math.max(0, (Math.abs(distance) - 1) * 1.4);
    shelf.style.setProperty('--d', distance);
    shelf.style.setProperty('--depth', depth * depth * (3 - 2 * depth));
    shelf.style.setProperty('--exit', fade);
    shelf.style.zIndex = Math.round(100 * (1 - depth));
  });

  const nearest = wrap(Math.round(position));
  if (nearest === active) return;
  active = nearest;
  library.dataset.active = active;
  if (triggers.includes(document.activeElement) && document.activeElement.matches(':focus-visible')) {
    triggers[active].focus({ preventScroll: true });
  }
  heading.textContent = triggers[active].getAttribute('aria-label');
  if (!reducedMotion.matches) {
    heading.animate([
      { opacity: 0, transform: 'translateY(9px)' },
      { opacity: 1, transform: 'none' }
    ], { duration: 360, easing: 'ease-out' });
  }
}

function slideTo(next, onDone) {
  cancelAnimationFrame(frame);
  destination = next;
  const start = position;
  const delta = destination - start;
  const duration = reducedMotion.matches || Math.abs(delta) < .001 ? 0 : Math.min(640, 250 + 360 * Math.abs(delta));
  const started = performance.now();

  function tick(now) {
    const t = duration ? Math.min(1, Math.max(0, now - started) / duration) : 1;
    position = start + delta * (1 - (1 - t) ** 4 * (1 + 4 * t));
    render();
    if (t < 1) frame = requestAnimationFrame(tick);
    else onDone?.();
  }
  tick(started);
}

function step(direction) {
  if (expanded || drag || library.classList.contains('searching') || library.classList.contains('routing')) return;
  slideTo(destination + direction);
}

function selectZone(zone) {
  if (zone && (!expanded || !zoneGroups[active].contains(zone))) return;
  window.bookLocator?.hide();
  selectedZone?.setAttribute('aria-pressed', 'false');
  selectedZone = zone;
  selectedZone?.setAttribute('aria-pressed', 'true');
}

function showSection(zone, highlight, notice) {
  selectZone(zone);
  window.bookLocator.showShelf(zone, shelves[active], highlight, notice);
}

async function activateZone(zone) {
  await catalog.ready;
  if (!expanded || !zoneGroups[active].contains(zone)) return;
  if (window.inventory?.moving) return window.inventory.moveTo(zone);
  if (window.bookLocator.isList(zone)) return window.bookLocator.hide(true);
  showSection(zone);
}

function setExpanded(open) {
  if (expanded === open) return;
  if (open) {
    cancelAnimationFrame(frame);
    position = Math.round(position);
    destination = position;
    render();
  }
  if (!open) selectZone(null);
  expanded = open;
  library.classList.toggle('expanded', open);
  shelves.forEach((shelf, index) => {
    const showZones = open && active === index;
    shelf.inert = open && !showZones;
    shelf.dataset.expanded = String(showZones);
    triggers[index].inert = open;
    triggers[index].setAttribute('aria-expanded', String(showZones));
    zoneGroups[index].setAttribute('aria-hidden', String(!showZones));
    zoneGroups[index].querySelectorAll('.zone').forEach(zone => {
      zone.setAttribute('tabindex', showZones ? '0' : '-1');
      zone.classList.remove('pressed');
    });
  });
  const moving = window.inventory?.moving;
  searchRoot.inert = open || !!moving;
  closeButton.inert = !open || !!moving;
  if (moving) window.inventory.updateStep();
  const focusTarget = open ? (moving ? library.querySelector('.transfer-back') : closeButton) : triggers[active];
  focusTarget.focus({ preventScroll: true });
}

// Lleva el mueble al centro antes de habilitar sus zonas.
function openLibrary(index, onOpen) {
  if (index < 0 || expanded || library.classList.contains('routing')) return;
  library.classList.add('routing');
  stage.inert = true;
  searchRoot.inert = true;
  slideTo(Math.round(position + distanceTo(index)), () => {
    setExpanded(true);
    stage.inert = false;
    library.classList.remove('routing');
    onOpen?.();
  });
}

function locateBook(book, onReturn) {
  const index = shelves.findIndex(shelf => shelf.dataset.library === book.biblioteca);
  const zone = zoneGroups[index]?.querySelector(`[data-zone="${book.estante}"]`);
  if (!zone) return;
  openLibrary(index, () => {
    if (onReturn) return onReturn(zone);
    selectZone(zone);
    window.bookLocator.show(book, zone, shelves[index]);
  });
}

stage.addEventListener('click', event => {
  if (event.detail && suppressClick) return;
  if (expanded) {
    const zone = event.target.closest('.zone');
    if (zone) activateZone(zone);
    else if (!event.target.closest('.shelf')) setExpanded(false);
    return;
  }
  const index = shelves.indexOf(event.target.closest('.shelf'));
  if (index < 0) return;
  if (window.inventory?.moving) openLibrary(index);
  else if (index === active) setExpanded(true);
  else slideTo(Math.round(position + distanceTo(index)));
});

closeButton.addEventListener('click', () => setExpanded(false));
document.addEventListener('keydown', event => {
  if (event.altKey || event.metaKey || event.ctrlKey || drag || event.defaultPrevented ||
      library.classList.contains('searching') || library.classList.contains('routing') ||
      searchRoot.contains(event.target) || document.querySelector('#book-editor[open]') ||
      window.inventory?.saving) return;
  if (event.key === 'Escape') {
    if (window.inventory?.moving && !expanded) return window.inventory.cancel();
    if (window.bookLocator?.isOpen()) {
      window.bookLocator.hide(true);
      return;
    }
    setExpanded(false);
  }
  const zone = event.target.closest?.('.zone');
  if (expanded && zone && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault();
    activateZone(zone);
    return;
  }
  if (event.key === 'Enter' && document.activeElement === document.body) setExpanded(!expanded);
  if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
    event.preventDefault();
    step(event.key === 'ArrowRight' ? 1 : -1);
  }
});

// El mismo gesto funciona con mouse, lápiz o dedo. Un toque corto queda
// reservado para el clic, incluso si el dedo se desplaza unos pocos píxeles.
stage.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0) return;
  suppressClick = false;
  const shelf = event.target.closest('.shelf');
  const zone = expanded ? event.target.closest('.zone') : null;
  // Capturamos el polígono (o el botón) y no su padre; de este modo
  // el clic tras levantar el dedo conserva la zona exacta pulsada.
  const target = zone || event.target.closest('.shelf-trigger') || shelf || stage;
  target.setPointerCapture(event.pointerId);
  if (!expanded) shelf?.classList.add('pressed');
  zone?.classList.add('pressed');
  drag = {
    id: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    axis: null,
    lastX: event.clientX,
    lastTime: event.timeStamp,
    velocity: 0,
    stride: Math.min(stage.clientWidth * .66, stage.clientHeight * .65),
    shelf,
    zone
  };
});

stage.addEventListener('pointermove', event => {
  if (drag?.id !== event.pointerId) return;
  const dx = event.clientX - drag.startX;
  const dy = event.clientY - drag.startY;
  if (!drag.axis) {
    if (Math.hypot(dx, dy) < 8) return;
    // Fija la dirección una sola vez. Un gesto vertical no mueve el
    // carrusel ni se convierte en un toque accidental al soltar el dedo.
    drag.axis = !expanded && Math.abs(dx) >= Math.abs(dy) ? 'horizontal' : 'ignored';
    suppressClick = true;
    drag.shelf?.classList.remove('pressed');
    drag.zone?.classList.remove('pressed');
    if (drag.axis !== 'horizontal') return;
    cancelAnimationFrame(frame);
    drag.origin = position;
    library.classList.add('dragging');
  }
  if (drag.axis !== 'horizontal') return;
  const elapsed = Math.max(1, event.timeStamp - drag.lastTime);
  drag.velocity = (drag.lastX - event.clientX) / elapsed;
  drag.lastX = event.clientX;
  drag.lastTime = event.timeStamp;
  position = drag.origin - dx / drag.stride;
  render();
});

function release(event) {
  if (drag?.id !== event.pointerId) return;
  drag.shelf?.classList.remove('pressed');
  drag.zone?.classList.remove('pressed');
  library.classList.remove('dragging');
  if (event.type !== 'pointerup') suppressClick = true;
  if (drag.axis === 'horizontal') {
    const flick = event.type === 'pointerup' && event.timeStamp - drag.lastTime < 90;
    const inertia = flick ? Math.max(-.45, Math.min(.45, drag.velocity * 125 / drag.stride)) : 0;
    slideTo(Math.round(position + inertia));
  }
  drag = null;
}

stage.addEventListener('pointerup', release);
stage.addEventListener('pointercancel', release);
stage.addEventListener('lostpointercapture', release);

// Un único lienzo de motas sutiles, animado por CSS y redibujado sólo al redimensionar.
function illuminate() {
  const dust = library.querySelector('.dust');
  const width = library.clientWidth;
  const height = library.clientHeight;
  const pixelRatio = Math.min(devicePixelRatio, 2);
  dust.width = width * pixelRatio;
  dust.height = height * pixelRatio;
  const context = dust.getContext('2d');
  context.scale(pixelRatio, pixelRatio);
  const count = Math.min(420, Math.round(width * height / 4000));
  for (let i = 0; i < count; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const radius = .35 + Math.random() ** 4 * 1.12;
    const glow = Math.sin(Math.PI * x / width) * Math.sin(Math.PI * y / height);
    context.globalAlpha = (.12 + Math.random() * .6) * Math.sqrt(glow);
    context.fillStyle = '#ffda96';
    context.shadowColor = '#ffb346';
    context.shadowBlur = radius > 1 ? 5 : 0;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
  }
}

new ResizeObserver(() => {
  const headerBottom = library.querySelector('header').getBoundingClientRect().bottom;
  const margin = Math.max(headerBottom + 15, library.clientHeight * .10);
  const availableHeight = library.clientHeight > library.clientWidth
    ? library.clientHeight - 2 * margin
    : library.clientHeight * .8;
  for (const shelf of shelves) {
    const zoom = Math.min(availableHeight / shelf.offsetHeight, library.clientWidth * .94 / shelf.offsetWidth);
    shelf.style.setProperty('--zoom', zoom);
  }
  illuminate();
}).observe(library);

render();
