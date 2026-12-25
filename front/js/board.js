// Componente de grade 10x10 reutilizado no posicionamento e na partida.
// Cria cabeçalhos A–J / 1–10, células acessíveis, silhuetas de navios e efeitos visuais.
import { COLUMNS, ROWS, toCoord, parseCoord } from './rules.js';

const STATE_LABELS = {
  '': 'não atingida',
  miss: 'água — erro',
  hit: 'acerto em navio',
  sunk: 'navio afundado'
};

const STATE_MARKS = {
  '': '',
  miss: '✕',
  hit: '✸',
  sunk: '✹'
};

const STATE_TAGS = {
  '': '',
  miss: 'ÁGUA',
  hit: 'ACERTO',
  sunk: 'AFUND.'
};

const ORTHOGONAL = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0]
};

export class Board {
  constructor(mount, { id = 'board', ariaLabel = 'Tabuleiro', interactive = false, onCellClick = null } = {}) {
    this.id = id;
    this.interactive = Boolean(interactive);
    this.onCellClick = onCellClick;
    this.cells = new Map();
    this.unavailable = new Set();
    this.state = new Map();
    this.root = document.createElement('div');
    this.root.className = 'board';
    this.root.dataset.board = id;
    this.grid = document.createElement('div');
    this.grid.className = 'board-grid';
    this.grid.setAttribute('role', 'grid');
    this.grid.setAttribute('aria-label', ariaLabel);
    this.grid.style.setProperty('--size', '10');
    this.root.appendChild(this.grid);

    this.#build();
    this.setInteractive(this.interactive);
    this.grid.addEventListener('keydown', (event) => this.#onKeyDown(event));
    mount.appendChild(this.root);
  }

  #build() {
    const corner = document.createElement('div');
    corner.className = 'axis-corner';
    corner.setAttribute('aria-hidden', 'true');
    corner.style.gridColumn = '1';
    corner.style.gridRow = '1';
    this.grid.appendChild(corner);

    COLUMNS.forEach((col, c) => {
      const label = document.createElement('div');
      label.className = 'axis-label axis-col';
      label.textContent = col;
      label.setAttribute('aria-hidden', 'true');
      label.style.gridColumn = String(c + 2);
      label.style.gridRow = '1';
      this.grid.appendChild(label);
    });

    ROWS.forEach((rowNumber, r) => {
      const label = document.createElement('div');
      label.className = 'axis-label axis-row';
      label.textContent = String(rowNumber);
      label.setAttribute('aria-hidden', 'true');
      label.style.gridColumn = '1';
      label.style.gridRow = String(r + 2);
      this.grid.appendChild(label);

      COLUMNS.forEach((_, c) => {
        const coord = toCoord(c, r);
        const cell = document.createElement('button');
        cell.type = 'button';
        cell.className = 'cell';
        cell.dataset.coord = coord;
        cell.dataset.state = '';
        cell.style.gridColumn = String(c + 2);
        cell.style.gridRow = String(r + 2);
        cell.setAttribute('aria-label', `Coordenada ${coord}, ${STATE_LABELS['']}`);
        cell.tabIndex = -1;

        const mark = document.createElement('span');
        mark.className = 'cell-mark';
        mark.setAttribute('aria-hidden', 'true');
        const tag = document.createElement('span');
        tag.className = 'cell-tag';
        tag.setAttribute('aria-hidden', 'true');
        cell.append(mark, tag);

        cell.addEventListener('click', () => {
          if (!this.interactive || cell.disabled) {
            return;
          }
          this.onCellClick?.(coord);
        });

        this.cells.set(coord, cell);
        this.grid.appendChild(cell);
      });
    });
  }

  cellElement(coord) {
    return this.cells.get(coord) || null;
  }

  /**
   * Define o estado visual de uma célula: '', 'miss', 'hit' ou 'sunk'.
   */
  setCellState(coord, state) {
    const cell = this.cells.get(coord);
    if (!cell) {
      return;
    }
    const normalized = state in STATE_LABELS ? state : '';
    this.state.set(coord, normalized);
    cell.dataset.state = normalized;
    const mark = cell.querySelector('.cell-mark');
    const tag = cell.querySelector('.cell-tag');
    if (mark) {
      mark.textContent = STATE_MARKS[normalized];
    }
    if (tag) {
      tag.textContent = STATE_TAGS[normalized];
    }
    cell.setAttribute('aria-label', `Coordenada ${coord}, ${STATE_LABELS[normalized]}`);
    this.#syncCellInteractivity(cell);
  }

  getCellState(coord) {
    return this.state.get(coord) || '';
  }

  /**
   * Células já atingidas/não disponíveis não podem ser clicadas de novo.
   */
  markUnavailable(coord, unavailable = true) {
    const cell = this.cells.get(coord);
    if (!cell) {
      return;
    }
    if (unavailable) {
      this.unavailable.add(coord);
    } else {
      this.unavailable.delete(coord);
    }
    this.#syncCellInteractivity(cell);
  }

