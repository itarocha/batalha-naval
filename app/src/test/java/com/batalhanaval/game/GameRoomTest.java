package com.batalhanaval.game;

import com.batalhanaval.domain.ShipPlacement;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static com.batalhanaval.TestFleets.guestFleet;
import static com.batalhanaval.TestFleets.guestFleetCells;
import static com.batalhanaval.TestFleets.hostFleet;
import static com.batalhanaval.TestFleets.ship;
import static com.batalhanaval.TestFleets.waterCellsAgainstHost;
import static org.assertj.core.api.Assertions.assertThat;

class GameRoomTest {

    private static final String HOST = "session-host";
    private static final String GUEST = "session-guest";
    private static final String THIRD = "session-third";

    private GameRoom room;

    @BeforeEach
    void setUp() {
        room = new GameRoom("ABCD", HOST);
    }

    @Test
    void createsRoomWaitingForOpponent() {
        assertThat(room.phase()).isEqualTo(GamePhase.WAITING);
        assertThat(room.playerCount()).isEqualTo(1);
        assertThat(room.currentTurnId()).isNull();

        GameEvent created = room.roomCreatedEvent();
        assertThat(created.recipientId()).isEqualTo(HOST);
        assertThat(created.payload()).containsEntry("type", "room_created")
                .containsEntry("roomCode", "ABCD")
                .containsEntry("role", "HOST");
    }

    @Test
    void joinStartsPlacementAndRejectsThirdPlayer() {
        List<GameEvent> events = room.join(GUEST);

        assertThat(room.phase()).isEqualTo(GamePhase.PLACING);
        assertThat(room.playerCount()).isEqualTo(2);
        assertThat(eventFor(events, GUEST, "room_joined").payload())
                .containsEntry("roomCode", "ABCD")
                .containsEntry("role", "GUEST");
        assertThat(eventFor(events, HOST, "opponent_joined").payload())
                .containsEntry("roomCode", "ABCD");
        assertThat(events.stream().filter(e -> type(e).equals("placement_started"))).hasSize(2);
        Map<String, Object> placement = eventFor(events, HOST, "placement_started").payload();
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> fleetConfig = (List<Map<String, Object>>) placement.get("fleetConfig");
        assertThat(fleetConfig).hasSize(5);
        assertThat(fleetConfig).extracting(ship -> ship.get("name"))
                .containsExactly("Porta-aviões", "Encouraçado", "Destroier", "Submarino", "Barco de patrulha");
        assertThat(fleetConfig).extracting(ship -> ship.get("length"))
                .containsExactly(5, 4, 3, 3, 2);
        assertThat(fleetConfig).extracting(ship -> ship.get("quantity"))
                .containsExactly(1, 1, 1, 1, 1);

        List<GameEvent> thirdEvents = room.join(THIRD);
        assertThat(room.playerCount()).isEqualTo(2);
        assertError(thirdEvents, THIRD, "ROOM_FULL");
    }

    @Test
    void rejectingSecondPlayerAfterGameStartedKeepsState() {
        startGame();
        List<GameEvent> events = room.join(THIRD);
        assertError(events, THIRD, "ROOM_FULL");
        assertThat(room.phase()).isEqualTo(GamePhase.PLAYING);
    }

    @Test
    void placementFlowStartsGameWithHostTurn() {
        room.join(GUEST);

        List<GameEvent> hostPlacement = room.placeFleet(HOST, hostFleet());
        assertThat(room.phase()).isEqualTo(GamePhase.PLACING);
        assertThat(eventFor(hostPlacement, HOST, "fleet_accepted")).isNotNull();
        assertThat(eventFor(hostPlacement, GUEST, "opponent_ready")).isNotNull();
        assertThat(hostPlacement.stream().noneMatch(e -> type(e).equals("game_started"))).isTrue();

        List<GameEvent> guestPlacement = room.placeFleet(GUEST, guestFleet());
        assertThat(room.phase()).isEqualTo(GamePhase.PLAYING);
        assertThat(room.currentTurnId()).isEqualTo(HOST);
        assertThat(eventFor(guestPlacement, GUEST, "fleet_accepted")).isNotNull();
        assertThat(eventFor(guestPlacement, HOST, "opponent_ready")).isNotNull();
        assertThat(eventFor(guestPlacement, HOST, "game_started").payload())
                .containsEntry("yourTurn", true);
        assertThat(eventFor(guestPlacement, GUEST, "game_started").payload())
                .containsEntry("yourTurn", false);
    }

