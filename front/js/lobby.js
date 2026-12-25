// Lobby: criar/entrar em sala, código, link de convite LAN e estado de espera.
import { sound } from './audio.js';

const CODE_PATTERN = /^[A-Z0-9]{4}$/;

export class LobbyController {
  constructor({ elements, send, notify, onCancelRoom }) {
    this.els = elements;
    this.send = send;
    this.notify = notify;
    this.onCancelRoom = onCancelRoom;
    this.busy = false;
    this.busyAction = null;
    this.roomCode = null;
    this.lanInfo = null;

    this.#bind();
    this.prefillFromUrl();
  }

  #bind() {
    this.els.btnCreate.addEventListener('click', () => this.#createRoom());
    this.els.formJoin.addEventListener('submit', (event) => {
      event.preventDefault();
      this.#joinRoom();
    });

    this.els.inputCode.addEventListener('input', () => {
      const clean = this.els.inputCode.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
      if (this.els.inputCode.value !== clean) {
        this.els.inputCode.value = clean;
      }
      this.hideError();
    });

    this.els.btnCancelRoom.addEventListener('click', () => {
      if (this.busy) {
        return;
      }
      sound.click();
      this.onCancelRoom?.();
    });

    this.els.btnCopyCodeLobby.addEventListener('click', () => {
      this.#copy(this.roomCode || '', 'Código da sala copiado.');
    });
    this.els.btnCopyCode.addEventListener('click', () => {
      this.#copy(this.roomCode || '', 'Código da sala copiado.');
    });
    this.els.btnCopyInvite.addEventListener('click', () => {
      const link = this.els.inviteLink.value;
      if (!link) {
        this.notify?.('O link de convite ainda não está pronto.', 'error');
        return;
      }
      this.#copy(link, 'Link de convite copiado.');
    });
  }

  prefillFromUrl() {
    let code = null;
    try {
      const params = new URLSearchParams(window.location.search);
      code = params.get('sala') || params.get('room') || params.get('code');
    } catch (error) {
      code = null;
    }
    if (!code) {
      return;
    }
    const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    if (!clean) {
      return;
    }
    this.els.inputCode.value = clean;
    if (clean.length === 4) {
      window.setTimeout(() => {
        this.els.btnJoinRoom.focus();
        this.els.inputCode.select();
      }, 60);
    }
  }

  // ------------------------------------------------------------------
  // Ações
  // ------------------------------------------------------------------

