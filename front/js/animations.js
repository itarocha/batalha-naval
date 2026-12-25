// Animações visuais (partículas, shake, classes de efeito) via DOM/CSS/WAAPI.

export function prefersReducedMotion() {
  return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

function retriggerClass(element, className, duration) {
  if (!element) {
    return;
  }
  element.classList.remove(className);
  // Força reflow para reiniciar a animação CSS.
  void element.offsetWidth;
  element.classList.add(className);
  window.setTimeout(() => element.classList.remove(className), duration);
}

function spawnParticles(element, options = {}) {
  if (!element || prefersReducedMotion()) {
    return;
  }
  const {
    count = 8,
    colors = ['#ff8a1f', '#ff3b4e', '#ffd36b'],
    distance = [18, 46],
    duration = [420, 760],
    delay = 0
  } = options;

  const run = () => {
    if (!element.isConnected) {
      return;
    }
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = distance[0] + Math.random() * (distance[1] - distance[0]);
      const size = 3 + Math.random() * 4;
      const life = duration[0] + Math.random() * (duration[1] - duration[0]);
      const particle = document.createElement('span');
      particle.className = 'particle';
      particle.style.setProperty('--tx', `${Math.cos(angle) * dist}px`);
      particle.style.setProperty('--ty', `${Math.sin(angle) * dist}px`);
      particle.style.setProperty('--dur', `${life}ms`);
      particle.style.width = `${size}px`;
      particle.style.height = `${size}px`;
      particle.style.background = colors[Math.floor(Math.random() * colors.length)];
      particle.style.boxShadow = `0 0 8px ${particle.style.background}`;
      element.appendChild(particle);
      window.setTimeout(() => particle.remove(), life + 80);
    }
  };

  if (delay > 0) {
    window.setTimeout(run, delay);
  } else {
    run();
  }
}

export function playMiss(board, coord) {
  const cell = board.cellElement(coord);
  if (!cell) {
    return;
  }
  retriggerClass(cell, 'anim-miss', 850);
  spawnParticles(cell, {
    count: prefersReducedMotion() ? 0 : 6,
    colors: ['#eaf6ff', '#b8d9ea', '#8ad8ff'],
    distance: [12, 30],
    duration: [350, 600]
  });
  board.shake(220);
}

export function playHit(board, coord) {
  const cell = board.cellElement(coord);
  if (!cell) {
    return;
  }
  retriggerClass(cell, 'anim-hit', 700);
  spawnParticles(cell, {
    count: 10,
    colors: ['#ff8a1f', '#ff3b4e', '#ffd36b'],
    distance: [16, 42],
    duration: [420, 760]
  });
  board.shake(420);
}

export function playSunk(board, cells = []) {
  cells.forEach((coord, index) => {
    const cell = board.cellElement(coord);
    if (!cell) {
      return;
    }
    const delay = index * 80;
    cell.style.setProperty('--delay', `${delay}ms`);
    retriggerClass(cell, 'anim-sunk', 950 + delay);
    window.setTimeout(() => cell.style.removeProperty('--delay'), 1000 + delay);
    spawnParticles(cell, {
      count: 8,
      colors: ['#ffb020', '#ff8a1f', '#ff3b4e', '#ffe3a1'],
      distance: [18, 48],
      duration: [500, 900],
      delay
    });
  });
  board.shake(700);
}

export function playOverlayEntrance(card) {
  if (!card || prefersReducedMotion()) {
    return;
  }
  card.classList.remove('overlay-entrance');
  void card.offsetWidth;
  card.classList.add('overlay-entrance');
}
