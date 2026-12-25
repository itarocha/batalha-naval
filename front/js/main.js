// Bootstrap: conecta o WebSocket, troca de telas e roteia mensagens do servidor.
import { GameSocket } from './net.js';
import { sound } from './audio.js';
import { GameController } from './game.js';
import { LobbyController } from './lobby.js';
import { PlacementController } from './placement.js';

const $ = (id) => document.getElementById(id);

const UI = {
  screens: {
    lobby: $('screen-lobby'),
    placement: $('screen-placement'),
    game: $('screen-game')
  },
  roomChip: $('room-chip'),
  roomCodeChip: $('room-code-chip'),
  turnPill: $('turn-indicator'),
  turnText: $('turn-text'),
  btnLeave: $('btn-leave'),
  connectionState: $('connection-state'),
  connectionText: $('connection-text'),
  soundToggle: $('sound-toggle'),
  soundIcon: $('sound-icon'),
  soundLabel: $('sound-label'),
  eventBanner: $('event-banner'),
  toastRegion: $('toast-region'),
  announce: $('announce'),
  overlayGameOver: $('overlay-gameover'),
  overlayOpponentLeft: $('overlay-opponent-left'),
  opponentLeftText: $('opponent-left-text'),
  btnBackLobby: $('btn-back-lobby'),
  overlayConnection: $('overlay-connection'),
  btnReload: $('btn-reload')
};

let screen = 'lobby';
let socket = null;
let socketGeneration = 0;
let manualClose = false;
let currentRoomCode = null;
let activeRoom = false;
let reconnectTimer = null;

// ----------------------------------------------------------------------
// Utilidades de interface
// ----------------------------------------------------------------------

function announce(message) {
  if (!message) {
    return;
  }
  UI.announce.textContent = '';
  window.setTimeout(() => {
    UI.announce.textContent = message;
  }, 40);
}

function notify(message, kind = 'info') {
  if (!message) {
    return;
  }
  const icons = { error: '⚠', success: '✓', info: 'ℹ' };
  const toast = document.createElement('div');
  toast.className = `toast toast-${kind}`;
  toast.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  const icon = document.createElement('span');
  icon.className = 'toast-icon';
  icon.setAttribute('aria-hidden', 'true');
  icon.textContent = icons[kind] || icons.info;
  const text = document.createElement('span');
  text.textContent = message;
  toast.append(icon, text);
  UI.toastRegion.appendChild(toast);
  while (UI.toastRegion.children.length > 3) {
    UI.toastRegion.firstElementChild?.remove();
  }
  window.setTimeout(() => {
    toast.classList.add('is-leaving');
    window.setTimeout(() => toast.remove(), 260);
  }, kind === 'error' ? 5200 : 3600);
}

function showScreen(name) {
  for (const [key, element] of Object.entries(UI.screens)) {
    element.hidden = key !== name;
  }
  screen = name;
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function setConnection(state, text) {
  UI.connectionState.dataset.state = state;
  UI.connectionText.textContent = text;
}

function clearUrlCode() {
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has('sala') || url.searchParams.has('room') || url.searchParams.has('code')) {
      url.searchParams.delete('sala');
      url.searchParams.delete('room');
      url.searchParams.delete('code');
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    }
  } catch (error) {
    // Histórico indisponível: não é crítico.
  }
}

// ----------------------------------------------------------------------
// Controladores
// ----------------------------------------------------------------------

const lobby = new LobbyController({
  elements: {
    btnCreate: $('btn-create-room'),
    formJoin: $('form-join'),
    inputCode: $('input-room-code'),
    btnJoinRoom: $('btn-join-room'),
    error: $('lobby-error'),
    lobbyActions: $('lobby-actions'),
    lobbyRoom: $('lobby-room'),
    roomCodeDisplay: $('room-code-display'),
    roomCodeChip: UI.roomCodeChip,
    roomChip: UI.roomChip,
    inviteLink: $('invite-link'),
    lanHint: $('lan-hint'),
    btnCopyCodeLobby: $('btn-copy-code-lobby'),
    btnCopyCode: $('btn-copy-code'),
    btnCopyInvite: $('btn-copy-invite'),
    btnCancelRoom: $('btn-cancel-room'),
    waitingTitle: $('waiting-title'),
    waitingDetail: $('waiting-detail')
  },
  send: (payload) => send(payload),
  notify,
  onCancelRoom: () => leaveRoom()
});

