package com.batalhanaval.web;

import com.batalhanaval.game.GameEvent;
import com.batalhanaval.game.GameException;
import com.batalhanaval.game.GameRoom;
import com.batalhanaval.game.RoomService;
import com.batalhanaval.domain.Coord;
import com.batalhanaval.domain.ShipPlacement;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Transporte WebSocket: converte JSON em comandos para RoomService/GameRoom e
 * entrega os eventos resultantes às sessões destinatárias.
 */
@Component
public class GameWebSocketHandler extends TextWebSocketHandler {

    private static final Logger log = LoggerFactory.getLogger(GameWebSocketHandler.class);

    private final RoomService roomService;
    private final ObjectMapper objectMapper;
    private final Map<String, WebSocketSession> activeSessions = new ConcurrentHashMap<>();

    public GameWebSocketHandler(RoomService roomService, ObjectMapper objectMapper) {
        this.roomService = roomService;
        this.objectMapper = objectMapper;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) {
        activeSessions.put(session.getId(), session);
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) {
        String sessionId = session.getId();
        try {
            JsonNode root = objectMapper.readTree(message.getPayload());
            if (root == null || !root.isObject()) {
                throw new GameException("BAD_MESSAGE", "Mensagem inválida.");
            }
            JsonNode typeNode = root.get("type");
            if (typeNode == null || !typeNode.isString()) {
                throw new GameException("BAD_MESSAGE", "Mensagem sem tipo.");
            }

            List<GameEvent> events = switch (typeNode.asString()) {
                case "create_room" -> roomService.createRoom(sessionId);
                case "join_room" -> roomService.joinRoom(sessionId, textField(root, "roomCode"));
                case "place_fleet" -> {
                    GameRoom room = roomService.requireRoom(sessionId);
                    yield room.placeFleet(sessionId, parsePlacements(root));
                }
                case "fire" -> {
                    GameRoom room = roomService.requireRoom(sessionId);
                    yield room.fire(sessionId, textField(root, "cell"));
                }
                case "rematch" -> {
                    GameRoom room = roomService.requireRoom(sessionId);
                    yield room.rematch(sessionId);
                }
                default -> throw new GameException("BAD_MESSAGE", "Mensagem desconhecida.");
            };
            deliver(events);
        } catch (GameException e) {
            sendError(sessionId, e.code(), e.getMessage() == null ? "Não foi possível concluir a ação." : e.getMessage());
        } catch (Exception e) {
            log.debug("Mensagem inválida recebida da sessão {}: {}", sessionId, e.getMessage());
            sendError(sessionId, "BAD_MESSAGE", "Não foi possível entender a mensagem.");
        }
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        activeSessions.remove(session.getId());
        try {
            deliver(roomService.disconnect(session.getId()));
        } catch (Exception e) {
            log.warn("Falha ao tratar desconexão da sessão {}: {}", session.getId(), e.getMessage());
        }
    }

    @Override
    public void handleTransportError(WebSocketSession session, Throwable exception) {
        log.debug("Erro de transporte na sessão {}: {}", session.getId(), exception.getMessage());
        try {
            if (session.isOpen()) {
                session.close(CloseStatus.SERVER_ERROR);
            }
        } catch (Exception ignored) {
            // A sessão será limpa em afterConnectionClosed.
        }
    }

    private List<ShipPlacement> parsePlacements(JsonNode root) {
        JsonNode shipsNode = root.get("ships");
        if (shipsNode == null || !shipsNode.isArray()) {
            throw new GameException("INVALID_FLEET", "Envie a lista de navios da frota.");
        }
        List<ShipPlacement> placements = new ArrayList<>();
        for (JsonNode shipNode : shipsNode) {
            if (shipNode == null || !shipNode.isObject()) {
                throw new GameException("INVALID_FLEET", "Posicionamento de navio inválido.");
            }
            JsonNode lengthNode = shipNode.get("length");
            if (lengthNode == null || !lengthNode.isIntegralNumber() || !lengthNode.canConvertToInt()) {
                throw new GameException("INVALID_FLEET", "Comprimento de navio inválido.");
            }
            JsonNode cellsNode = shipNode.get("cells");
            if (cellsNode == null || !cellsNode.isArray()) {
                throw new GameException("INVALID_FLEET", "As casas do navio devem ser uma lista de coordenadas.");
            }
            List<Coord> cells = new ArrayList<>();
            for (JsonNode cellNode : cellsNode) {
                if (cellNode == null || !cellNode.isString()) {
                    throw new GameException("INVALID_FLEET", "Coordenada inválida na frota.");
                }
                try {
                    cells.add(Coord.parse(cellNode.asString()));
                } catch (IllegalArgumentException e) {
                    throw new GameException("INVALID_FLEET",
                            "Coordenada inválida na frota: " + cellNode.asString() + ".");
                }
            }
            placements.add(new ShipPlacement(lengthNode.asInt(), cells));
        }
        return placements;
    }

    private static String textField(JsonNode root, String field) {
        JsonNode node = root.get(field);
        if (node == null || !node.isString()) {
            throw new GameException("BAD_MESSAGE", "Campo obrigatório ausente ou inválido: " + field + ".");
        }
        return node.asString();
    }

    private void deliver(List<GameEvent> events) {
        for (GameEvent event : events) {
            sendPayload(event.recipientId(), event.payload());
        }
    }

    private void sendError(String sessionId, String code, String message) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("type", "error");
        payload.put("code", code);
        payload.put("message", message);
        sendPayload(sessionId, payload);
    }

    private void sendPayload(String sessionId, Map<String, Object> payload) {
        WebSocketSession session = activeSessions.get(sessionId);
        if (session == null || !session.isOpen()) {
            return;
        }
        try {
            String json = objectMapper.writeValueAsString(payload);
            synchronized (session) {
                if (session.isOpen()) {
                    session.sendMessage(new TextMessage(json));
                }
            }
        } catch (Exception e) {
            log.debug("Não foi possível enviar mensagem para a sessão {}: {}", sessionId, e.getMessage());
        }
    }
}
