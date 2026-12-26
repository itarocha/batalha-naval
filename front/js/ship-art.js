// Silhuetas vetoriais dos navios vistas de cima, desenhadas por tipo.
// O mesmo desenho é usado na grade (horizontal/vertical), nas prévias e na doca.

const SVG_NS = 'http://www.w3.org/2000/svg';

const LENGTH_TYPES = {
  5: 'carrier',
  4: 'battleship',
  3: 'destroyer',
  2: 'patrol'
};

/**
 * Descobre o tipo visual do navio pelo nome (com fallback pelo comprimento).
 */
export function shipTypeFor(name, length) {
  const normalized = String(name ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  if (normalized.includes('porta')) {
    return 'carrier';
  }
  if (normalized.includes('encouracado')) {
    return 'battleship';
  }
  if (normalized.includes('submarino')) {
    return 'submarine';
  }
  if (normalized.includes('destroier')) {
    return 'destroyer';
  }
  if (normalized.includes('patrulha')) {
    return 'patrol';
  }
  return LENGTH_TYPES[Number(length)] || 'destroyer';
}

/**
 * Cria o SVG da silhueta do navio no sistema de coordenadas horizontal
 * (proa à esquerda). Para orientação vertical o grupo é rotacionado 90°.
 */
export function createShipArt({ name, length, orientation = 'H', className = 'ship-art' } = {}) {
  const cells = Math.max(2, Math.min(5, Number(length) || 2));
  const type = shipTypeFor(name, cells);
  const vertical = orientation === 'V';
  const width = cells * 100;
  const svg = svgEl('svg');
  svg.setAttribute('viewBox', vertical ? `0 0 100 ${width}` : `0 0 ${width} 100`);
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  for (const token of String(className).split(/\s+/).filter(Boolean)) {
    svg.classList.add(token);
  }
  svg.classList.add(`ship-type-${type}`);
  svg.dataset.shipType = type;

  const orientationGroup = svgEl('g');
  if (vertical) {
    orientationGroup.setAttribute('transform', 'translate(100 0) rotate(90)');
  }

  const builder = SHAPE_BUILDERS[type] || SHAPE_BUILDERS.patrol;
  const { baseWidth, shapes } = builder();
  const scale = width / baseWidth;
  const scaleGroup = svgEl('g');
  if (Math.abs(scale - 1) > 0.001) {
    scaleGroup.setAttribute('transform', `scale(${scale.toFixed(3)} 1)`);
  }

  for (const [tag, attrs] of shapes) {
    const node = svgEl(tag);
    for (const [key, value] of Object.entries(attrs)) {
      node.setAttribute(key, String(value));
    }
    scaleGroup.appendChild(node);
  }

  orientationGroup.appendChild(scaleGroup);
  svg.appendChild(orientationGroup);
  return svg;
}

function svgEl(tag) {
  return document.createElementNS(SVG_NS, tag);
}

const shape = (tag, className, attrs = {}) => [tag, { class: className, ...attrs }];
const path = (className, d, attrs = {}) => shape('path', className, { d, ...attrs });
const rect = (className, x, y, width, height, rx = 0) =>
  shape('rect', className, { x, y, width, height, rx });
const circle = (className, cx, cy, r) => shape('circle', className, { cx, cy, r });
const line = (className, x1, y1, x2, y2) => shape('line', className, { x1, y1, x2, y2 });

const AIRCRAFT_PATH =
  'M -11 0 L -7 -1.6 L -3 -1.6 L -3 -6 L 0 -6 L 0 -1.6 L 4 -1.6 ' +
  'L 8 -1.2 L 10 0 L 8 1.2 L 4 1.6 L 0 1.6 L 0 6 L -3 6 L -3 1.6 L -7 1.6 Z';

function carrier() {
  const shapes = [
    // Casco e convés de voo
    path('ship-hull', 'M 4 50 C 10 39 26 23 58 21 L 430 21 L 474 16 L 496 21 L 496 79 L 474 84 L 430 79 L 58 79 C 26 77 10 61 4 50 Z'),
    path('ship-deck', 'M 24 50 C 29 41 40 30 62 28 L 430 28 L 466 24 L 484 27 L 484 73 L 466 76 L 430 72 L 62 72 C 40 70 29 59 24 50 Z'),
    // Pista de pouso angulada e linha central
    path('ship-stripe', 'M 86 67 L 462 33 L 466 40 L 90 74 Z'),
    path('ship-dash', 'M 100 67 L 452 38', { 'stroke-dasharray': '13 9' }),
    path('ship-dash is-faint', 'M 54 50 L 438 50', { 'stroke-dasharray': '5 9' }),
    // Aeronaves estacionadas no convés
    path('ship-aircraft', AIRCRAFT_PATH, { transform: 'translate(262 38)' }),
    path('ship-aircraft', AIRCRAFT_PATH, { transform: 'translate(302 39)' }),
    path('ship-aircraft', AIRCRAFT_PATH, { transform: 'translate(342 40)' }),
    // Ilha de comando a boreste, com mastro
    path('ship-super', 'M 342 12 L 397 10 L 403 25 L 334 26 Z'),
    path('ship-dark', 'M 356 16 L 384 15 L 387 22 L 352 23 Z'),
    line('ship-mast', 368, 11, 368, 3),
    circle('ship-dot', 368, 4, 2.2)
  ];
  return { baseWidth: 500, shapes };
}

function battleship() {
  const shapes = [
    path('ship-hull', 'M 4 50 C 9 37 27 21 58 18 L 356 18 C 376 20 390 31 396 40 L 396 60 C 390 69 376 80 356 82 L 58 82 C 27 79 9 63 4 50 Z'),
    path('ship-deck', 'M 22 50 C 28 40 42 28 64 25 L 350 25 C 366 27 374 35 378 42 L 378 58 C 374 65 366 73 350 75 L 64 75 C 42 72 28 60 22 50 Z'),
    // Canhões principais: duas torres à vante e uma à ré
    line('ship-barrel', 52, 38, 18, 38),
    line('ship-barrel', 52, 50, 14, 50),
    line('ship-barrel', 52, 62, 18, 62),
    line('ship-barrel', 97, 41, 82, 41),
    line('ship-barrel', 97, 50, 82, 50),
    line('ship-barrel', 97, 59, 82, 59),
    line('ship-barrel', 342, 38, 378, 38),
    line('ship-barrel', 342, 50, 382, 50),
    line('ship-barrel', 342, 62, 378, 62),
    rect('ship-super', 52, 27, 34, 46, 9),
    rect('ship-super', 97, 30, 30, 40, 9),
    rect('ship-super', 310, 30, 32, 40, 9),
    circle('ship-dot', 69, 50, 3),
    circle('ship-dot', 112, 50, 2.8),
    circle('ship-dot', 326, 50, 2.8),
    // Superestrutura central, bridge e chaminés
    path('ship-super', 'M 154 32 L 226 32 L 242 39 L 248 50 L 242 61 L 226 68 L 154 68 L 142 60 L 142 40 Z'),
    path('ship-dark', 'M 226 39 L 241 42 L 245 50 L 241 58 L 226 61 Z'),
    circle('ship-funnel', 178, 50, 10),
    circle('ship-funnel', 205, 50, 8),
    circle('ship-dot', 178, 50, 3.5),
    circle('ship-dot', 205, 50, 3)
  ];
  return { baseWidth: 400, shapes };
}

function destroyer() {
  const shapes = [
    path('ship-hull', 'M 4 50 C 12 43 28 34 58 30 L 266 31 C 280 33 288 39 292 44 L 297 50 L 292 56 C 288 61 280 67 266 69 L 58 70 C 28 66 12 57 4 50 Z'),
    path('ship-deck', 'M 20 50 C 26 44 38 37 62 34 L 262 35 C 272 37 277 41 280 45 L 284 50 L 280 55 C 277 59 272 63 262 65 L 62 66 C 38 63 26 56 20 50 Z'),
    // Canhão de proa
    line('ship-barrel', 74, 50, 38, 50),
    rect('ship-super', 72, 39, 22, 22, 7),
    circle('ship-dot', 85, 50, 2.4),
    // Superestrutura compacta, passadiço e chaminé
    path('ship-super', 'M 118 36 L 164 35 L 178 41 L 182 50 L 178 59 L 164 65 L 118 64 L 108 57 L 108 43 Z'),
    path('ship-dark', 'M 152 41 L 164 41 L 172 45 L 172 55 L 164 59 L 152 59 Z'),
    rect('ship-funnel', 128, 43, 14, 14, 6),
    circle('ship-dot', 135, 50, 2.2),
    // Lançadores de mísseis/torpedos
    rect('ship-super', 188, 36, 22, 10, 2),
    rect('ship-super', 188, 54, 22, 10, 2),
    line('ship-seam', 193, 41, 205, 41),
    line('ship-seam', 193, 59, 205, 59),
    // Heliponto de popa
    circle('ship-ring', 246, 50, 12),
    path('ship-marking-line', 'M 242 44 L 242 56 M 250 44 L 250 56 M 242 50 L 250 50')
  ];
  return { baseWidth: 300, shapes };
}

function submarine() {
  const shapes = [
    // Aletas de popa e planos de proa
    path('ship-super', 'M 258 27 L 276 13 L 287 19 L 274 37 Z M 258 73 L 276 87 L 287 81 L 274 63 Z'),
    path('ship-super', 'M 62 30 L 76 18 L 86 21 L 76 33 Z M 62 70 L 76 82 L 86 79 L 76 67 Z'),
    // Casco arredondado em formato de charuto
    path('ship-hull', 'M 4 50 C 10 37 34 29 68 29 L 224 29 C 258 31 286 41 296 50 C 286 59 258 69 224 71 L 68 71 C 34 71 10 63 4 50 Z'),
    path('ship-deck', 'M 28 50 C 34 44 48 41 72 41 L 222 41 C 242 42 256 46 266 50 C 256 54 242 58 222 59 L 72 59 C 48 59 34 56 28 50 Z'),
    // Costuras do casco
    path('ship-seam', 'M 96 31 C 102 43 102 57 96 69'),
    path('ship-seam', 'M 118 30 C 124 42 124 58 118 70'),
    path('ship-seam', 'M 198 30 C 192 42 192 58 198 70'),
    path('ship-seam', 'M 220 31 C 214 43 214 57 220 69'),
    // Torre de comando (vela) com escotilha
    rect('ship-super', 144, 24, 36, 52, 16),
    rect('ship-dark', 152, 33, 20, 34, 10),
    circle('ship-dot', 162, 50, 4),
    line('ship-mast', 162, 40, 162, 60)
  ];
  return { baseWidth: 300, shapes };
}

function patrol() {
  const shapes = [
    path('ship-hull', 'M 4 50 C 10 41 24 31 48 27 L 166 27 C 180 29 188 36 192 41 L 196 50 L 192 59 C 188 64 180 71 166 73 L 48 73 C 24 69 10 59 4 50 Z'),
    path('ship-deck', 'M 20 50 C 26 43 36 36 52 33 L 160 33 C 172 35 178 40 181 44 L 184 50 L 181 56 C 178 60 172 65 160 67 L 52 67 C 36 64 26 57 20 50 Z'),
    // Pequeno canhão de proa
    line('ship-barrel', 58, 50, 32, 50),
    rect('ship-super', 52, 43, 14, 14, 5),
    // Cabine e teto com antena
    path('ship-super', 'M 84 34 L 122 34 L 134 40 L 138 50 L 134 60 L 122 66 L 84 66 L 74 60 L 72 50 L 74 40 Z'),
    path('ship-dark', 'M 92 40 L 118 40 L 126 44 L 128 50 L 126 56 L 118 60 L 92 60 L 84 56 L 82 50 L 84 44 Z'),
    circle('ship-dot', 105, 50, 4.5),
    path('ship-marking-line', 'M 105 45 L 105 55 M 100 50 L 110 50'),
    // Equipamentos de popa
    circle('ship-ring', 154, 42, 4.5),
    circle('ship-ring', 154, 58, 4.5)
  ];
  return { baseWidth: 200, shapes };
}

const SHAPE_BUILDERS = {
  carrier,
  battleship,
  destroyer,
  submarine,
  patrol
};
