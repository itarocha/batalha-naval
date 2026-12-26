// Fase de posicionamento: doca, arrastar/soltar, girar, aleatório, limpar e confirmar.
import { Board } from './board.js';
import { sound } from './audio.js';
import {
  buildFleet,
  cellsFrom,
  generateRandomPlacement,
  getOccupied,
  inBounds,
  parseCoord,
  shipAtCell,
  toCoord,
  validateFleet
} from './rules.js';

const DRAG_THRESHOLD = 6;
const ORIENTATION_LABEL = { H: 'horizontal', V: 'vertical' };

export class PlacementController {
  #boundMove;
  #boundUp;
  #boundCancel;

  constructor({ elements, send, notify }) {
    this.els = elements;
    this.send = send;
    this.notify = notify;

    this.active = false;
    this.confirmed = false;
    this.sending = false;
    this.opponentReady = false;
    this.ships = [];
    this.selectedId = null;
    this.preview = null;
    this.previewKey = '';
    this.drag = null;
    this.suppressClick = false;

    this.board = new Board(elements.boardMount, {
      id: 'placement-board',
      ariaLabel: 'Grade de posicionamento da sua frota (A a J, linhas 1 a 10)',
      interactive: true,
      onCellClick: (coord) => this.#handleCellClick(coord)
    });

    this.#bindEvents();
  }

  // ------------------------------------------------------------------
  // Ciclo de vida
  // ------------------------------------------------------------------

  getPlacedShips() {
    return this.ships
      .filter((ship) => ship.cells && ship.cells.length === ship.length)
      .map((ship) => ({
        name: ship.name,
        length: ship.length,
        cells: [...ship.cells]
      }));
  }

  /**
   * Inicia (ou reinicia, após revanche) a fase de posicionamento.
   */
  start(fleetConfig) {
    this.active = true;
    this.confirmed = false;
    this.sending = false;
    this.opponentReady = false;
    this.selectedId = null;
    this.preview = null;
    this.previewKey = '';
    this.#cancelDrag();
    this.ships = buildFleet(fleetConfig && fleetConfig.length ? fleetConfig : undefined);
    this.#hideError();
    this.board.clear();
    this.board.setInteractive(true);
    this.board.root.classList.remove('is-locked');
    this.els.confirmed.hidden = true;
    this.els.phaseBadge.textContent = 'Posicionando frota';
    this.#renderBoard();
    this.#renderDock();
    this.#updateUI();
    this.#setStatus('Selecione um navio na doca ou arraste-o para a grade.');
  }

  stop() {
    this.active = false;
    this.#cancelDrag();
    this.preview = null;
    this.previewKey = '';
    this.board.setInteractive(false);
  }

  onFleetAccepted() {
    this.sending = false;
    this.confirmed = true;
    this.selectedId = null;
    this.preview = null;
    this.previewKey = '';
    this.#cancelDrag();
    this.#hideError();
    this.board.setInteractive(false);
    this.board.root.classList.add('is-locked');
    this.#renderBoard();
    this.#renderDock();
    this.#updateUI();
    this.els.phaseBadge.textContent = 'Frota confirmada';
    this.els.confirmed.hidden = false;
    this.#refreshWaitingText();
    this.#setStatus('Frota confirmada. Aguardando adversário…');
    sound.confirm();
  }

  onOpponentReady() {
    this.opponentReady = true;
    if (this.active && this.confirmed) {
      this.#refreshWaitingText();
    } else if (this.active) {
      this.#setStatus('O adversário já confirmou a frota. Confirme a sua para começar.');
    }
  }

  onServerError(message) {
    this.sending = false;
    if (this.confirmed) {
      return;
    }
    this.#showError(message);
    this.board.setInteractive(true);
    this.#renderDock();
    this.#updateUI();
    sound.error();
    this.notify?.(message, 'error');
  }

  // ------------------------------------------------------------------
  // Eventos
  // ------------------------------------------------------------------

  #bindEvents() {
    this.els.btnRotate.addEventListener('click', () => {
      this.#rotateSelected();
    });

    this.els.btnRandom.addEventListener('click', () => {
      this.#placeRandom();
    });

    this.els.btnClear.addEventListener('click', () => {
      if (this.#isLocked()) {
        return;
      }
      this.#cancelDrag();
      this.ships.forEach((ship) => {
        ship.cells = null;
      });
      this.selectedId = null;
      this.preview = null;
      this.#hideError();
      this.#renderBoard();
      this.#renderDock();
      this.#updateUI();
      this.#setStatus('Grade limpa. Selecione um navio para posicionar.');
      sound.click();
    });