const placement = new PlacementController({
  elements: {
    boardMount: $('placement-board'),
    dock: $('ship-dock'),
    status: $('placement-status'),
    error: $('placement-error'),
    confirmed: $('placement-confirmed'),
    waitingText: $('placement-waiting-text'),
    counter: $('placed-counter'),
    phaseBadge: $('placement-phase-badge'),
    help: $('placement-help'),
    cellsMeta: $('fleet-cells-meta'),
    btnRotate: $('btn-rotate'),
    btnRandom: $('btn-random'),
    btnClear: $('btn-clear'),
    btnConfirm: $('btn-confirm-fleet')
  },
  send: (payload) => send(payload),
  notify
});

const game = new GameController({
  elements: {
    attackMount: $('attack-board'),
    ownMount: $('own-board'),
    attackMeta: $('attack-meta'),
    turnPill: UI.turnPill,
    turnText: UI.turnText,
    turnCard: $('turn-card'),
    turnCardTitle: $('turn-card-title'),
    turnCardDetail: $('turn-card-detail'),
    statAccuracy: $('stat-accuracy'),
    statShips: $('stat-ships'),
    statShots: $('stat-shots'),
    statHits: $('stat-hits'),
    lastMessage: $('last-message'),
    logList: $('log-list'),
    logCount: $('log-count'),
    eventBanner: UI.eventBanner,
    eventBannerTitle: $('event-banner-title'),
    eventBannerDetail: $('event-banner-detail'),
    overlayGameOver: $('overlay-gameover'),
    gameoverCard: $('gameover-card'),
    gameoverEmblem: $('gameover-emblem'),
    gameoverTitle: $('gameover-title'),
    gameoverSubtitle: $('gameover-subtitle'),
    goAccuracy: $('go-accuracy'),
    goShots: $('go-shots'),
    goHits: $('go-hits'),
    goShips: $('go-ships'),
    goOppShots: $('go-opp-shots'),
    goOppAccuracy: $('go-opp-accuracy'),
    gameoverFleetsNote: $('gameover-fleets-note'),
    rematchStatus: $('rematch-status'),
    btnRematch: $('btn-rematch'),
    btnExitGame: $('btn-exit-game')
  },
  send: (payload) => send(payload),
  notify,
  announce,
  onExitGame: () => leaveRoom()
});

// ----------------------------------------------------------------------
// WebSocket
// ----------------------------------------------------------------------

function send(payload) {
  if (!socket || !socket.isOpen) {
    throw new Error('Sem conexão com o servidor.');
  }
  socket.send(payload);
}

function connect() {
  socketGeneration += 1;
  const generation = socketGeneration;
  manualClose = false;
  setConnection('connecting', 'Conectando…');
  const current = new GameSocket({
    onOpen: () => {
      if (generation !== socketGeneration) {
        return;
      }
      setConnection('online', 'Conectado');
      UI.overlayConnection.hidden = true;
    },
    onMessage: (data) => {
      if (generation !== socketGeneration) {
        return;
      }
      handleMessage(data);
    },
    onClose: () => {
      if (generation !== socketGeneration) {
        return;
      }
      handleSocketClosed();
    },
    onError: () => {
      if (generation !== socketGeneration) {
        return;
      }
      setConnection('connecting', 'Conexão instável…');
    }
  });
  socket = current;
  current.connect();
}