    @Test
    void invalidFleetIsRejectedAndPlayerCanTryAgain() {
        room.join(GUEST);
        List<ShipPlacement> overlapping = List.of(
                ship(5, "A1", "B1", "C1", "D1", "E1"),
                ship(4, "A1", "A2", "A3", "A4"),
                ship(3, "F1", "F2", "F3"),
                ship(3, "H5", "H6", "H7"),
                ship(2, "J9", "J10")
        );

        List<GameEvent> rejected = room.placeFleet(HOST, overlapping);
        assertError(rejected, HOST, "INVALID_FLEET");
        assertThat(room.phase()).isEqualTo(GamePhase.PLACING);

        List<GameEvent> accepted = room.placeFleet(HOST, hostFleet());
        assertThat(eventFor(accepted, HOST, "fleet_accepted")).isNotNull();

        List<GameEvent> duplicate = room.placeFleet(HOST, hostFleet());
        assertError(duplicate, HOST, "INVALID_PHASE");
    }

    @Test
    void cannotChangeFleetAfterGameStarted() {
        startGame();
        List<GameEvent> events = room.placeFleet(HOST, hostFleet());
        assertError(events, HOST, "INVALID_PHASE");
    }

    @Test
    void fireBeforeGameStartsIsRejected() {
        room.join(GUEST);
        assertError(room.fire(HOST, "A1"), HOST, "INVALID_PHASE");

        room.placeFleet(HOST, hostFleet());
        assertError(room.fire(HOST, "A1"), HOST, "INVALID_PHASE");
    }

    @Test
    void outOfTurnFireIsRejected() {
        startGame();

        List<GameEvent> events = room.fire(GUEST, "A2");

        assertError(events, GUEST, "NOT_YOUR_TURN");
        assertThat(room.currentTurnId()).isEqualTo(HOST);
        assertThat(room.phase()).isEqualTo(GamePhase.PLAYING);
    }

    @Test
    void invalidCoordinatesAreRejectedWithoutPassingTurn() {
        startGame();

        for (String invalid : new String[]{"K7", "A11", "C07", "", "   ", "7C"}) {
            assertError(room.fire(HOST, invalid), HOST, "INVALID_COORDINATE");
            assertThat(room.currentTurnId()).isEqualTo(HOST);
        }
        assertError(room.fire(HOST, null), HOST, "INVALID_COORDINATE");
        assertThat(room.currentTurnId()).isEqualTo(HOST);

        List<GameEvent> valid = room.fire(HOST, "a1");
        assertThat(eventFor(valid, HOST, "shot_result").payload())
                .containsEntry("result", "MISS")
                .containsEntry("cell", "A1");
        assertThat(room.currentTurnId()).isEqualTo(GUEST);
    }

    @Test
    void duplicateShotIsRejectedWithoutPassingTurn() {
        startGame();

        room.fire(HOST, "A1");        // erro
        room.fire(GUEST, "A2");       // erro
        assertThat(room.currentTurnId()).isEqualTo(HOST);

        List<GameEvent> duplicate = room.fire(HOST, "A1");
        assertError(duplicate, HOST, "ALREADY_SHOT");
        assertThat(room.currentTurnId()).isEqualTo(HOST);

        List<GameEvent> next = room.fire(HOST, "A10");
        assertThat(eventFor(next, HOST, "shot_result").payload())
                .containsEntry("result", "HIT")
                .containsEntry("shipLength", 5);
    }