  #setBusy(busy) {
    this.busy = busy;
    this.els.btnCreate.disabled = busy;
    this.els.btnJoinRoom.disabled = busy;
    this.els.inputCode.disabled = busy;
    this.els.btnCreate.classList.toggle('is-loading', busy && this.busyAction === 'create');
    this.els.btnJoinRoom.classList.toggle('is-loading', busy && this.busyAction === 'join');
  }

  #createRoom() {
    if (this.busy) {
      return;
    }
    this.hideError();
    this.busyAction = 'create';
    try {
      this.send({ type: 'create_room' });
      this.#setBusy(true);
      sound.click();
    } catch (error) {
      this.#setBusy(false);
      this.showError('Sem conexão com o servidor. Aguarde a reconexão e tente novamente.');
    }
  }

  #joinRoom() {
    if (this.busy) {
      return;
    }
    this.hideError();
    const code = this.els.inputCode.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    this.els.inputCode.value = code;
    if (!CODE_PATTERN.test(code)) {
      this.showError('Digite o código de 4 caracteres da sala (letras e números).');
      this.els.inputCode.focus();
      sound.error();
      return;
    }
    this.busyAction = 'join';
    try {
      this.send({ type: 'join_room', roomCode: code });
      this.#setBusy(true);
      sound.click();
    } catch (error) {
      this.showError('Sem conexão com o servidor. Aguarde a reconexão e tente novamente.');
      sound.error();
    }
  }

  // ------------------------------------------------------------------
  // Respostas do servidor
  // ------------------------------------------------------------------

  handleRoomCreated(payload) {
    this.busyAction = null;
    this.#setBusy(false);
    this.roomCode = payload.roomCode;
    this.els.lobbyActions.hidden = true;
    this.els.lobbyRoom.hidden = false;
    this.els.roomCodeDisplay.textContent = this.roomCode;
    this.els.roomCodeChip.textContent = this.roomCode;
    this.els.roomChip.hidden = false;
    this.els.waitingTitle.textContent = 'Aguardando adversário…';
    this.els.waitingDetail.textContent = 'Compartilhe o código ou o link. A partida começa assim que o adversário entrar.';
    this.#refreshInviteLink();
    window.setTimeout(() => this.els.btnCopyInvite.focus(), 40);
  }

  handleRoomJoined(payload) {
    this.busyAction = null;
    this.#setBusy(false);
    this.roomCode = payload.roomCode;
    this.els.roomCodeChip.textContent = this.roomCode;
    this.els.roomChip.hidden = false;
  }

  handleServerError(message, code) {
    if (this.busy || !this.els.lobbyRoom.hidden) {
      this.#setBusy(false);
      this.showError(message || 'Não foi possível concluir a ação.');
      sound.error();
    }
    return code;
  }

  showError(message) {
    this.els.error.textContent = message;
    this.els.error.hidden = false;
  }

  hideError() {
    this.els.error.textContent = '';
    this.els.error.hidden = true;
  }

  reset() {
    this.busy = false;
    this.roomCode = null;
    this.busyAction = null;
    this.#setBusy(false);
    this.hideError();
    this.els.lobbyActions.hidden = false;
    this.els.lobbyRoom.hidden = true;
    this.els.roomChip.hidden = true;
    this.els.roomCodeDisplay.textContent = '----';
    this.els.roomCodeChip.textContent = '----';
    this.els.inviteLink.value = '';
  }

  // ------------------------------------------------------------------
  // Link de convite LAN
  // ------------------------------------------------------------------

  async #refreshInviteLink() {
    if (!this.roomCode) {
      return;
    }
    this.els.inviteLink.value = this.#buildInvite(window.location.origin, this.roomCode);
    this.els.lanHint.textContent = 'Buscando endereço de rede local…';
    if (!this.lanInfo) {
      try {
        const response = await fetch('/api/lan-info', { headers: { Accept: 'application/json' } });
        if (response.ok) {
          this.lanInfo = await response.json();
        }
      } catch (error) {
        this.lanInfo = null;
      }
    }
    // O código pode ter mudado enquanto a busca acontecia.
    if (!this.roomCode) {
      return;
    }
    const addresses = Array.isArray(this.lanInfo?.addresses) ? this.lanInfo.addresses : [];
    const port = this.lanInfo?.port || window.location.port;
    if (addresses.length > 0) {
      const ip = addresses[0];
      const base = `${window.location.protocol}//${ip}${port ? ':' + port : ''}`;
      this.els.inviteLink.value = this.#buildInvite(base, this.roomCode);
      const extra = addresses.slice(1).join(', ');
      this.els.lanHint.textContent =
        `Link LAN com o IP ${ip}. Os dois jogadores precisam estar na mesma rede local.` +
        (extra ? ` Outros IPs deste host: ${extra}.` : '');
    } else if (window.location.hostname && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
      this.els.lanHint.textContent =
        'Link baseado no endereço atual da página. Os dois jogadores precisam estar na mesma rede local.';
    } else {
      this.els.lanHint.textContent =
        'Nenhum IP de rede local foi detectado. Abra o jogo pelo IP do host (ex.: http://192.168.0.10:8080) ou compartilhe apenas o código.';
    }
  }

  #buildInvite(base, code) {
    const cleanBase = base.replace(/\/$/, '');
    return `${cleanBase}/?sala=${encodeURIComponent(code)}`;
  }

  async #copy(text, successMessage) {
    if (!text) {
      return;
    }
    const copied = await copyText(text);
    if (copied) {
      this.notify?.(successMessage, 'success');
      sound.click();
    } else {
      this.notify?.('Não foi possível copiar automaticamente. Selecione e copie manualmente.', 'error');
    }
  }
}

async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (error) {
    // Cai no método alternativo.
  }
  try {
    const helper = document.createElement('textarea');
    helper.value = text;
    helper.setAttribute('readonly', '');
    helper.style.position = 'fixed';
    helper.style.top = '-1000px';
    helper.style.opacity = '0';
    document.body.appendChild(helper);
    helper.select();
    const ok = document.execCommand('copy');
    helper.remove();
    return ok;
  } catch (error) {
    return false;
  }
}
