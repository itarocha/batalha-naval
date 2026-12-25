package com.batalhanaval.game;

import com.batalhanaval.domain.Board;
import com.batalhanaval.domain.Coord;
import com.batalhanaval.domain.FleetSpec;
import com.batalhanaval.domain.FleetValidationException;
import com.batalhanaval.domain.FleetValidator;
import com.batalhanaval.domain.Ship;
import com.batalhanaval.domain.ShipPlacement;
import com.batalhanaval.domain.ShotOutcome;
import com.batalhanaval.domain.ShotResult;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Máquina de estados de uma partida entre dois jogadores.
 *
 * Todos os métodos públicos são sincronizados: o estado da sala é a única fonte da verdade.
 * Os métodos retornam eventos já endereçados por id de sessão; nenhum I/O é feito aqui.
 */
public final class GameRoom {

    public static final String ROLE_HOST = "HOST";
    public static final String ROLE_GUEST = "GUEST";

    private final String code;
    private final String hostId;
    private final Map<String, PlayerState> players = new LinkedHashMap<>();

    private GamePhase phase = GamePhase.WAITING;
    private String currentTurnId;
    private boolean closed;
    private long lastActivityAt = System.currentTimeMillis();

    public GameRoom(String code, String hostId) {
        if (code == null || code.isBlank()) {
            throw new IllegalArgumentException("Código da sala é obrigatório.");
        }
        if (hostId == null || hostId.isBlank()) {
            throw new IllegalArgumentException("Id do host é obrigatório.");
        }
        this.code = code;
        this.hostId = hostId;
        this.players.put(hostId, new PlayerState(hostId));
    }

    public String code() {
        return code;
    }

    public synchronized GamePhase phase() {
        return phase;
    }

    public synchronized String currentTurnId() {
        return currentTurnId;
    }

    public synchronized boolean isClosed() {
        return closed;
    }

    public synchronized int playerCount() {
        return players.size();
    }

    public synchronized boolean isExpired(long nowMillis, long ttlMillis) {
        return nowMillis - lastActivityAt > ttlMillis;
    }

    public synchronized long lastActivityAt() {
        return lastActivityAt;
    }

    public synchronized void closeForExpiration() {
        closed = true;
    }

    public synchronized GameEvent roomCreatedEvent() {
        touch();
        Map<String, Object> payload = message("room_created");
        payload.put("roomCode", code);
        payload.put("role", ROLE_HOST);
        return new GameEvent(hostId, payload);
    }

    /**
     * Tenta entrar como segundo jogador. Retorna ROOM_FULL se a sala já estiver cheia.
     */
    public synchronized List<GameEvent> join(String guestId) {
        touch();
        if (closed) {
            return List.of(error(guestId, "ROOM_NOT_FOUND", "A sala não está mais ativa."));
        }
        if (phase != GamePhase.WAITING || players.size() >= 2) {
            return List.of(error(guestId, "ROOM_FULL", "A sala já está cheia ou a partida já começou."));
        }
        if (guestId == null || guestId.isBlank() || players.containsKey(guestId)) {
            return List.of(error(guestId, "BAD_MESSAGE", "Não foi possível entrar na sala."));
        }

        players.put(guestId, new PlayerState(guestId));
        phase = GamePhase.PLACING;

        List<GameEvent> events = new ArrayList<>();
        Map<String, Object> joined = message("room_joined");
        joined.put("roomCode", code);
        joined.put("role", ROLE_GUEST);
        events.add(new GameEvent(guestId, joined));

        Map<String, Object> opponentJoined = message("opponent_joined");
        opponentJoined.put("roomCode", code);
        events.add(new GameEvent(hostId, opponentJoined));

        events.addAll(placementStartedEvents());
        return events;
    }