  #syncCellInteractivity(cell) {
    const blocked = !this.interactive || this.unavailable.has(cell.dataset.coord);
    cell.disabled = blocked;
    cell.classList.toggle('is-blocked', this.unavailable.has(cell.dataset.coord));
    if (blocked) {
      cell.tabIndex = -1;
    }
  }

  setInteractive(interactive) {
    this.interactive = Boolean(interactive);
    this.root.classList.toggle('is-interactive', this.interactive);
    for (const cell of this.cells.values()) {
      this.#syncCellInteractivity(cell);
    }
    if (this.interactive) {
      this.#ensureRovingTabIndex();
    }
  }

  #ensureRovingTabIndex() {
    const available = [...this.cells.values()].filter((cell) => !cell.disabled);
    if (available.length === 0) {
      return;
    }
    const anyTabbable = available.some((cell) => cell.tabIndex === 0);
    if (!anyTabbable) {
      available[0].tabIndex = 0;
    }
  }

  #onKeyDown(event) {
    const cell = event.target.closest('.cell');
    if (!cell || !this.interactive || cell.disabled) {
      return;
    }
    const delta = ORTHOGONAL[event.key];
    if (!delta) {
      return;
    }
    const { col, row } = parseCoord(cell.dataset.coord);
    let c = col + delta[0];
    let r = row + delta[1];
    while (c >= 0 && c < 10 && r >= 0 && r < 10) {
      const next = this.cellElement(toCoord(c, r));
      if (next && !next.disabled) {
        event.preventDefault();
        this.#moveFocus(next);
        return;
      }
      c += delta[0];
      r += delta[1];
    }
  }

  #moveFocus(next) {
    for (const cell of this.cells.values()) {
      cell.tabIndex = -1;
    }
    next.tabIndex = 0;
    next.focus({ preventScroll: false });
  }

  focusCell(coord) {
    const cell = this.cellElement(coord);
    if (cell && !cell.disabled) {
      this.#moveFocus(cell);
    }
  }

  /**
   * Remove qualquer estado visual deixando a grade limpa.
   */
  clearStates() {
    this.state.clear();
    this.unavailable.clear();
    for (const cell of this.cells.values()) {
      this.setCellState(cell.dataset.coord, '');
    }
    if (this.interactive) {
      this.#ensureRovingTabIndex();
    }
  }

  clear() {
    this.clearStates();
    this.clearShips();
  }

  clearShips() {
    for (const overlay of this.grid.querySelectorAll('.ship-overlay')) {
      overlay.remove();
    }
  }

  /**
   * Desenha as silhuetas dos navios sobre a grade.
   * ships: [{ name, length, cells, sunk?, preview?, invalid?, hitCells? }]
   */
  renderShips(ships = []) {
    this.clearShips();
    for (const ship of ships) {
      if (!ship || !Array.isArray(ship.cells) || ship.cells.length === 0) {
        continue;
      }
      const cells = ship.cells;
      const length = ship.length || cells.length;
      const coords = cells.map((coord) => parseCoord(coord));
      const horizontal = coords.every((p) => p.row === coords[0].row);
      const startCol = Math.min(...coords.map((p) => p.col));
      const startRow = Math.min(...coords.map((p) => p.row));

      const overlay = document.createElement('div');
      overlay.className = 'ship-overlay';
      overlay.dataset.shipLength = String(length);
      overlay.dataset.orientation = horizontal ? 'H' : 'V';
      if (ship.sunk) {
        overlay.classList.add('is-sunk');
      }
      if (ship.preview) {
        overlay.classList.add('is-preview');
      }
      if (ship.invalid) {
        overlay.classList.add('is-invalid');
      }
      if (horizontal) {
        overlay.style.gridColumn = `${startCol + 2} / span ${Math.max(1, length)}`;
        overlay.style.gridRow = String(startRow + 2);
      } else {
        overlay.style.gridColumn = String(startCol + 2);
        overlay.style.gridRow = `${startRow + 2} / span ${Math.max(1, length)}`;
      }

      for (let i = 0; i < length; i++) {
        const segment = document.createElement('span');
        segment.className = 'ship-seg';
        segment.style.setProperty('--seg', String(i));
        if (length === 1) {
          segment.classList.add('seg-single');
        } else if (i === 0) {
          segment.classList.add('seg-bow');
        } else if (i === length - 1) {
          segment.classList.add('seg-stern');
        } else {
          segment.classList.add('seg-body');
        }
        overlay.appendChild(segment);
      }
      this.grid.appendChild(overlay);
    }
  }

  /**
   * Anima a grade inteira (usado em impactos). Respeita prefers-reduced-motion via CSS.
   */
  shake(duration = 400) {
    if (!this.root.isConnected) {
      return;
    }
    this.grid.classList.remove('shake');
    void this.grid.offsetWidth;
    this.grid.style.setProperty('--shake-dur', `${duration}ms`);
    this.grid.classList.add('shake');
    window.setTimeout(() => {
      this.grid.classList.remove('shake');
      this.grid.style.removeProperty('--shake-dur');
    }, duration + 60);
  }
}
