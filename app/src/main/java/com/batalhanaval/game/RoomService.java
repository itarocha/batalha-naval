package com.batalhanaval.game;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.security.SecureRandom;
import java.time.Duration;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Mantém as salas em memória e o vínculo sessão WebSocket -> sala.
 */
@Service
public class RoomService {

    private static final String CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final int CODE_LENGTH = 4;
    private static final long ROOM_TTL_MILLIS = Duration.ofMinutes(60).toMillis();

    private final SecureRandom random = new SecureRandom();
    private final Map<String, GameRoom> rooms = new ConcurrentHashMap<>();
    /** sessionId -> roomCode */
    private final Map<String, String> memberships = new ConcurrentHashMap<>();

    public List<GameEvent> createRoom(String sessionId) {
        if (memberships.containsKey(sessionId) && rooms.containsKey(memberships.get(sessionId))) {
            throw new GameException("ALREADY_IN_ROOM", "Você já está em uma sala.");
        }
        memberships.remove(sessionId);
        GameRoom room = null;
        for (int attempt = 0; attempt < 50 && room == null; attempt++) {
            String code = generateCode();
            GameRoom candidate = new GameRoom(code, sessionId);
            if (rooms.putIfAbsent(code, candidate) == null) {
                room = candidate;
            }
        }
        if (room == null) {
            throw new GameException("SERVER_BUSY", "Não foi possível criar uma sala agora. Tente novamente.");
        }
        memberships.put(sessionId, room.code());
        return List.of(room.roomCreatedEvent());
    }

    public List<GameEvent> joinRoom(String sessionId, String rawCode) {
        if (memberships.containsKey(sessionId) && rooms.containsKey(memberships.get(sessionId))) {
            throw new GameException("ALREADY_IN_ROOM", "Você já está em uma sala.");
        }
        memberships.remove(sessionId);
        String code = normalizeCode(rawCode);
        GameRoom room = code == null ? null : rooms.get(code);
        if (room == null) {
            throw new GameException("ROOM_NOT_FOUND",
                    "Sala não encontrada. Confira o código e tente novamente.");
        }

        List<GameEvent> events = room.join(sessionId);
        boolean accepted = events.stream().anyMatch(event ->
                event.recipientId().equals(sessionId)
                        && "room_joined".equals(event.payload().get("type")));
        if (accepted) {
            memberships.put(sessionId, room.code());
        }
        return events;
    }

    /**
     * Retorna a sala da sessão ou lança GameException com código adequado.
     */
    public GameRoom requireRoom(String sessionId) {
        String code = memberships.get(sessionId);
        if (code == null) {
            throw new GameException("NOT_IN_ROOM", "Você ainda não está em uma sala. Crie ou entre em uma sala.");
        }
        GameRoom room = rooms.get(code);
        if (room == null) {
            throw new GameException("ROOM_NOT_FOUND", "A sala não está mais ativa. Crie ou entre em outra sala.");
        }
        return room;
    }

    /**
     * Remove a sessão da sala. Retorna o evento de aviso ao adversário, se houver.
     */
    public List<GameEvent> disconnect(String sessionId) {
        String code = memberships.remove(sessionId);
        if (code == null) {
            return List.of();
        }
        GameRoom room = rooms.remove(code);
        if (room == null) {
            return List.of();
        }
        return room.disconnect(sessionId);
    }

    @Scheduled(fixedDelay = 300_000, initialDelay = 300_000)
    public void cleanupExpiredRooms() {
        cleanupExpired(System.currentTimeMillis());
    }

    int cleanupExpired(long nowMillis) {
        int removed = 0;
        for (GameRoom room : rooms.values()) {
            if (room.isExpired(nowMillis, ROOM_TTL_MILLIS) && rooms.remove(room.code(), room)) {
                room.closeForExpiration();
                memberships.entrySet().removeIf(entry -> entry.getValue().equals(room.code()));
                removed++;
            }
        }
        return removed;
    }

    /**
     * Apenas para testes: verifica se uma sessão está vinculada a alguma sala.
     */
    boolean hasMembership(String sessionId) {
        return memberships.containsKey(sessionId);
    }

    /**
     * Apenas para testes: quantidade de salas ativas.
     */
    int roomCount() {
        return rooms.size();
    }

    private String generateCode() {
        StringBuilder builder = new StringBuilder(CODE_LENGTH);
        for (int i = 0; i < CODE_LENGTH; i++) {
            builder.append(CODE_ALPHABET.charAt(random.nextInt(CODE_ALPHABET.length())));
        }
        return builder.toString();
    }

    private static String normalizeCode(String rawCode) {
        if (rawCode == null) {
            return null;
        }
        String code = rawCode.trim().toUpperCase(Locale.ROOT);
        if (code.length() != CODE_LENGTH) {
            return null;
        }
        for (int i = 0; i < code.length(); i++) {
            char c = code.charAt(i);
            boolean letter = c >= 'A' && c <= 'Z' && c != 'I' && c != 'O';
            boolean digit = c >= '2' && c <= '9';
            if (!letter && !digit) {
                return null;
            }
        }
        return code;
    }
}
