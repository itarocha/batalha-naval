// Cliente WebSocket nativo do navegador (sem bibliotecas).
export class GameSocket {
  constructor({ onMessage, onOpen, onClose, onError } = {}) {
    this.handlers = { onMessage, onOpen, onClose, onError };
    this.ws = null;
  }

  connect() {
    const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const url = `${protocol}://${window.location.host}/ws`;
    this.ws = new WebSocket(url);

    this.ws.addEventListener('open', () => {
      this.handlers.onOpen?.();
    });

    this.ws.addEventListener('message', (event) => {
      let data;
      try {
        data = JSON.parse(event.data);
      } catch (error) {
        console.warn('Mensagem inválida recebida do servidor:', error);
        return;
      }
      if (data && typeof data === 'object' && typeof data.type === 'string') {
        this.handlers.onMessage?.(data);
      }
    });

    this.ws.addEventListener('close', (event) => {
      this.handlers.onClose?.(event);
    });

    this.ws.addEventListener('error', () => {
      this.handlers.onError?.();
    });
  }

  get isOpen() {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  send(payload) {
    if (!this.isOpen) {
      throw new Error('Sem conexão com o servidor.');
    }
    this.ws.send(JSON.stringify(payload));
    return true;
  }
}