    this.els.btnConfirm.addEventListener('click', () => {
      this.#confirmFleet();
    });

    // Doca: clique seleciona/remove; pointerdown inicia possível arrasto.
    this.els.dock.addEventListener('click', (event) => {
      if (this.suppressClick || this.#isLocked()) {
        return;
      }
      const removeBtn = event.target.closest('.dock-remove');
      if (removeBtn) {
        const item = removeBtn.closest('.dock-item');
        this.#removeFromBoard(item?.dataset.shipId);
        return;
      }
      const selectBtn = event.target.closest('.dock-ship-btn');
      if (selectBtn) {
        const item = selectBtn.closest('.dock-item');
        this.#selectShip(item?.dataset.shipId);
      }
    });

    this.els.dock.addEventListener('pointerdown', (event) => {
      if (this.#isLocked() || event.button > 0 || event.target.closest('.dock-remove')) {
        return;
      }
      const button = event.target.closest('.dock-ship-btn');
      if (!button) {
        return;
      }
      const item = button.closest('.dock-item');
      this.#beginDrag(event, item?.dataset.shipId, 'dock');
    });

    // Grade: hover gera pré-visualização; botão direito gira.
    this.board.grid.addEventListener('pointermove', (event) => {
      if (!this.active || this.#isLocked() || this.drag?.dragging) {
        return;
      }
      if (!this.selectedId) {
        return;
      }
      const coord = this.#cellUnder(event.clientX, event.clientY);
      if (coord) {
        this.#setPreview(coord);
      }
    });

    this.board.grid.addEventListener('pointerleave', () => {
      if (this.drag?.dragging) {
        return;
      }
      this.#clearPreview();
    });

    this.board.grid.addEventListener('contextmenu', (event) => {
      if (!this.active || this.#isLocked()) {
        return;
      }
      event.preventDefault();
      const cell = event.target.closest('.cell');
      if (!this.selectedId && cell) {
        const placed = shipAtCell(this.ships, cell.dataset.coord);
        if (placed) {
          this.selectedId = placed.id;
          this.#renderDock();
        }
      }
      this.#rotateSelected();
    });

    // Arrasto de navio já posicionado na grade.
    this.board.grid.addEventListener('pointerdown', (event) => {
      if (!this.active || this.#isLocked() || event.button > 0) {
        return;
      }
      const cell = event.target.closest('.cell');
      if (!cell) {
        return;
      }
      const ship = shipAtCell(this.ships, cell.dataset.coord);
      if (ship) {
        this.#beginDrag(event, ship.id, 'board');
      }
    });

