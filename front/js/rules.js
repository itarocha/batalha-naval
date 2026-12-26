// Regras e utilitários de coordenadas/frota compartilhados pelo front-end.
// O servidor é sempre a fonte da verdade; estas funções servem para UX e validação local.

export const COLUMNS = 'ABCDEFGHIJ'.split('');
export const ROWS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
export const BOARD_SIZE = 10;

export const FLEET_SPEC = [
  { name: 'Porta-aviões', length: 5, quantity: 1 },
  { name: 'Encouraçado', length: 4, quantity: 1 },
  { name: 'Destroier', length: 3, quantity: 1 },
  { name: 'Submarino', length: 3, quantity: 1 },
  { name: 'Barco de patrulha', length: 2, quantity: 1 }
];

export const TOTAL_SHIPS = FLEET_SPEC.reduce((sum, spec) => sum + (spec.quantity ?? 1), 0);
export const TOTAL_CELLS = FLEET_SPEC.reduce(
  (sum, spec) => sum + spec.length * (spec.quantity ?? 1),
  0
);
export const REQUIRED_LENGTHS = FLEET_SPEC
  .flatMap((spec) => Array.from({ length: spec.quantity ?? 1 }, () => spec.length))
  .sort((a, b) => a - b);

export function toCoord(col, row) {
  return `${COLUMNS[col]}${row + 1}`;
}

export function parseCoord(coord) {
  const col = coord.charCodeAt(0) - 65;
  const row = Number.parseInt(coord.slice(1), 10) - 1;
  return { col, row };
}

export function inBounds(col, row) {
  return col >= 0 && col < BOARD_SIZE && row >= 0 && row < BOARD_SIZE;
}

/**
 * Gera as casas de um navio a partir da casa inicial (proa) na orientação H/V.
 * Retorna null se sair do tabuleiro.
 */
export function cellsFrom(startCoord, length, orientation) {
  const { col, row } = parseCoord(startCoord);
  const cells = [];
  for (let i = 0; i < length; i++) {
    const c = col + (orientation === 'H' ? i : 0);
    const r = row + (orientation === 'V' ? i : 0);
    if (!inBounds(c, r)) {
      return null;
    }
    cells.push(toCoord(c, r));
  }
  return cells;
}

export function buildFleet(fleetConfig = FLEET_SPEC) {
  const ships = [];
  let index = 0;
  for (const spec of fleetConfig) {
    const quantity = spec.quantity ?? 1;
    for (let q = 0; q < quantity; q++) {
      ships.push({
        id: `ship-${index}`,
        name: spec.name,
        length: spec.length,
        orientation: 'H',
        cells: null
      });
      index++;
    }
  }
  return ships;
}

export function getOccupied(ships, exceptId = null) {
  const occupied = new Map();
  for (const ship of ships) {
    if (!ship.cells || ship.id === exceptId) {
      continue;
    }
    for (const cell of ship.cells) {
      occupied.set(cell, ship.id);
    }
  }
  return occupied;
}

export function shipAtCell(ships, coord) {
  return ships.find((ship) => ship.cells && ship.cells.includes(coord)) || null;
}

export function allShipsPlaced(ships) {
  return ships.length === TOTAL_SHIPS && ships.every((ship) => ship.cells && ship.cells.length === ship.length);
}

function isStraightContiguous(cells, length) {
  if (length === 1) {
    return true;
  }
  const coords = cells.map(parseCoord);
  const sameRow = coords.every((c) => c.row === coords[0].row);
  const sameCol = coords.every((c) => c.col === coords[0].col);
  if (!sameRow && !sameCol) {
    return false;
  }
  const values = sameRow ? coords.map((c) => c.col) : coords.map((c) => c.row);
  const min = Math.min(...values);
  const max = Math.max(...values);
  return max - min === length - 1;
}

/**
 * Validação local espelhando as regras do servidor.
 */
export function validateFleet(ships) {
  if (!ships || ships.length !== TOTAL_SHIPS) {
    return { valid: false, message: `A frota deve ter exatamente ${TOTAL_SHIPS} navios.` };
  }
  const lengths = ships.map((ship) => ship.length).sort((a, b) => a - b);
  if (lengths.join(',') !== REQUIRED_LENGTHS.join(',')) {
    return { valid: false, message: 'A frota deve conter 1 navio de 5, 1 de 4, 2 de 3 e 1 de 2 casas.' };
  }
  if (!allShipsPlaced(ships)) {
    return { valid: false, message: 'Posicione todos os navios antes de confirmar.' };
  }
  const used = new Set();
  for (const ship of ships) {
    if (ship.cells.length !== ship.length) {
      return { valid: false, message: `O navio ${ship.name} precisa ocupar ${ship.length} casas.` };
    }
    if (!ship.cells.every((cell) => typeof cell === 'string' && /^[A-J](10|[1-9])$/.test(cell))) {
      return { valid: false, message: 'Há uma coordenada inválida no posicionamento.' };
    }
    if (new Set(ship.cells).size !== ship.cells.length) {
      return { valid: false, message: 'Um navio não pode ocupar a mesma casa duas vezes.' };
    }
    if (!isStraightContiguous(ship.cells, ship.length)) {
      return { valid: false, message: `O navio ${ship.name} deve ficar na horizontal ou vertical, sem espaços.` };
    }
    for (const cell of ship.cells) {
      if (used.has(cell)) {
        return { valid: false, message: `Dois navios não podem ocupar a mesma casa (${cell}).` };
      }
      used.add(cell);
    }
  }
  return { valid: true, message: '' };
}

function randomInt(max) {
  return Math.floor(Math.random() * max);
}

/**
 * Gera um posicionamento aleatório válido para os comprimentos informados.
 * Retorna um array de arrays de casas (na ordem dos navios) ou null se falhar.
 */
export function generateRandomPlacement(lengths) {
  for (let attempt = 0; attempt < 600; attempt++) {
    const occupied = new Set();
    const result = [];
    let ok = true;
    for (const length of lengths) {
      let placed = false;
      for (let tries = 0; tries < 400; tries++) {
        const orientation = Math.random() < 0.5 ? 'H' : 'V';
        const start = toCoord(randomInt(BOARD_SIZE), randomInt(BOARD_SIZE));
        const cells = cellsFrom(start, length, orientation);
        if (!cells || cells.some((cell) => occupied.has(cell))) {
          continue;
        }
        cells.forEach((cell) => occupied.add(cell));
        result.push(cells);
        placed = true;
        break;
      }
      if (!placed) {
        ok = false;
        break;
      }
    }
    if (ok) {
      return result;
    }
  }
  return null;
}

export function formatPercent(value) {
  return `${Math.round((Number(value) || 0) * 100)}%`;
}
