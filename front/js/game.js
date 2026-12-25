// Tela de partida: grades de ataque/frota, turnos, resultados, log, HUD, fim de jogo e revanche.
import { Board } from './board.js';
import { sound } from './audio.js';
import { playHit, playMiss, playOverlayEntrance, playSunk, prefersReducedMotion } from './animations.js';
import { formatPercent } from './rules.js';

const RESULT_TO_STATE = { MISS: 'miss', HIT: 'hit', SUNK: 'sunk' };
const MAX_LOG_ENTRIES = 80;

export class GameController {
  constructor({ elements, send, notify, announce, onExitGame }) {
    this.els = elements;
    this.send = send;
    this.notify = notify;
    this.announce = announce;
    this.onExitGame = onExitGame;

    this.active = false;
    this.roomCode = null;
    this.yourTurn = false;
    this.animating = false;
    this.awaitingShot = false;
    this.shots = 0;
    this.hits = 0;
    this.shipsSunk = 0;
    this.ownShips = [];
    this.enemyRevealed = [];
    this.pendingOverlay = null;
    this.overlayShown = false;
    this.rematchYou = false;
    this.rematchOpponent = false;
    this.timers = new Set();
    this.bannerTimer = null;
    this.shotCount = 0;
    this.logSeq = 0;

    this.attackBoard = new Board(elements.attackMount, {
      id: 'attack-board',
      ariaLabel: 'Grade de ataque — frota inimiga. Use as setas para navegar e Enter para disparar.',
      interactive: false,
      onCellClick: (coord) => this.#fire(coord)
    });

    this.ownBoard = new Board(elements.ownMount, {
      id: 'own-board',
      ariaLabel: 'Sua frota — jogadas do adversário. Grade somente de leitura.',
      interactive: false
    });

    elements.btnRematch.addEventListener('click', () => this.#requestRematch());
    elements.btnExitGame.addEventListener('click', () => {
      this.onExitGame?.();
    });
  }

  // ------------------------------------------------------------------
  // Ciclo de partida
  // ------------------------------------------------------------------

  /**
   * Inicia uma partida nova (primeira ou após revanche).
   * ownShips: [{ name, length, cells }] já validados no posicionamento.
   */
  begin({ roomCode, yourTurn, ownShips }) {
    this.#clearTimers();
    this.#hideBanner();
    this.active = true;
    this.roomCode = roomCode;
    this.yourTurn = Boolean(yourTurn);
    this.animating = false;
    this.awaitingShot = false;
    this.shots = 0;
    this.hits = 0;
    this.shipsSunk = 0;
    this.shotCount = 0;
    this.logSeq = 0;
    this.enemyRevealed = [];
    this.pendingOverlay = null;
    this.overlayShown = false;
    this.rematchYou = false;
    this.rematchOpponent = false;
    this.ownShips = (ownShips || []).map((ship) => ({
      name: ship.name,
      length: ship.length,
      cells: [...ship.cells],
      sunk: Boolean(ship.sunk)
    }));

    this.attackBoard.clear();
    this.attackBoard.setInteractive(false);
    this.ownBoard.clear();

    this.els.overlayGameOver.hidden = true;
    this.els.gameoverCard.classList.remove('is-victory', 'is-defeat', 'overlay-entrance');
    this.els.logList.replaceChildren();
    this.els.logCount.textContent = '0 eventos';

    this.#renderOwnFleet();
    this.#updateHud();
    this.#setLastMessage(
      this.yourTurn
        ? 'Você começa! Escolha uma coordenada na grade de ataque.'
        : 'A partida começou. O adversário (host) dispara primeiro.'
    );
    this.#addLog(
      this.yourTurn ? 'Partida iniciada. Você tem o primeiro disparo.' : 'Partida iniciada. O adversário dispara primeiro.',
      'info'
    );
    this.#applyTurnInteractivity();
    if (this.yourTurn) {
      this.#showBanner('SUA VEZ', 'Escolha uma coordenada na grade de ataque.', 'turn-you', 2000);
    } else {
      this.#showBanner('VEZ DO ADVERSÁRIO', 'Aguarde o primeiro disparo inimigo.', 'turn-opponent', 2000);
    }
    this.announce?.(this.yourTurn ? 'Partida iniciada. Sua vez.' : 'Partida iniciada. Vez do adversário.');
  }

  stop() {
    this.active = false;
    this.#clearTimers();
    this.#hideBanner();
    this.attackBoard.setInteractive(false);
    this.ownBoard.setInteractive(false);
  }

  // ------------------------------------------------------------------
  // Comandos e respostas do servidor
  // ------------------------------------------------------------------

  #fire(coord) {
    if (!this.active || !this.yourTurn || this.animating || this.awaitingShot || this.overlayShown) {
      return;
    }
    if (this.attackBoard.getCellState(coord) !== '') {
      return;
    }
    this.awaitingShot = true;
    this.attackBoard.setInteractive(false);
    this.els.attackMeta.textContent = `Disparando em ${coord}…`;
    sound.click();
    try {
      this.send({ type: 'fire', cell: coord });
    } catch (error) {
      this.awaitingShot = false;
      this.handleServerError('Sem conexão com o servidor. O disparo não foi enviado.');
    }
  }

  handleShotResult(payload) {
    if (!this.active) {
      return;
    }
    this.awaitingShot = false;
    this.shotCount += 1;

    const byYou = payload.by === 'you';
    const result = payload.result;
    const board = byYou ? this.attackBoard : this.ownBoard;
    const cell = payload.cell;

    // 1) Estado lógico e visual é aplicado imediatamente.
    if (byYou) {
      this.shots += 1;
      if (result !== 'MISS') {
        this.hits += 1;
      }
      if (result === 'SUNK') {
        this.shipsSunk += 1;
        this.enemyRevealed.push({
          name: 'Navio inimigo',
          length: payload.shipLength || (payload.sunkCells || []).length,
          cells: [...(payload.sunkCells || [])],
          sunk: true
        });
        this.attackBoard.renderShips(this.enemyRevealed);
      }
      this.attackBoard.markUnavailable(cell, true);
    } else if (result === 'SUNK') {
      const sunkCells = payload.sunkCells || [];
      for (const ship of this.ownShips) {
        if (ship.cells.some((c) => sunkCells.includes(c))) {
          ship.sunk = true;
        }
      }
      this.#renderOwnFleet();
    }

    if (result === 'SUNK' && Array.isArray(payload.sunkCells)) {
      for (const sunkCell of payload.sunkCells) {
        board.setCellState(sunkCell, 'sunk');
        if (byYou) {
          this.attackBoard.markUnavailable(sunkCell, true);
        }
      }
    } else {
      board.setCellState(cell, RESULT_TO_STATE[result] || '');
    }

    // 2) Texto, log, banner e som.
    const { message, kind, bannerTitle, bannerDetail } = describeShot(payload, byYou);
    this.#setLastMessage(message);
    this.#addLog(message, kind);
    this.announce?.(message);
    this.#showBanner(bannerTitle, bannerDetail, kind, result === 'SUNK' ? 1700 : 1200);

    if (result === 'MISS') {
      playMiss(board, cell);
      sound.miss();
    } else if (result === 'SUNK') {
      playSunk(board, payload.sunkCells?.length ? payload.sunkCells : [cell]);
      sound.sunk();
    } else {
      playHit(board, cell);
      sound.hit();
    }

    // 3) Estado lógico e HUD são aplicados já; a animação é apenas visual.
    this.animating = true;
    this.attackBoard.setInteractive(false);
    this.yourTurn = payload.gameOver ? false : Boolean(payload.yourTurn);
    this.#updateHud();
    if (payload.gameOver) {
      this.els.attackMeta.textContent = byYou ? 'Frota inimiga destruída!' : 'Sua frota foi destruída.';
    }
    const baseDuration = result === 'SUNK'
      ? 1250 + ((payload.sunkCells?.length || 1) * 90)
      : result === 'HIT' ? 850 : 750;
    const duration = prefersReducedMotion() ? 260 : baseDuration;
    this.#later(() => {
      this.animating = false;
      if (payload.gameOver) {
        this.yourTurn = false;
        this.#updateTurnUi();
        this.#maybeShowGameOver();
        return;
      }
      // Após tiro válido o turno sempre alterna; o servidor confirma em yourTurn.
      this.yourTurn = Boolean(payload.yourTurn);
      this.#updateHud();
      this.#applyTurnInteractivity();
      if (this.yourTurn) {
        this.#showBanner('SUA VEZ', 'Escolha uma coordenada na grade de ataque.', 'turn-you', 1900);
        this.announce?.('Sua vez.');
      } else {
        this.#showBanner('VEZ DO ADVERSÁRIO', 'Aguarde o próximo disparo inimigo.', 'turn-opponent', 1600);
        this.announce?.('Vez do adversário.');
      }
    }, duration);
  }

  handleGameOver(payload) {
    if (!this.active) {
      return;
    }
    this.pendingOverlay = payload;

    // Revela as frotas completas nas duas grades.
    const opponentFleet = Array.isArray(payload.opponentFleet) ? payload.opponentFleet : [];
    const yourFleet = Array.isArray(payload.yourFleet) ? payload.yourFleet : [];
    this.enemyRevealed = opponentFleet.map((ship) => ({
      name: ship.name,
      length: ship.length,
      cells: [...ship.cells],
      sunk: Boolean(ship.sunk)
    }));
    this.attackBoard.renderShips(this.enemyRevealed);
    this.ownShips = yourFleet.map((ship) => ({
      name: ship.name,
      length: ship.length,
      cells: [...ship.cells],
      sunk: Boolean(ship.sunk)
    }));
    this.#renderOwnFleet();
    this.yourTurn = false;
    this.attackBoard.setInteractive(false);
    this.#updateTurnUi();
    this.#maybeShowGameOver();
  }

  handleRematchPending(payload) {
    if (!this.active) {
      return;
    }
    this.rematchYou = Boolean(payload.youRequested);
    this.rematchOpponent = Boolean(payload.opponentRequested);
    this.#renderRematchState();
  }

  handleServerError(message) {
    if (!this.active) {
      return;
    }
    this.awaitingShot = false;
    this.animating = false;
    this.#setLastMessage(message || 'O servidor recusou a ação.');
    this.#addLog(message || 'Ação recusada pelo servidor.', 'error');
    this.notify?.(message || 'Ação recusada pelo servidor.', 'error');
    sound.error();
    if (!this.overlayShown) {
      this.#applyTurnInteractivity();
      this.#updateTurnUi();
    }
  }

  // ------------------------------------------------------------------
  // Revanche e fim de jogo
  // ------------------------------------------------------------------

  #requestRematch() {
    if (!this.overlayShown || this.rematchYou) {
      return;
    }
    this.rematchYou = true;
    this.#renderRematchState();
    sound.click();
    try {
      this.send({ type: 'rematch' });
    } catch (error) {
      this.rematchYou = false;
      this.#renderRematchState();
      this.notify?.('Sem conexão com o servidor. Tente novamente.', 'error');
    }
  }

  #renderRematchState() {
    const button = this.els.btnRematch;
    const status = this.els.rematchStatus;
    if (this.rematchYou) {
      button.disabled = true;
      button.textContent = 'Aguardando adversário…';
      status.textContent = 'Você pediu revanche. Aguardando o adversário…';
      status.dataset.kind = 'waiting';
    } else if (this.rematchOpponent) {
      button.disabled = false;
      button.textContent = '⚔ Revanche';
      status.textContent = 'O adversário quer revanche! Clique em Revanche para começar outra partida.';
      status.dataset.kind = 'pending';
    } else {
      button.disabled = false;
      button.textContent = '⚔ Revanche';
      status.textContent = 'Deseja jogar novamente na mesma sala? Os dois jogadores precisam clicar em Revanche.';
      status.dataset.kind = 'idle';
    }
  }

  #maybeShowGameOver() {
    if (!this.active || this.animating || !this.pendingOverlay || this.overlayShown) {
      return;
    }
    this.overlayShown = true;
    const payload = this.pendingOverlay;
    const won = payload.winner === 'you';
    const stats = payload.stats || {};

    this.els.gameoverCard.classList.toggle('is-victory', won);
    this.els.gameoverCard.classList.toggle('is-defeat', !won);
    this.els.gameoverEmblem.textContent = won ? '✦' : '☠';
    this.els.gameoverTitle.textContent = won ? 'Vitória!' : 'Derrota';
    this.els.gameoverSubtitle.textContent = won
      ? 'Frota inimiga destruída: todos os 5 navios foram afundados.'
      : 'Sua frota foi destruída: o adversário afundou todos os seus navios.';
    this.els.goAccuracy.textContent = formatPercent(stats.yourAccuracy);
    this.els.goShots.textContent = String(stats.yourShots ?? this.shots);
    this.els.goHits.textContent = String(stats.yourHits ?? this.hits);
    this.els.goShips.textContent = `${stats.shipsSunk ?? this.shipsSunk}/5`;
    this.els.goOppShots.textContent = String(stats.opponentShots ?? 0);
    this.els.goOppAccuracy.textContent = formatPercent(stats.opponentAccuracy);
    this.els.gameoverFleetsNote.textContent = won
      ? 'A frota inimiga foi totalmente revelada na grade superior; a sua frota permanece na grade inferior.'
      : 'As duas frotas foram reveladas: veja os navios restantes do adversário na grade superior.';

    this.rematchYou = false;
    this.rematchOpponent = false;
    this.#renderRematchState();

    this.els.overlayGameOver.hidden = false;
    playOverlayEntrance(this.els.gameoverCard);
    this.#addLog(won ? 'Fim de jogo: você venceu!' : 'Fim de jogo: o adversário venceu.', won ? 'success' : 'error');
    this.#setLastMessage(won ? 'Frota inimiga destruída. Você venceu!' : 'Sua frota foi destruída. O adversário venceu.');
    this.announce?.(won ? 'Vitória! Frota inimiga destruída.' : 'Derrota. Sua frota foi destruída.');
    if (won) {
      sound.victory();
    } else {
      sound.defeat();
    }
    this.#updateTurnUi();
    window.setTimeout(() => {
      if (this.overlayShown) {
        this.els.btnRematch.focus({ preventScroll: true });
      }
    }, 60);
  }

  // ------------------------------------------------------------------
  // Renderização e HUD
  // ------------------------------------------------------------------

  #renderOwnFleet() {
    this.ownBoard.renderShips(this.ownShips);
  }

  #setLastMessage(message) {
    this.els.lastMessage.textContent = message;
  }

  #addLog(message, kind = 'info') {
    const item = document.createElement('li');
    item.className = `log-entry log-${kind}`;
    const index = document.createElement('span');
    index.className = 'log-index';
    this.logSeq += 1;
    index.textContent = String(this.logSeq).padStart(2, '0');
    const text = document.createElement('span');
    text.className = 'log-text';
    text.textContent = message;
    item.append(index, text);
    this.els.logList.appendChild(item);
    while (this.els.logList.children.length > MAX_LOG_ENTRIES) {
      this.els.logList.firstElementChild?.remove();
    }
    this.els.logList.scrollTop = this.els.logList.scrollHeight;
    this.els.logCount.textContent = `${this.els.logList.children.length} ${this.els.logList.children.length === 1 ? 'evento' : 'eventos'}`;
  }

  #updateHud() {
    this.els.statAccuracy.textContent = formatPercent(this.shots > 0 ? this.hits / this.shots : 0);
    this.els.statShips.textContent = String(this.shipsSunk);
    this.els.statShots.textContent = String(this.shots);
    this.els.statHits.textContent = String(this.hits);
    this.#updateTurnUi();
  }

  #updateTurnUi() {
    let state = 'waiting';
    let label = 'Aguardando';
    let title = 'Aguardando';
    let detail = 'A partida vai começar em instantes.';
    let attackMeta = 'Aguarde sua vez';

    if (this.overlayShown) {
      state = 'finished';
      label = 'Partida encerrada';
      title = 'Partida encerrada';
      detail = 'Confira o relatório e escolha revanche ou sair.';
      attackMeta = 'Fim de jogo';
    } else if (this.animating || this.awaitingShot) {
      state = 'waiting';
      label = 'Aguardando';
      title = this.animating ? 'Resolvendo disparo…' : 'Enviando disparo…';
      detail = this.animating
        ? 'O resultado do tiro está sendo aplicado nas grades.'
        : 'Aguardando a confirmação do servidor.';
      attackMeta = title;
    } else if (this.yourTurn) {
      state = 'you';
      label = 'Sua vez';
      title = 'Sua vez de disparar';
      detail = 'Escolha uma coordenada na grade de ataque.';
      attackMeta = 'Sua vez — clique em uma coordenada';
    } else {
      state = 'opponent';
      label = 'Vez do adversário';
      title = 'Vez do adversário';
      detail = 'Aguarde o adversário escolher o tiro dele.';
      attackMeta = 'Aguarde o disparo do adversário';
    }

    this.els.turnPill.dataset.turn = state;
    this.els.turnText.textContent = label;
    this.els.turnCard.dataset.turn = state;
    this.els.turnCardTitle.textContent = title;
    this.els.turnCardDetail.textContent = detail;
    this.els.attackMeta.textContent = attackMeta;
  }

  #applyTurnInteractivity() {
    const canShoot = this.active
      && this.yourTurn
      && !this.animating
      && !this.awaitingShot
      && !this.overlayShown;
    this.attackBoard.setInteractive(canShoot);
  }

  #showBanner(title, detail, kind = 'info', duration = 1500) {
    const banner = this.els.eventBanner;
    this.els.eventBannerTitle.textContent = title;
    this.els.eventBannerDetail.textContent = detail;
    banner.dataset.kind = kind;
    banner.classList.remove('is-visible');
    void banner.offsetWidth;
    banner.classList.add('is-visible');
    if (this.bannerTimer) {
      window.clearTimeout(this.bannerTimer);
    }
    this.bannerTimer = window.setTimeout(() => {
      banner.classList.remove('is-visible');
      this.bannerTimer = null;
    }, prefersReducedMotion() ? Math.min(duration, 900) : duration);
  }

  #hideBanner() {
    if (this.bannerTimer) {
      window.clearTimeout(this.bannerTimer);
      this.bannerTimer = null;
    }
    this.els.eventBanner.classList.remove('is-visible');
  }

  #later(fn, ms) {
    const id = window.setTimeout(() => {
      this.timers.delete(id);
      fn();
    }, ms);
    this.timers.add(id);
  }

  #clearTimers() {
    for (const id of this.timers) {
      window.clearTimeout(id);
    }
    this.timers.clear();
  }
}