    @Test
    void turnAlternatesAfterMissHitAndSunk() {
        startGame();

        List<GameEvent> miss = room.fire(HOST, "A1");
        assertShot(miss, HOST, "you", "A1", "MISS", null, false, false, false);
        assertShot(miss, GUEST, "opponent", "A1", "MISS", null, false, false, true);
        assertThat(room.currentTurnId()).isEqualTo(GUEST);

        List<GameEvent> guestMiss = room.fire(GUEST, "A2");
        assertShot(guestMiss, GUEST, "you", "A2", "MISS", null, false, false, false);
        assertShot(guestMiss, HOST, "opponent", "A2", "MISS", null, false, false, true);
        assertThat(room.currentTurnId()).isEqualTo(HOST);

        List<GameEvent> hit = room.fire(HOST, "A10");
        assertShot(hit, HOST, "you", "A10", "HIT", 5, false, false, false);
        assertShot(hit, GUEST, "opponent", "A10", "HIT", 5, false, false, true);
        assertThat(room.currentTurnId()).isEqualTo(GUEST);

        // Afunda o navio de 5 casas do convidado, alternando com erros do convidado.
        room.fire(GUEST, "B2");
        room.fire(HOST, "B10");
        room.fire(GUEST, "C2");
        room.fire(HOST, "C10");
        room.fire(GUEST, "D2");
        room.fire(HOST, "D10");
        room.fire(GUEST, "E2");
        List<GameEvent> sunk = room.fire(HOST, "E10");

        Map<String, Object> toShooter = eventFor(sunk, HOST, "shot_result").payload();
        assertThat(toShooter).containsEntry("result", "SUNK")
                .containsEntry("shipLength", 5)
                .containsEntry("sunk", true)
                .containsEntry("gameOver", false)
                .containsEntry("yourTurn", false);
        assertThat(strings(toShooter.get("sunkCells")))
                .containsExactly("A10", "B10", "C10", "D10", "E10");

        Map<String, Object> toDefender = eventFor(sunk, GUEST, "shot_result").payload();
        assertThat(toDefender).containsEntry("by", "opponent")
                .containsEntry("result", "SUNK")
                .containsEntry("yourTurn", true);
        assertThat(room.currentTurnId()).isEqualTo(GUEST);
        assertThat(room.phase()).isEqualTo(GamePhase.PLAYING);
    }

    @Test
    void shotResultsDoNotLeakFleetBeforeGameOver() {
        startGame();

        List<GameEvent> hitEvents = room.fire(HOST, "A10");
        for (GameEvent event : hitEvents) {
            Map<String, Object> payload = event.payload();
            assertThat(type(event)).isEqualTo("shot_result");
            assertThat(payload).doesNotContainKeys("yourFleet", "opponentFleet", "fleet", "ships");
            assertThat(payload.keySet()).isSubsetOf(
                    "type", "by", "cell", "result", "shipLength", "sunk", "sunkCells", "gameOver", "yourTurn");
        }

        List<GameEvent> missEvents = room.fire(GUEST, "A2");
        assertThat(eventFor(missEvents, GUEST, "shot_result").payload())
                .doesNotContainKey("shipLength");
    }

    @Test
    void fullGameFinishesWithWinnerStatsAndRevealedFleets() {
        startGame();
        List<String> targetCells = guestFleetCells();
        List<String> guestWater = waterCellsAgainstHost();
        List<GameEvent> lastHostEvents = List.of();
        List<GameEvent> lastGuestEvents = List.of();

        assertThat(targetCells).hasSize(17);
        assertThat(guestWater.size()).isGreaterThanOrEqualTo(16);

        for (int i = 0; i < targetCells.size(); i++) {
            lastHostEvents = room.fire(HOST, targetCells.get(i));
            if (i < targetCells.size() - 1) {
                assertThat(room.phase()).isEqualTo(GamePhase.PLAYING);
                assertThat(room.currentTurnId()).isEqualTo(GUEST);
                lastGuestEvents = room.fire(GUEST, guestWater.get(i));
                assertThat(room.phase()).isEqualTo(GamePhase.PLAYING);
                assertThat(room.currentTurnId()).isEqualTo(HOST);
                assertThat(lastGuestEvents.stream().noneMatch(e -> type(e).equals("game_over"))).isTrue();
            }
        }

        assertThat(room.phase()).isEqualTo(GamePhase.FINISHED);
        assertThat(room.currentTurnId()).isNull();

        Map<String, Object> hostShot = eventFor(lastHostEvents, HOST, "shot_result").payload();
        assertThat(hostShot).containsEntry("gameOver", true).containsEntry("yourTurn", false);
        Map<String, Object> guestShot = eventFor(lastHostEvents, GUEST, "shot_result").payload();
        assertThat(guestShot).containsEntry("by", "opponent").containsEntry("gameOver", true)
                .containsEntry("yourTurn", false);

        GameEvent hostOver = eventFor(lastHostEvents, HOST, "game_over");
        assertThat(hostOver.payload()).containsEntry("winner", "you");
        assertThat((List<?>) hostOver.payload().get("yourFleet")).hasSize(5);
        assertThat((List<?>) hostOver.payload().get("opponentFleet")).hasSize(5);
        @SuppressWarnings("unchecked")
        Map<String, Object> hostStats = (Map<String, Object>) hostOver.payload().get("stats");
        assertThat(hostStats).containsEntry("yourShots", 17)
                .containsEntry("yourHits", 17)
                .containsEntry("yourAccuracy", 1.0)
                .containsEntry("opponentShots", 16)
                .containsEntry("opponentHits", 0)
                .containsEntry("opponentAccuracy", 0.0)
                .containsEntry("shipsSunk", 5);

        GameEvent guestOver = eventFor(lastHostEvents, GUEST, "game_over");
        assertThat(guestOver.payload()).containsEntry("winner", "opponent");
        @SuppressWarnings("unchecked")
        Map<String, Object> guestStats = (Map<String, Object>) guestOver.payload().get("stats");
        assertThat(guestStats).containsEntry("yourShots", 16)
                .containsEntry("yourHits", 0)
                .containsEntry("opponentShots", 17)
                .containsEntry("opponentHits", 17)
                .containsEntry("shipsSunk", 0);

        List<?> revealedGuestFleet = (List<?>) hostOver.payload().get("opponentFleet");
        assertThat(revealedGuestFleet).hasSize(5);
        @SuppressWarnings("unchecked")
        Map<String, Object> carrier = (Map<String, Object>) revealedGuestFleet.get(0);
        assertThat(carrier).containsEntry("name", "Porta-aviões")
                .containsEntry("length", 5)
                .containsEntry("sunk", true);
        assertThat(strings(carrier.get("cells")))
                .containsExactly("A10", "B10", "C10", "D10", "E10");

        @SuppressWarnings("unchecked")
        Map<String, Object> patrolBoat = (Map<String, Object>) revealedGuestFleet.get(4);
        assertThat(patrolBoat).containsEntry("name", "Barco de patrulha")
                .containsEntry("length", 2)
                .containsEntry("sunk", true);
        assertThat(strings(patrolBoat.get("cells")))
                .containsExactly("J1", "J2");

        // Depois do fim, tiros e posicionamento são rejeitados.
        assertError(room.fire(GUEST, "A2"), GUEST, "INVALID_PHASE");
        assertError(room.placeFleet(HOST, hostFleet()), HOST, "INVALID_PHASE");
    }