    public synchronized List<GameEvent> placeFleet(String playerId, List<ShipPlacement> placements) {
        touch();
        PlayerState player = players.get(playerId);
        if (player == null) {
            return List.of(notInRoom(playerId));
        }
        if (closed) {
            return List.of(error(playerId, "ROOM_NOT_FOUND", "A sala não está mais ativa."));
        }
        if (phase != GamePhase.PLACING) {
            String text = phase == GamePhase.PLAYING
                    ? "A partida já começou. Não é mais possível alterar a frota."
                    : "Não é possível posicionar a frota agora.";
            return List.of(error(playerId, "INVALID_PHASE", text));
        }
        if (player.fleetReady) {
            return List.of(error(playerId, "INVALID_PHASE", "Sua frota já foi confirmada."));
        }

        List<Ship> ships;
        try {
            ships = FleetValidator.validate(placements);
        } catch (FleetValidationException e) {
            return List.of(error(playerId, "INVALID_FLEET", e.getMessage()));
        }

        player.board = new Board(ships);
        player.fleetReady = true;

        List<GameEvent> events = new ArrayList<>();
        events.add(new GameEvent(playerId, message("fleet_accepted")));

        String opponentId = opponentOf(playerId);
        events.add(new GameEvent(opponentId, message("opponent_ready")));

        boolean bothReady = players.values().stream().allMatch(p -> p.fleetReady);
        if (bothReady) {
            phase = GamePhase.PLAYING;
            currentTurnId = hostId;
            for (PlayerState p : players.values()) {
                Map<String, Object> started = message("game_started");
                started.put("yourTurn", p.id.equals(currentTurnId));
                events.add(new GameEvent(p.id, started));
            }
        }
        return events;
    }

    public synchronized List<GameEvent> fire(String playerId, String rawCell) {
        touch();
        PlayerState shooter = players.get(playerId);
        if (shooter == null) {
            return List.of(notInRoom(playerId));
        }
        if (closed) {
            return List.of(error(playerId, "ROOM_NOT_FOUND", "A sala não está mais ativa."));
        }
        if (phase != GamePhase.PLAYING) {
            return List.of(error(playerId, "INVALID_PHASE", "A partida não está em andamento."));
        }
        if (!playerId.equals(currentTurnId)) {
            return List.of(error(playerId, "NOT_YOUR_TURN", "Aguarde a sua vez."));
        }

        Coord coord;
        try {
            coord = Coord.parse(rawCell);
        } catch (IllegalArgumentException e) {
            return List.of(error(playerId, "INVALID_COORDINATE",
                    "Coordenada inválida. Use coluna A-J e linha 1-10 (ex.: C7)."));
        }
        if (shooter.shotsFired.contains(coord)) {
            return List.of(error(playerId, "ALREADY_SHOT",
                    "Você já disparou nessa casa. Escolha outra coordenada."));
        }

        PlayerState defender = players.get(opponentOf(playerId));
        ShotResult result = defender.board.fireAt(coord);
        shooter.shotsFired.add(coord);
        if (result.outcome() != ShotOutcome.MISS) {
            shooter.hits++;
        }

        List<GameEvent> events = new ArrayList<>();
        boolean gameOver = result.gameOver();

        events.add(new GameEvent(shooter.id,
                shotResultPayload("you", coord, result, gameOver, false)));
        events.add(new GameEvent(defender.id,
                shotResultPayload("opponent", coord, result, gameOver, !gameOver)));

        if (gameOver) {
            phase = GamePhase.FINISHED;
            currentTurnId = null;
            events.add(new GameEvent(shooter.id, gameOverPayload(shooter, defender)));
            events.add(new GameEvent(defender.id, gameOverPayload(defender, shooter)));
        } else {
            currentTurnId = defender.id;
        }
        return events;
    }

    public synchronized List<GameEvent> rematch(String playerId) {
        touch();
        PlayerState player = players.get(playerId);
        if (player == null) {
            return List.of(notInRoom(playerId));
        }
        if (closed) {
            return List.of(error(playerId, "ROOM_NOT_FOUND", "A sala não está mais ativa."));
        }
        if (phase != GamePhase.FINISHED) {
            return List.of(error(playerId, "REMATCH_NOT_ALLOWED",
                    "A revanche só pode ser pedida ao fim da partida."));
        }

        player.rematchRequested = true;
        boolean bothRequested = players.values().stream().allMatch(p -> p.rematchRequested);

        List<GameEvent> events = new ArrayList<>();
        if (bothRequested) {
            for (PlayerState p : players.values()) {
                p.resetForRematch();
            }
            phase = GamePhase.PLACING;
            currentTurnId = null;
            for (PlayerState p : players.values()) {
                Map<String, Object> started = message("rematch_started");
                started.put("fleetConfig", fleetConfig());
                events.add(new GameEvent(p.id, started));
            }
            return events;
        }

        for (PlayerState p : players.values()) {
            PlayerState other = players.get(opponentOf(p.id));
            Map<String, Object> pending = message("rematch_pending");
            pending.put("youRequested", p.rematchRequested);
            pending.put("opponentRequested", other.rematchRequested);
            events.add(new GameEvent(p.id, pending));
        }
        return events;
    }