// ----------------------------------------------------------------------
// Mensagens por perspectiva
// ----------------------------------------------------------------------

function describeShot(payload, byYou) {
  const cell = payload.cell;
  const length = payload.shipLength;
  const sunkCells = Array.isArray(payload.sunkCells) ? payload.sunkCells : [];
  const cellsText = sunkCells.join(', ');

  if (payload.result === 'MISS') {
    return {
      kind: 'miss',
      bannerTitle: 'ÁGUA!',
      bannerDetail: byYou ? `Você errou em ${cell}` : `O adversário errou em ${cell}`,
      message: byYou
        ? `ÁGUA! Você errou em ${cell}: nenhum navio nessa casa.`
        : `O adversário atirou em ${cell} e errou: água.`
    };
  }

  if (payload.result === 'HIT') {
    return {
      kind: 'hit',
      bannerTitle: 'ACERTO!',
      bannerDetail: `Navio de comprimento ${length} atingido em ${cell}`,
      message: byYou
        ? `Você acertou um navio de comprimento ${length} em ${cell}!`
        : `O adversário acertou um navio de comprimento ${length} em ${cell}!`
    };
  }

  // SUNK
  const gameOverText = payload.gameOver
    ? byYou
      ? ' Frota inimiga destruída: você venceu!'
      : ' Sua frota foi destruída.'
    : '';
  return {
    kind: 'sunk',
    bannerTitle: `NAVIO AFUNDADO · COMPRIMENTO ${length}`,
    bannerDetail: `Casas: ${cellsText}`,
    message: byYou
      ? `Você afundou um navio de comprimento ${length}! Casas: ${cellsText}.${gameOverText}`
      : `O adversário afundou seu navio de comprimento ${length}! Casas: ${cellsText}.${gameOverText}`
  };
}
