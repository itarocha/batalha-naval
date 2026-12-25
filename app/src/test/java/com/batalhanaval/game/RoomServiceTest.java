package com.batalhanaval.game;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class RoomServiceTest {

    private RoomService service;

    @BeforeEach
    void setUp() {
        service = new RoomService();
    }

    @Test
    void createRoomGeneratesReadableCodeAndMembership() {
        List<GameEvent> events = service.createRoom("host");

        assertThat(events).hasSize(1);
        GameEvent event = events.get(0);
        assertThat(event.recipientId()).isEqualTo("host");
        assertThat(event.payload()).containsEntry("type", "room_created")
                .containsEntry("role", "HOST");
        String code = (String) event.payload().get("roomCode");
        assertThat(code).hasSize(4).matches("[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}");
        assertThat(service.roomCount()).isEqualTo(1);
        assertThat(service.hasMembership("host")).isTrue();
        assertThat(service.requireRoom("host").code()).isEqualTo(code);
    }

    @Test
    void createsDistinctRoomsForDifferentHosts() {
        String first = (String) service.createRoom("host-1").get(0).payload().get("roomCode");
        String second = (String) service.createRoom("host-2").get(0).payload().get("roomCode");

        assertThat(second).isNotEqualTo(first);
        assertThat(service.roomCount()).isEqualTo(2);
    }

    @Test
    void createRoomTwiceForSameSessionFails() {
        service.createRoom("host");

        assertThatThrownBy(() -> service.createRoom("host"))
                .isInstanceOf(GameException.class)
                .satisfies(e -> assertThat(((GameException) e).code()).isEqualTo("ALREADY_IN_ROOM"));
    }

    @Test
    void guestJoinsRoomWithLowercaseCodeAndReceivesEvents() {
        String code = (String) service.createRoom("host").get(0).payload().get("roomCode");

        List<GameEvent> events = service.joinRoom("guest", " " + code.toLowerCase() + " ");

        assertThat(events.stream().anyMatch(e -> e.recipientId().equals("guest")
                && e.payload().get("type").equals("room_joined"))).isTrue();
        assertThat(events.stream().filter(e -> e.payload().get("type").equals("placement_started")))
                .hasSize(2);
        assertThat(service.requireRoom("guest").code()).isEqualTo(code);
        assertThat(service.hasMembership("guest")).isTrue();
        GameRoom room = service.requireRoom("host");
        assertThat(room.phase()).isEqualTo(GamePhase.PLACING);
        assertThat(room.playerCount()).isEqualTo(2);
    }

    @Test
    void thirdPlayerIsRejectedAndNotRegistered() {
        String code = (String) service.createRoom("host").get(0).payload().get("roomCode");
        service.joinRoom("guest", code);

        List<GameEvent> events = service.joinRoom("third", code);

        assertThat(events).hasSize(1);
        assertThat(events.get(0).recipientId()).isEqualTo("third");
        assertThat(events.get(0).payload()).containsEntry("type", "error")
                .containsEntry("code", "ROOM_FULL");
        assertThat(service.hasMembership("third")).isFalse();
        assertThat(service.requireRoom("host").playerCount()).isEqualTo(2);
    }

    @Test
    void joiningAgainFromSameSessionFails() {
        String code = (String) service.createRoom("host").get(0).payload().get("roomCode");
        service.joinRoom("guest", code);

        assertThatThrownBy(() -> service.joinRoom("guest", code))
                .isInstanceOf(GameException.class)
                .satisfies(e -> assertThat(((GameException) e).code()).isEqualTo("ALREADY_IN_ROOM"));
    }

    @Test
    void joiningUnknownOrInvalidCodeFails() {
        service.createRoom("host");

        for (String bad : new String[]{"ZZZZ", "", "   ", null, "AB", "ABCDE", "A1CD"}) {
            assertThatThrownBy(() -> service.joinRoom("guest", bad))
                    .isInstanceOf(GameException.class)
                    .satisfies(e -> assertThat(((GameException) e).code()).isEqualTo("ROOM_NOT_FOUND"));
        }
        assertThat(service.hasMembership("guest")).isFalse();
    }

    @Test
    void requireRoomWithoutMembershipFails() {
        assertThatThrownBy(() -> service.requireRoom("nobody"))
                .isInstanceOf(GameException.class)
                .satisfies(e -> assertThat(((GameException) e).code()).isEqualTo("NOT_IN_ROOM"));
    }

    @Test
    void disconnectHostNotifiesGuestAndRemovesRoom() {
        String code = (String) service.createRoom("host").get(0).payload().get("roomCode");
        service.joinRoom("guest", code);

        List<GameEvent> events = service.disconnect("host");

        assertThat(events).hasSize(1);
        assertThat(events.get(0).recipientId()).isEqualTo("guest");
        assertThat(events.get(0).payload()).containsEntry("type", "opponent_left");
        assertThat(service.roomCount()).isZero();
        assertThatThrownBy(() -> service.requireRoom("guest"))
                .isInstanceOf(GameException.class)
                .satisfies(e -> assertThat(((GameException) e).code()).isEqualTo("ROOM_NOT_FOUND"));
        assertThat(service.disconnect("guest")).isEmpty();
        assertThat(service.hasMembership("guest")).isFalse();
    }

    @Test
    void disconnectWaitingHostJustRemovesRoom() {
        service.createRoom("host");

        assertThat(service.disconnect("host")).isEmpty();
        assertThat(service.roomCount()).isZero();
        assertThat(service.hasMembership("host")).isFalse();
    }

    @Test
    void disconnectUnknownSessionIsNoOp() {
        assertThat(service.disconnect("unknown")).isEmpty();
    }

    @Test
    void remainingPlayerCanCreateOrJoinAnotherRoomAfterOpponentDisconnect() {
        String code = (String) service.createRoom("guest").get(0).payload().get("roomCode");
        service.joinRoom("host", code);

        service.disconnect("host");

        // A sessão restante ainda tem o vínculo antigo, mas pode seguir para outra sala.
        assertThatThrownBy(() -> service.requireRoom("guest"))
                .isInstanceOf(GameException.class)
                .satisfies(e -> assertThat(((GameException) e).code()).isEqualTo("ROOM_NOT_FOUND"));

        List<GameEvent> created = service.createRoom("guest");
        assertThat(created.get(0).payload()).containsEntry("type", "room_created");
        assertThat(service.hasMembership("guest")).isTrue();

        // O mesmo vale para o convidado que ficou sozinho e quer entrar em outra sala.
        String oldCode = (String) service.createRoom("host-b").get(0).payload().get("roomCode");
        service.joinRoom("guest-b", oldCode);
        service.disconnect("host-b");

        String otherCode = (String) service.createRoom("host-c").get(0).payload().get("roomCode");
        List<GameEvent> joined = service.joinRoom("guest-b", otherCode);
        assertThat(joined.get(0).payload()).containsEntry("type", "room_joined");
        assertThat(joined.get(0).payload()).containsEntry("roomCode", otherCode);
    }

    @Test
    void cleanupExpiredRemovesOldRoomsAndMemberships() {
        String codeActive = (String) service.createRoom("host-active").get(0).payload().get("roomCode");
        service.joinRoom("guest-active", codeActive);

        long future = System.currentTimeMillis() + Duration.ofMinutes(61).toMillis();
        int removed = service.cleanupExpired(future);

        assertThat(removed).isEqualTo(1);
        assertThat(service.roomCount()).isZero();
        assertThat(service.hasMembership("host-active")).isFalse();
        assertThat(service.hasMembership("guest-active")).isFalse();
        assertThat(service.cleanupExpired(future)).isZero();
    }

    @Test
    void cleanupKeepsRecentRooms() {
        service.createRoom("host");
        long almostExpired = System.currentTimeMillis() + Duration.ofMinutes(59).toMillis();

        assertThat(service.cleanupExpired(almostExpired)).isZero();
        assertThat(service.roomCount()).isEqualTo(1);
    }
}