    @Test
    void rematchNeedsBothPlayersAndResetsMatch() {
        startGame();
        assertError(room.rematch(HOST), HOST, "REMATCH_NOT_ALLOWED");

        finishGame();

        List<GameEvent> hostRequest = room.rematch(HOST);
        assertThat(room.phase()).isEqualTo(GamePhase.FINISHED);
        assertThat(eventFor(hostRequest, HOST, "rematch_pending").payload())
                .containsEntry("youRequested", true)
                .containsEntry("opponentRequested", false);
        assertThat(eventFor(hostRequest, GUEST, "rematch_pending").payload())
                .containsEntry("youRequested", false)
                .containsEntry("opponentRequested", true);
        assertThat(hostRequest.stream().noneMatch(e -> type(e).equals("rematch_started"))).isTrue();

        // Pedido repetido do mesmo jogador continua pendente e não inicia.
        List<GameEvent> repeated = room.rematch(HOST);
        assertThat(repeated.stream().noneMatch(e -> type(e).equals("rematch_started"))).isTrue();
        assertThat(room.phase()).isEqualTo(GamePhase.FINISHED);

        List<GameEvent> guestRequest = room.rematch(GUEST);
        assertThat(room.phase()).isEqualTo(GamePhase.PLACING);
        assertThat(room.currentTurnId()).isNull();
        for (String recipient : new String[]{HOST, GUEST}) {
            Map<String, Object> started = eventFor(guestRequest, recipient, "rematch_started").payload();
            assertThat((List<?>) started.get("fleetConfig")).hasSize(5);
        }

        // Novo posicionamento e nova partida: host volta a começar.
        List<GameEvent> newPlacement = new ArrayList<>();
        newPlacement.addAll(room.placeFleet(GUEST, guestFleet()));
        newPlacement.addAll(room.placeFleet(HOST, hostFleet()));
        assertThat(room.phase()).isEqualTo(GamePhase.PLAYING);
        assertThat(room.currentTurnId()).isEqualTo(HOST);
        assertThat(eventFor(newPlacement, HOST, "game_started").payload())
                .containsEntry("yourTurn", true);
        assertThat(eventFor(newPlacement, GUEST, "game_started").payload())
                .containsEntry("yourTurn", false);

        // Tabuleiros e tiros foram zerados: A10 volta a ser um HIT válido.
        List<GameEvent> freshShot = room.fire(HOST, "A10");
        assertThat(eventFor(freshShot, HOST, "shot_result").payload())
                .containsEntry("result", "HIT");
    }