function handleSocketClosed() {
  setConnection('offline', 'Desconectado');
  if (manualClose) {
    manualClose = false;
    return;
  }
  game.stop();
  placement.stop();
  UI.overlayGameOver.hidden = true;
  UI.overlayOpponentLeft.hidden = true;
  UI.eventBanner.classList.remove('is-visible');
  UI.overlayConnection.hidden = false;
  activeRoom = false;
  setHeaderForScreen('lobby');
}

function leaveRoom() {
  if (reconnectTimer) {
    window.clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  const oldSocket = socket;
  socket = null;
  socketGeneration += 1;
  manualClose = true;
  if (oldSocket?.ws) {
    try {
      oldSocket.ws.close(1000, 'voltando ao lobby');
    } catch (error) {
      // Ignora: a sala será encerrada pela queda da conexão.
    }
  }
  resetToLobby();
  UI.overlayConnection.hidden = true;
  setConnection('connecting', 'Conectando…');
  reconnectTimer = window.setTimeout(() => {
    reconnectTimer = null;
    connect();
  }, 180);
}

function resetToLobby() {
  game.stop();
  placement.stop();
  lobby.reset();
  activeRoom = false;
  currentRoomCode = null;
  UI.overlayGameOver.hidden = true;
  UI.overlayOpponentLeft.hidden = true;
  UI.eventBanner.classList.remove('is-visible');
  setHeaderForScreen('lobby');
  showScreen('lobby');
  clearUrlCode();
}

function setHeaderForScreen(name) {
  const inGame = name === 'game';
  const inRoom = name === 'placement' || name === 'game';
  UI.turnPill.hidden = !inGame;
  if (!inGame) {
    UI.turnPill.dataset.turn = 'waiting';
    UI.turnText.textContent = 'Aguardando';
  }
  UI.btnLeave.hidden = !inRoom;
  UI.roomChip.hidden = !currentRoomCode;
  if (currentRoomCode) {
    UI.roomCodeChip.textContent = currentRoomCode;
  }
}

// ----------------------------------------------------------------------
// Roteamento de mensagens do servidor
// ----------------------------------------------------------------------

function handleMessage(data) {
  switch (data.type) {
    case 'room_created':
      currentRoomCode = data.roomCode;
      activeRoom = true;
      UI.roomChip.hidden = false;
      UI.roomCodeChip.textContent = data.roomCode;
      lobby.handleRoomCreated(data);
      sound.confirm();
      announce(`Sala ${data.roomCode} criada. Aguardando adversário.`);
      break;

    case 'room_joined':
      currentRoomCode = data.roomCode;
      activeRoom = true;
      UI.roomChip.hidden = false;
      UI.roomCodeChip.textContent = data.roomCode;
      lobby.handleRoomJoined(data);
      break;

    case 'opponent_joined':
      // O servidor envia placement_started logo em seguida.
      break;

    case 'placement_started':
      enterPlacement(data.fleetConfig);
      break;

    case 'fleet_accepted':
      placement.onFleetAccepted();
      break;

    case 'opponent_ready':
      placement.onOpponentReady();
      break;

    case 'game_started':
      enterGame(Boolean(data.yourTurn));
      break;

    case 'shot_result':
      game.handleShotResult(data);
      break;

    case 'game_over':
      game.handleGameOver(data);
      break;

    case 'rematch_pending':
      game.handleRematchPending(data);
      break;

    case 'rematch_started':
      enterRematch(data.fleetConfig);
      break;

    case 'opponent_left':
      handleOpponentLeft(data.message);
      break;

    case 'error':
      handleServerError(data);
      break;

    default:
      break;
  }
}

function enterPlacement(fleetConfig) {
  activeRoom = true;
  UI.overlayGameOver.hidden = true;
  UI.overlayOpponentLeft.hidden = true;
  UI.eventBanner.classList.remove('is-visible');
  game.stop();
  showScreen('placement');
  setHeaderForScreen('placement');
  placement.start(fleetConfig);
  clearUrlCode();
  sound.confirm();
  announce('Fase de posicionamento da frota. Arraste ou selecione os navios e confirme.');
}

function enterRematch(fleetConfig) {
  UI.overlayGameOver.hidden = true;
  game.stop();
  showScreen('placement');
  setHeaderForScreen('placement');
  placement.start(fleetConfig);
  sound.confirm();
  notify('Revanche aceita! Posicione novamente a sua frota.', 'success');
  announce('Revanche iniciada. Posicione novamente a sua frota.');
}

function enterGame(yourTurn) {
  const ownShips = placement.getPlacedShips();
  placement.stop();
  showScreen('game');
  setHeaderForScreen('game');
  game.begin({ roomCode: currentRoomCode, yourTurn, ownShips });
  sound.confirm();
}

function handleServerError(data) {
  const message = data.message || 'Não foi possível concluir a ação.';
  if (screen === 'placement') {
    placement.onServerError(message);
  } else if (screen === 'game') {
    game.handleServerError(message);
  } else if (!lobby.els.lobbyActions.hidden) {
    lobby.handleServerError(message, data.code);
    sound.error();
  } else {
    sound.error();
    notify(message, 'error');
  }
}

function handleOpponentLeft(message) {
  activeRoom = false;
  game.stop();
  placement.stop();
  UI.overlayGameOver.hidden = true;
  UI.btnLeave.hidden = true;
  UI.turnPill.hidden = true;
  UI.btnBackLobby.textContent = 'Voltar ao lobby';
  UI.opponentLeftText.textContent =
    `${message || 'O adversário saiu da partida.'} A sala foi encerrada. Volte ao lobby para criar uma nova sala ou entrar com outro código.`;
  UI.overlayOpponentLeft.hidden = false;
  sound.defeat();
  announce('O adversário saiu da partida. A sala foi encerrada.');
  window.setTimeout(() => {
    if (!UI.overlayOpponentLeft.hidden) {
      UI.btnBackLobby.focus({ preventScroll: true });
    }
  }, 50);
}

// ----------------------------------------------------------------------
// Ações globais
// ----------------------------------------------------------------------

UI.btnBackLobby.addEventListener('click', () => {
  sound.click();
  resetToLobby();
  if (!socket || !socket.isOpen) {
    connect();
  }
});

UI.btnReload.addEventListener('click', () => {
  window.location.reload();
});

UI.btnLeave.addEventListener('click', () => {
  const okay = window.confirm('Encerrar a partida e voltar ao lobby? O adversário será avisado e a sala será fechada.');
  if (okay) {
    leaveRoom();
  }
});

// Som: botão de mudo + desbloqueio do AudioContext no primeiro gesto.
function refreshSoundButton() {
  const enabled = sound.enabled;
  UI.soundToggle.setAttribute('aria-pressed', String(enabled));
  UI.soundToggle.setAttribute('aria-label', enabled ? 'Som ativado. Clique para silenciar.' : 'Som desativado. Clique para ativar.');
  UI.soundToggle.title = enabled ? 'Silenciar sons' : 'Ativar sons';
  UI.soundIcon.textContent = enabled ? '🔊' : '🔇';
  UI.soundLabel.textContent = enabled ? 'Som' : 'Mudo';
  UI.soundToggle.classList.toggle('is-muted', !enabled);
}

UI.soundToggle.addEventListener('click', () => {
  sound.toggle();
  refreshSoundButton();
  if (sound.enabled) {
    sound.click();
  }
});

function unlockAudio() {
  sound.unlock();
}
window.addEventListener('pointerdown', unlockAudio, { once: true, capture: true });
window.addEventListener('keydown', unlockAudio, { once: true, capture: true });

// Ao voltar para a aba, se a conexão já caiu, mostra o overlay de conexão.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && socket && !socket.isOpen && UI.overlayConnection.hidden) {
    UI.overlayConnection.hidden = false;
  }
});

refreshSoundButton();
showScreen('lobby');
setHeaderForScreen('lobby');
UI.overlayConnection.hidden = true;
connect();
