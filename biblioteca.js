const library = document.querySelector('.library');
const stage = library.querySelector('.stage');
const shelves = [...stage.querySelectorAll('.shelf')];
const navigation = library.querySelector('nav');
const number = navigation.querySelector('.number');
const heading = library.querySelector('h2');
const openButton = library.querySelector('.open');
const closeButton = library.querySelector('.close');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

let position = 0;
let destination = 0;
let active = 0;
let frame = 0;
let drag = null;
let suppressClick = false;
let expanded = false;
let returnFocus;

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
  if (shelves.includes(document.activeElement) && document.activeElement.matches(':focus-visible')) {
    shelves[active].focus({ preventScroll: true });
  }
  number.textContent = String(active + 1).padStart(2, '0');
  navigation.style.setProperty('--page', active);
  heading.textContent = shelves[active].getAttribute('aria-label');
  if (!reducedMotion.matches) {
    heading.animate([
      { opacity: 0, transform: 'translateY(9px)' },
      { opacity: 1, transform: 'none' }
    ], { duration: 360, easing: 'ease-out' });
  }
}

function slideTo(next) {
  cancelAnimationFrame(frame);
  destination = next;
  const start = position;
  const delta = destination - start;
  const duration = reducedMotion.matches ? 0 : Math.min(640, 250 + 360 * Math.abs(delta));
  const started = performance.now();

  function tick(now) {
    const t = duration ? Math.min(1, Math.max(0, now - started) / duration) : 1;
    position = start + delta * (1 - (1 - t) ** 4 * (1 + 4 * t));
    render();
    if (t < 1) frame = requestAnimationFrame(tick);
  }
  tick(started);
}

function step(direction) {
  if (expanded || drag) return;
  slideTo(destination + direction);
}

function setExpanded(open) {
  if (expanded === open) return;
  if (open) {
    returnFocus = document.activeElement;
    cancelAnimationFrame(frame);
    position = Math.round(position);
    destination = position;
    render();
  }
  expanded = open;
  library.classList.toggle('expanded', open);
  shelves.forEach((shelf, index) => {
    shelf.inert = open && active !== index;
    shelf.setAttribute('aria-pressed', String(open && active === index));
  });
  navigation.inert = open;
  openButton.inert = open;
  closeButton.inert = !open;
  const origin = returnFocus === openButton ? openButton : shelves[active];
  const focusTarget = open ? closeButton : origin;
  focusTarget.focus({ preventScroll: true });
}

stage.addEventListener('click', event => {
  if (event.detail && suppressClick) return;
  if (expanded) {
    setExpanded(false);
    return;
  }
  const index = shelves.indexOf(event.target.closest('.shelf'));
  if (index < 0) return;
  if (index === active) setExpanded(true);
  else slideTo(Math.round(position + distanceTo(index)));
});

navigation.querySelector('.prev').addEventListener('click', () => step(-1));
navigation.querySelector('.next').addEventListener('click', () => step(1));
openButton.addEventListener('click', () => setExpanded(true));
closeButton.addEventListener('click', () => setExpanded(false));
document.addEventListener('keydown', event => {
  if (event.altKey || event.metaKey || event.ctrlKey || drag) return;
  if (event.key === 'Escape') setExpanded(false);
  if (event.key === 'Enter' && document.activeElement === document.body) setExpanded(!expanded);
  if (event.key === 'ArrowRight') step(1);
  if (event.key === 'ArrowLeft') step(-1);
});

// El mismo gesto funciona con mouse, lápiz o dedo. Un toque corto queda
// reservado para el clic, incluso si el dedo se desplaza unos pocos píxeles.
stage.addEventListener('pointerdown', event => {
  if (!event.isPrimary || event.button !== 0) return;
  suppressClick = false;
  if (expanded) return;
  const shelf = event.target.closest('.shelf');
  const target = shelf || stage;
  target.setPointerCapture(event.pointerId);
  shelf?.classList.add('pressed');
  drag = {
    id: event.pointerId,
    startX: event.clientX,
    lastX: event.clientX,
    lastTime: event.timeStamp,
    velocity: 0,
    stride: Math.min(stage.clientWidth * .66, stage.clientHeight * .65),
    shelf
  };
});

stage.addEventListener('pointermove', event => {
  if (drag?.id !== event.pointerId) return;
  const dx = event.clientX - drag.startX;
  if (!suppressClick) {
    if (Math.abs(dx) < 7) return;
    cancelAnimationFrame(frame);
    suppressClick = true;
    drag.origin = position;
    drag.shelf?.classList.remove('pressed');
    library.classList.add('dragging');
  }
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
  library.classList.remove('dragging');
  if (suppressClick) {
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