    @Test
    void rematchAfterFirstRequestAndThenGameRestartWorksWithStarShot() {
        startGame();
        finishGame();
        // O primeiro jogador a pedir revanche é o host; o segundo, o convidado.
        room.rematch(GUEST);
        List<GameEvent> events = room.rematch(HOST);
        assertThat(room.phase()).isEqualTo(GamePhase.PLACING);
        assertThat(eventFor(events, GUEST, "rematch_started")).isNotNull();
        assertThat(eventFor(events, HOST, "rematch_started")).isNotNull();
    }

    @Test
    void disconnectWaitingHostClosesRoomSilently() {
        assertThat(room.disconnect(HOST)).isEmpty();
        assertThat(room.isClosed()).isTrue();
        assertThat(room.join(GUEST).get(0).payload()).containsEntry("code", "ROOM_NOT_FOUND");
    }

    @Test
    void disconnectDuringMatchNotifiesOpponentAndBlocksFurtherActions() {
        startGame();

        List<GameEvent> events = room.disconnect(HOST);

        assertThat(events).hasSize(1);
        assertThat(events.get(0).recipientId()).isEqualTo(GUEST);
        assertThat(events.get(0).payload()).containsEntry("type", "opponent_left");
        assertThat(room.isClosed()).isTrue();
        assertThat(room.disconnect(GUEST)).isEmpty();
        assertError(room.fire(GUEST, "A2"), GUEST, "ROOM_NOT_FOUND");
        assertError(room.rematch(GUEST), GUEST, "ROOM_NOT_FOUND");
    }

    @Test
    void unknownPlayerActionsAreRejected() {
        startGame();
        assertError(room.placeFleet(THIRD, hostFleet()), THIRD, "NOT_IN_ROOM");
        assertError(room.fire(THIRD, "A1"), THIRD, "NOT_IN_ROOM");
        assertError(room.rematch(THIRD), THIRD, "NOT_IN_ROOM");
    }

    @Test
    void roomExpiresAfterTtlWithoutActivity() {
        long now = room.lastActivityAt();
        assertThat(room.isExpired(now + 1000, 5000)).isFalse();
        assertThat(room.isExpired(now + 6000, 5000)).isTrue();
    }

    // ------------------------------------------------------------------
    // Helpers
    // ------------------------------------------------------------------

    private void startGame() {
        room.join(GUEST);
        room.placeFleet(HOST, hostFleet());
        room.placeFleet(GUEST, guestFleet());
    }

    private void finishGame() {
        List<String> targetCells = guestFleetCells();
        List<String> guestWater = waterCellsAgainstHost();
        for (int i = 0; i < targetCells.size(); i++) {
            room.fire(HOST, targetCells.get(i));
            if (i < targetCells.size() - 1) {
                room.fire(GUEST, guestWater.get(i));
            }
        }
        assertThat(room.phase()).isEqualTo(GamePhase.FINISHED);
    }

    @SuppressWarnings("unchecked")
    private static List<String> strings(Object value) {
        return (List<String>) value;
    }

    private static String type(GameEvent event) {
        return String.valueOf(event.payload().get("type"));
    }

    private static GameEvent eventFor(List<GameEvent> events, String recipient, String type) {
        return events.stream()
                .filter(e -> e.recipientId().equals(recipient) && type(e).equals(type))
                .findFirst()
                .orElseThrow(() -> new AssertionError(
                        "Evento " + type + " não encontrado para " + recipient + " em " + events));
    }

    private static void assertError(List<GameEvent> events, String recipient, String code) {
        Map<String, Object> payload = eventFor(events, recipient, "error").payload();
        assertThat(payload).containsEntry("code", code);
        assertThat(payload.get("message")).isInstanceOf(String.class);
        assertThat((String) payload.get("message")).isNotBlank();
    }

    private static void assertShot(List<GameEvent> events, String recipient, String by, String cell,
                                   String result, Integer shipLength, boolean sunk, boolean gameOver,
                                   boolean yourTurn) {
        Map<String, Object> payload = eventFor(events, recipient, "shot_result").payload();
        assertThat(payload).containsEntry("by", by)
                .containsEntry("cell", cell)
                .containsEntry("result", result)
                .containsEntry("sunk", sunk)
                .containsEntry("gameOver", gameOver)
                .containsEntry("yourTurn", yourTurn);
        if (shipLength == null) {
            assertThat(payload).doesNotContainKey("shipLength");
        } else {
            assertThat(payload).containsEntry("shipLength", shipLength);
        }
        assertThat(payload.get("sunkCells")).isInstanceOf(List.class);
    }
}