    /**
     * Remove o jogador da sala e notifica o adversário. A sala fica marcada como encerrada.
     */
    public synchronized List<GameEvent> disconnect(String playerId) {
        touch();
        if (closed || !players.containsKey(playerId)) {
            return List.of();
        }
        closed = true;
        String opponentId = players.keySet().stream()
                .filter(id -> !id.equals(playerId))
                .findFirst()
                .orElse(null);
        if (opponentId == null) {
            return List.of();
        }
        Map<String, Object> payload = message("opponent_left");
        payload.put("message", "O adversário saiu da partida.");
        return List.of(new GameEvent(opponentId, payload));
    }

    // ------------------------------------------------------------------
    // Payload builders
    // ------------------------------------------------------------------

    private List<GameEvent> placementStartedEvents() {
        List<GameEvent> events = new ArrayList<>();
        for (PlayerState p : players.values()) {
            Map<String, Object> payload = message("placement_started");
            payload.put("fleetConfig", fleetConfig());
            events.add(new GameEvent(p.id, payload));
        }
        return events;
    }

    private Map<String, Object> shotResultPayload(String by, Coord coord, ShotResult result,
                                                  boolean gameOver, boolean yourTurn) {
        Map<String, Object> payload = message("shot_result");
        payload.put("by", by);
        payload.put("cell", coord.format());
        payload.put("result", result.outcome().name());
        if (result.shipLength() != null) {
            payload.put("shipLength", result.shipLength());
        }
        payload.put("sunk", result.sunk());
        payload.put("sunkCells", result.sunkCells().stream().map(Coord::format).toList());
        payload.put("gameOver", gameOver);
        payload.put("yourTurn", yourTurn);
        return payload;
    }

    private Map<String, Object> gameOverPayload(PlayerState viewer, PlayerState other) {
        boolean viewerWon = other.board.allSunk() && !viewer.board.allSunk();
        Map<String, Object> payload = message("game_over");
        payload.put("winner", viewerWon ? "you" : "opponent");
        payload.put("yourFleet", fleetView(viewer.board));
        payload.put("opponentFleet", fleetView(other.board));
        payload.put("stats", statsView(viewer, other));
        return payload;
    }

    private Map<String, Object> statsView(PlayerState viewer, PlayerState other) {
        int viewerShots = viewer.shotsFired.size();
        int otherShots = other.shotsFired.size();
        Map<String, Object> stats = new LinkedHashMap<>();
        stats.put("yourShots", viewerShots);
        stats.put("yourHits", viewer.hits);
        stats.put("yourAccuracy", viewerShots == 0 ? 0.0 : (double) viewer.hits / viewerShots);
        stats.put("opponentShots", otherShots);
        stats.put("opponentHits", other.hits);
        stats.put("opponentAccuracy", otherShots == 0 ? 0.0 : (double) other.hits / otherShots);
        stats.put("shipsSunk", other.board.sunkCount());
        return stats;
    }

    private List<Map<String, Object>> fleetView(Board board) {
        List<Map<String, Object>> fleet = new ArrayList<>();
        for (Ship ship : board.ships()) {
            Map<String, Object> view = new LinkedHashMap<>();
            view.put("name", ship.name());
            view.put("length", ship.length());
            view.put("cells", ship.cells().stream().map(Coord::format).toList());
            view.put("hits", ship.hits());
            view.put("sunk", ship.isSunk());
            fleet.add(view);
        }
        return fleet;
    }

    public static List<Map<String, Object>> fleetConfig() {
        List<Map<String, Object>> config = new ArrayList<>();
        for (FleetSpec.ShipSpec spec : FleetSpec.STANDARD) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("name", spec.name());
            item.put("length", spec.length());
            item.put("quantity", spec.quantity());
            config.add(item);
        }
        return config;
    }

    private String opponentOf(String playerId) {
        for (String id : players.keySet()) {
            if (!id.equals(playerId)) {
                return id;
            }
        }
        return null;
    }

    private void touch() {
        lastActivityAt = System.currentTimeMillis();
    }

    private static GameEvent notInRoom(String playerId) {
        return error(playerId, "NOT_IN_ROOM", "Você não está nesta sala.");
    }

    private static GameEvent error(String playerId, String code, String message) {
        Map<String, Object> payload = message("error");
        payload.put("code", code);
        payload.put("message", message);
        return new GameEvent(playerId, payload);
    }

    private static Map<String, Object> message(String type) {
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("type", type);
        return payload;
    }
}