    // Teclado: R gira, Esc cancela seleção, Delete/Backspace remove o navio selecionado.
    window.addEventListener('keydown', (event) => {
      if (!this.active || this.#isLocked()) {
        return;
      }
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || document.activeElement?.isContentEditable) {
        return;
      }
      if (event.key === 'r' || event.key === 'R') {
        event.preventDefault();
        this.#rotateSelected();
      } else if (event.key === 'Escape') {
        if (this.selectedId) {
          this.#deselect();
        }
      } else if (event.key === 'Delete' || event.key === 'Backspace') {
        if (this.selectedId) {
          event.preventDefault();
          this.#removeFromBoard(this.selectedId);
        }
      }
    });
  }

  // ------------------------------------------------------------------
  // Arrasto (Pointer Events — mouse e toque)
  // ------------------------------------------------------------------

  #beginDrag(event, shipId, origin) {
    if (!shipId || !this.ships.some((ship) => ship.id === shipId)) {
      return;
    }
    this.#detachDragListeners();
    this.drag = {
      shipId,
      origin,
      startX: event.clientX,
      startY: event.clientY,
      pointerId: event.pointerId,
      dragging: false
    };
    this.#boundMove = (e) => this.#onDragMove(e);
    this.#boundUp = (e) => this.#onDragEnd(e, false);
    this.#boundCancel = () => this.#cancelDrag();
    window.addEventListener('pointermove', this.#boundMove, { passive: false });
    window.addEventListener('pointerup', this.#boundUp);
    window.addEventListener('pointercancel', this.#boundCancel);
  }

  #onDragMove(event) {
    const drag = this.drag;
    if (!drag || (event.pointerId !== undefined && drag.pointerId !== event.pointerId)) {
      return;
    }
    if (!drag.dragging) {
      const dist = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY);
      if (dist < DRAG_THRESHOLD) {
        return;
      }
      drag.dragging = true;
      this.selectedId = drag.shipId;
      this.previewKey = '';
      this.els.dock.classList.add('is-dragging');
      document.body.classList.add('is-dragging-ship');
      this.#renderDock();
    }
    if (event.cancelable) {
      event.preventDefault();
    }
    const coord = this.#cellUnder(event.clientX, event.clientY);
    if (coord) {
      this.#setPreview(coord);
    } else {
      this.#clearPreview(true);
    }
  }

  #onDragEnd(event, cancelled) {
    const drag = this.drag;
    if (!drag) {
      return;
    }
    this.#detachDragListeners();
    this.drag = null;
    this.els.dock.classList.remove('is-dragging');
    document.body.classList.remove('is-dragging-ship');

    if (!drag.dragging) {
      // Foi apenas um clique: o evento de clique fará a seleção.
      return;
    }
    // Evita que o clique sintetizado logo após o pointerup seja tratado como clique comum.
    this.suppressClick = true;
    window.setTimeout(() => {
      this.suppressClick = false;
    }, 0);
    const ship = this.#ship(drag.shipId);
    if (!ship) {
      this.preview = null;
      this.previewKey = '';
      this.#renderBoard();
      this.#updateUI();
      return;
    }

    if (cancelled) {
      this.#clearPreview();
      this.#renderBoard();
      this.#updateUI();
      return;
    }

    const coord = this.#cellUnder(event.clientX, event.clientY);
    if (coord) {
      const result = this.#previewFor(coord, ship);
      if (result.valid) {
        this.#placeShip(ship, result.cells);
        return;
      }
      this.#clearPreview(true);
      this.#renderBoard();
      this.#updateUI();
      this.#feedbackError(`Posição inválida: ${result.reason}.`);
      return;
    }

    // Solto fora da grade: se veio do tabuleiro, volta para a doca.
    this.#clearPreview(true);
    if (drag.origin === 'board') {
      ship.cells = null;
      this.selectedId = ship.id;
      this.#renderBoard();
      this.#renderDock();
      this.#updateUI();
      this.#setStatus(`${ship.name} removido para a doca.`);
      sound.click();
    } else {
      this.#renderBoard();
      this.#renderDock();
      this.#updateUI();
      this.#refreshStatusHint();
    }
  }

  #detachDragListeners() {
    if (this.#boundMove) {
      window.removeEventListener('pointermove', this.#boundMove);
    }
    if (this.#boundUp) {
      window.removeEventListener('pointerup', this.#boundUp);
    }
    if (this.#boundCancel) {
      window.removeEventListener('pointercancel', this.#boundCancel);
    }
    this.#boundMove = null;
    this.#boundUp = null;
    this.#boundCancel = null;
  }

  #cancelDrag() {
    this.#detachDragListeners();
    this.drag = null;
    this.els.dock.classList.remove('is-dragging');
    document.body.classList.remove('is-dragging-ship');
  }

  #cellUnder(x, y) {
    const element = document.elementFromPoint(x, y);
    const cell = element?.closest?.('.cell');
    if (!cell || !this.board.grid.contains(cell)) {
      return null;
    }
    return cell.dataset.coord || null;
  }

  // ------------------------------------------------------------------
  // Seleção, pré-visualização e posicionamento
  // ------------------------------------------------------------------

  #ship(shipId) {
    return this.ships.find((ship) => ship.id === shipId) || null;
  }

  #selectShip(shipId) {
    const ship = this.#ship(shipId);
    if (!ship || this.#isLocked()) {
      return;
    }
    if (this.selectedId === ship.id) {
      // Clicar de novo na doca mantém selecionado; não há efeito colateral.
      return;
    }
    this.#hideError();
    this.selectedId = ship.id;
    this.#clearPreview(true);
    this.#renderDock();
    this.#renderBoard();
    this.#updateUI();
    if (ship.cells) {
      this.#setStatus(`${ship.name} selecionado (${ORIENTATION_LABEL[ship.orientation]}). Clique em outra casa para movê-lo, gire com R ou retire-o do tabuleiro.`);
    } else {
      this.#setStatus(`${ship.name} selecionado (${ORIENTATION_LABEL[ship.orientation]}). Passe o ponteiro sobre a grade e clique para posicionar.`);
    }
    sound.click();
  }

  #deselect() {
    this.selectedId = null;
    this.#clearPreview(true);
    this.#renderDock();
    this.#renderBoard();
    this.#updateUI();
    this.#setStatus('Selecione um navio na doca ou arraste-o para a grade.');
  }

  #rotateSelected() {
    if (this.#isLocked()) {
      return;
    }
    const ship = this.#ship(this.selectedId);
    if (!ship) {
      this.#setStatus('Selecione um navio para girar.');
      return;
    }
    ship.orientation = ship.orientation === 'H' ? 'V' : 'H';
    this.#hideError();
    this.#clearPreview(true);
    this.#renderDock();
    this.#renderBoard();
    this.#updateUI();
    this.#setStatus(`${ship.name} agora está na ${ORIENTATION_LABEL[ship.orientation]}.`);
    sound.click();
  }

  #isLocked() {
    return this.confirmed || this.sending;
  }

  #previewFor(coord, ship) {
    const cells = cellsFrom(coord, ship.length, ship.orientation);
    if (!cells) {
      const partial = this.#partialCells(coord, ship.length, ship.orientation);
      return { valid: false, cells: partial, reason: 'o navio sairia do tabuleiro' };
    }
    const occupied = getOccupied(this.ships, ship.id);
    if (cells.some((cell) => occupied.has(cell))) {
      return { valid: false, cells, reason: 'há outro navio nessa área' };
    }
    return { valid: true, cells, reason: '' };
  }

  #partialCells(coord, length, orientation) {
    const { col, row } = parseCoord(coord);
    const cells = [];
    for (let i = 0; i < length; i++) {
      const c = col + (orientation === 'H' ? i : 0);
      const r = row + (orientation === 'V' ? i : 0);
      if (inBounds(c, r)) {
        cells.push(toCoord(c, r));
      }
    }
    return cells;
  }

  #setPreview(coord) {
    const ship = this.#ship(this.selectedId);
    if (!ship) {
      return;
    }
    const key = `${ship.id}:${ship.orientation}:${coord}`;
    if (key === this.previewKey) {
      return;
    }
    this.previewKey = key;
    const result = this.#previewFor(coord, ship);
    this.preview = {
      shipId: ship.id,
      cells: result.cells,
      valid: result.valid,
      reason: result.reason
    };
    this.#renderBoard();
    if (result.valid) {
      const first = result.cells[0];
      const last = result.cells[result.cells.length - 1];
      this.#setStatus(`${ship.name}: ${first} até ${last}. Clique ou solte para posicionar.`);
    } else {
      this.#setStatus(`Posição inválida: ${result.reason}.`);
    }
  }

  #clearPreview(silent = false) {
    if (!this.preview && !this.previewKey) {
      return;
    }
    this.preview = null;
    this.previewKey = '';
    this.#renderBoard();
    if (!silent && this.active && this.selectedId) {
      this.#refreshStatusHint();
    }
  }

  #handleCellClick(coord) {
    if (!this.active || this.#isLocked() || this.suppressClick) {
      return;
    }
    this.#hideError();
    const clickedShip = shipAtCell(this.ships, coord);

    if (this.selectedId) {
      const selected = this.#ship(this.selectedId);
      if (!selected) {
        this.selectedId = null;
        return;
      }
      if (clickedShip && clickedShip.id === selected.id) {
        this.#deselect();
        return;
      }
      if (clickedShip && clickedShip.id !== selected.id) {
        this.#selectShip(clickedShip.id);
        return;
      }
      const result = this.#previewFor(coord, selected);
      if (result.valid) {
        this.#placeShip(selected, result.cells);
      } else {
        this.#feedbackError(`Não é possível posicionar ${selected.name} aí: ${result.reason}.`);
      }
      return;
    }

    if (clickedShip) {
      this.#selectShip(clickedShip.id);
      return;
    }
    this.#setStatus('Escolha um navio na doca (ou arraste-o) para posicionar na grade.');
  }

  #placeShip(ship, cells) {
    this.#cancelDrag();
    ship.cells = [...cells];
    if (cells.length > 1) {
      const a = parseCoord(cells[0]);
      const b = parseCoord(cells[1]);
      ship.orientation = a.row === b.row ? 'H' : 'V';
    }
    this.selectedId = null;
    this.preview = null;
    this.previewKey = '';
    this.#hideError();
    this.#renderBoard();
    this.#renderDock();
    this.#updateUI();
    const first = cells[0];
    const last = cells[cells.length - 1];
    this.#setStatus(`${ship.name} posicionado em ${cells.length === 1 ? first : `${first}–${last}`}.`);
    sound.click();
  }

  #removeFromBoard(shipId) {
    if (this.#isLocked()) {
      return;
    }
    const ship = this.#ship(shipId);
    if (!ship || !ship.cells) {
      return;
    }
    ship.cells = null;
    if (this.selectedId === ship.id) {
      this.selectedId = null;
    }
    this.preview = null;
    this.previewKey = '';
    this.#cancelDrag();
    this.#hideError();
    this.#renderBoard();
    this.#renderDock();
    this.#updateUI();
    this.#setStatus(`${ship.name} voltou para a doca.`);
    sound.click();
  }

  #placeRandom() {
    if (this.#isLocked()) {
      return;
    }
    const lengths = this.ships.map((ship) => ship.length);
    let placement = null;
    for (let attempt = 0; attempt < 8 && !placement; attempt++) {
      placement = generateRandomPlacement(lengths);
    }
    if (!placement) {
      this.#feedbackError('Não foi possível gerar um posicionamento aleatório. Tente novamente.');
      return;
    }
    this.#cancelDrag();
    this.ships.forEach((ship, index) => {
      const cells = placement[index];
      ship.cells = [...cells];
      if (cells.length > 1) {
        const a = parseCoord(cells[0]);
        const b = parseCoord(cells[1]);
        ship.orientation = a.row === b.row ? 'H' : 'V';
      }
    });
    this.selectedId = null;
    this.preview = null;
    this.previewKey = '';
    this.#hideError();
    this.#renderBoard();
    this.#renderDock();
    this.#updateUI();
    this.#setStatus('Posicionamento aleatório aplicado. Você pode mover, girar, retirar ou limpar os navios antes de confirmar.');
    sound.click();
  }

  #confirmFleet() {
    if (this.#isLocked()) {
      return;
    }
    this.#cancelDrag();
    this.preview = null;
    this.previewKey = '';
    const validation = validateFleet(this.ships);
    if (!validation.valid) {
      this.#feedbackError(validation.message);
      return;
    }
    const payload = this.ships.map((ship) => ({
      length: ship.length,
      cells: [...ship.cells]
    }));
    this.sending = true;
    this.selectedId = null;
    this.#hideError();
    this.board.setInteractive(false);
    this.#renderDock();
    this.#renderBoard();
    this.#updateUI();
    this.#setStatus('Enviando frota para o servidor…');
    try {
      this.send({ type: 'place_fleet', ships: payload });
    } catch (error) {
      this.onServerError('Sem conexão com o servidor. Não foi possível confirmar a frota.');
    }
  }

  // ------------------------------------------------------------------
  // Renderização
  // ------------------------------------------------------------------

  #renderBoard() {
    const overlays = [];
    for (const ship of this.ships) {
      if (!ship.cells || ship.cells.length === 0) {
        continue;
      }
      overlays.push({
        name: ship.name,
        length: ship.cells.length,
        cells: [...ship.cells],
        selected: ship.id === this.selectedId
      });
    }
    if (this.preview && this.preview.cells.length > 0) {
      overlays.push({
        name: 'prévia',
        length: this.preview.cells.length,
        cells: [...this.preview.cells],
        preview: true,
        invalid: !this.preview.valid
      });
    }
    this.board.renderShips(overlays);
  }

  #renderDock() {
    const dock = this.els.dock;
    dock.replaceChildren();
    const locked = this.#isLocked();

    for (const ship of this.ships) {
      const placed = Boolean(ship.cells && ship.cells.length === ship.length);
      const selected = ship.id === this.selectedId;

      const item = document.createElement('li');
      item.className = 'dock-item';
      item.dataset.shipId = ship.id;
      item.classList.toggle('is-placed', placed);
      item.classList.toggle('is-selected', selected);

      const selectBtn = document.createElement('button');
      selectBtn.type = 'button';
      selectBtn.className = 'dock-ship-btn';
      selectBtn.disabled = locked;
      selectBtn.setAttribute('aria-pressed', String(selected));
      selectBtn.setAttribute(
        'aria-label',
        `${ship.name}, ${ship.length} ${ship.length === 1 ? 'casa' : 'casas'}, ${ORIENTATION_LABEL[ship.orientation]}${placed ? ', no tabuleiro' : ', na doca'}. Clique para selecionar.`
      );

      const mini = document.createElement('span');
      mini.className = 'mini-ship';
      mini.dataset.orientation = ship.orientation;
      mini.setAttribute('aria-hidden', 'true');
      for (let i = 0; i < ship.length; i++) {
        const seg = document.createElement('i');
        seg.className = 'mini-seg';
        segmentShape(seg, i, ship.length);
        mini.appendChild(seg);
      }

      const info = document.createElement('span');
      info.className = 'dock-info';
      const name = document.createElement('strong');
      name.textContent = ship.name;
      const meta = document.createElement('small');
      meta.textContent = `${ship.length} ${ship.length === 1 ? 'casa' : 'casas'} · ${ORIENTATION_LABEL[ship.orientation]}`;
      info.append(name, meta);

      const state = document.createElement('span');
      state.className = 'dock-state';
      state.textContent = placed ? '✓ ' + (ship.cells.length === 1 ? ship.cells[0] : `${ship.cells[0]}–${ship.cells[ship.cells.length - 1]}`) : 'Na doca';

      selectBtn.append(mini, info, state);
      item.appendChild(selectBtn);

      if (placed && !locked) {
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'dock-remove';
        remove.title = `Retirar ${ship.name} do tabuleiro`;
        remove.setAttribute('aria-label', `Retirar ${ship.name} do tabuleiro e voltar para a doca`);
        remove.textContent = '↩';
        item.appendChild(remove);
      }

      dock.appendChild(item);
    }
  }

  #updateUI() {
    const placed = this.ships.filter((ship) => ship.cells && ship.cells.length === ship.length).length;
    const locked = this.#isLocked();
    const validation = validateFleet(this.ships);
    const occupied = this.ships.reduce((sum, ship) => sum + (ship.cells ? ship.cells.length : 0), 0);
    const totalCells = this.ships.reduce((sum, ship) => sum + ship.length, 0);

    this.els.counter.textContent = `${placed} / ${this.ships.length} navios posicionados`;
    this.els.cellsMeta.textContent = `${occupied} / ${totalCells} casas ocupadas`;
    this.els.btnConfirm.disabled = locked || !validation.valid;
    this.els.btnRotate.disabled = locked || !this.selectedId;
    this.els.btnRandom.disabled = locked;
    this.els.btnClear.disabled = locked || placed === 0;
    this.els.confirmed.hidden = !this.confirmed;

    if (!this.confirmed) {
      if (!this.active) {
        this.els.phaseBadge.textContent = 'Aguardando';
      } else if (this.sending) {
        this.els.phaseBadge.textContent = 'Enviando frota';
      } else if (this.opponentReady) {
        this.els.phaseBadge.textContent = 'Adversário pronto';
      } else {
        this.els.phaseBadge.textContent = 'Posicionando frota';
      }
    }
  }

  #refreshWaitingText() {
    if (this.opponentReady) {
      this.els.waitingText.innerHTML = '<strong>Adversário pronto!</strong> Iniciando a partida…';
    } else {
      this.els.waitingText.innerHTML = '<strong>Frota confirmada.</strong> Aguardando o adversário confirmar a frota dele…';
    }
  }

  #refreshStatusHint() {
    const ship = this.#ship(this.selectedId);
    if (!ship) {
      this.#setStatus('Selecione um navio na doca ou arraste-o para a grade.');
      return;
    }
    if (ship.cells) {
      this.#setStatus(`${ship.name} selecionado (${ORIENTATION_LABEL[ship.orientation]}). Clique em outra casa para movê-lo, gire com R ou retire-o do tabuleiro.`);
    } else {
      this.#setStatus(`${ship.name} selecionado (${ORIENTATION_LABEL[ship.orientation]}). Passe o ponteiro sobre a grade e clique para posicionar.`);
    }
  }

  #setStatus(message) {
    this.els.status.textContent = message;
    this.els.status.dataset.tone = 'info';
  }

  #feedbackError(message) {
    this.#setStatus(message);
    this.els.status.dataset.tone = 'error';
    this.#showError(message);
    sound.error();
    this.notify?.(message, 'error');
  }

  #showError(message) {
    this.els.error.textContent = message;
    this.els.error.hidden = false;
  }

  #hideError() {
    this.els.error.textContent = '';
    this.els.error.hidden = true;
  }
}

function segmentShape(segment, index, length) {
  if (length === 1) {
    segment.classList.add('seg-single');
  } else if (index === 0) {
    segment.classList.add('seg-bow');
  } else if (index === length - 1) {
    segment.classList.add('seg-stern');
  } else {
    segment.classList.add('seg-body');
  }
}
