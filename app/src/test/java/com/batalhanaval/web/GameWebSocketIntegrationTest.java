package com.batalhanaval.web;

import com.batalhanaval.TestFleets;
import com.batalhanaval.domain.Coord;
import com.batalhanaval.domain.ShipPlacement;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.beans.factory.annotation.Value;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.WebSocket;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class GameWebSocketIntegrationTest {

    @Value("${local.server.port}")
    private int port;

    @Autowired
    private ObjectMapper objectMapper;

    private final HttpClient httpClient = HttpClient.newHttpClient();
    private final List<WsClient> clients = new ArrayList<>();

    @BeforeEach
    void setUp() {
        clients.clear();
    }

    @AfterEach
    void tearDown() {
        for (WsClient client : clients) {
            client.close();
        }
    }

    @Test
    void servesIndexPageAndLanInfo() throws Exception {
        HttpResponse<String> index = httpClient.send(
                HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/")).GET().build(),
                HttpResponse.BodyHandlers.ofString());
        assertThat(index.statusCode()).isEqualTo(200);
        assertThat(index.body()).contains("BATALHA NAVAL");

        HttpResponse<String> lanInfo = httpClient.send(
                HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/lan-info")).GET().build(),
                HttpResponse.BodyHandlers.ofString());
        assertThat(lanInfo.statusCode()).isEqualTo(200);
        JsonNode info = objectMapper.readTree(lanInfo.body());
        assertThat(info.get("port").asInt()).isEqualTo(port);
        assertThat(info.get("addresses").isArray()).isTrue();
    }

    @Test
    void twoClientsPlayFullMatchRematchAndRejectThirdPlayer() throws Exception {
        WsClient host = connect();
        WsClient guest = connect();
        WsClient third = connect();

        // Host cria a sala.
        send(host, Map.of("type", "create_room"));
        JsonNode created = host.next("room_created");
        String code = created.get("roomCode").asString();
        assertThat(code).matches("[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}");
        assertThat(created.get("role").asString()).isEqualTo("HOST");

        // Convidado entra com código em minúsculas.
        send(guest, Map.of("type", "join_room", "roomCode", code.toLowerCase()));
        assertThat(guest.next("room_joined").get("roomCode").asString()).isEqualTo(code);
        assertThat(host.next("opponent_joined").get("roomCode").asString()).isEqualTo(code);
        JsonNode hostPlacement = host.next("placement_started");
        JsonNode guestPlacement = guest.next("placement_started");
        assertThat(hostPlacement.get("fleetConfig").size()).isEqualTo(5);
        assertThat(guestPlacement.get("fleetConfig").size()).isEqualTo(5);

        // Terceiro jogador é rejeitado.
        send(third, Map.of("type", "join_room", "roomCode", code));
        JsonNode full = third.next("error");
        assertThat(full.get("code").asString()).isEqualTo("ROOM_FULL");

        // Frota inválida é rejeitada e não trava o posicionamento.
        Map<String, Object> invalidFleet = new LinkedHashMap<>();
        invalidFleet.put("type", "place_fleet");
        invalidFleet.put("ships", fleetPayload(List.of(
                TestFleets.ship(5, "A1", "B2", "C3", "D4", "E5"),
                TestFleets.ship(4, "A3", "B3", "C3", "D3"),
                TestFleets.ship(3, "F1", "F2", "F3"),
                TestFleets.ship(3, "H5", "H6", "H7"),
                TestFleets.ship(2, "J9", "J10"))));
        send(host, invalidFleet);
        assertThat(host.next("error").get("code").asString()).isEqualTo("INVALID_FLEET");

        // Posicionamento válido dos dois.
        send(host, fleetMessage(TestFleets.hostFleet()));
        assertThat(host.next("fleet_accepted").get("type").asString()).isEqualTo("fleet_accepted");
        assertThat(guest.next("opponent_ready").get("type").asString()).isEqualTo("opponent_ready");

        send(guest, fleetMessage(TestFleets.guestFleet()));
        assertThat(guest.next("fleet_accepted").get("type").asString()).isEqualTo("fleet_accepted");
        assertThat(host.next("opponent_ready").get("type").asString()).isEqualTo("opponent_ready");
        JsonNode hostStart = host.next("game_started");
        JsonNode guestStart = guest.next("game_started");
        assertThat(hostStart.get("yourTurn").asBoolean()).isTrue();
        assertThat(guestStart.get("yourTurn").asBoolean()).isFalse();

        // Convidado não pode disparar fora do turno.
        send(guest, Map.of("type", "fire", "cell", "A2"));
        assertThat(guest.next("error").get("code").asString()).isEqualTo("NOT_YOUR_TURN");

        // Host acerta o porta-aviões (5) do convidado.
        send(host, Map.of("type", "fire", "cell", "A10"));
        JsonNode hostHit = host.next("shot_result");
        assertThat(hostHit.get("by").asString()).isEqualTo("you");
        assertThat(hostHit.get("result").asString()).isEqualTo("HIT");
        assertThat(hostHit.get("shipLength").asInt()).isEqualTo(5);
        assertThat(hostHit.get("yourTurn").asBoolean()).isFalse();
        JsonNode guestHit = guest.next("shot_result");
        assertThat(guestHit.get("by").asString()).isEqualTo("opponent");
        assertThat(guestHit.get("yourTurn").asBoolean()).isTrue();

        // Convidado erra; depois host tenta repetir a coordenada (rejeitado).
        send(guest, Map.of("type", "fire", "cell", "A2"));
        assertThat(guest.next("shot_result").get("result").asString()).isEqualTo("MISS");
        assertThat(host.next("shot_result").get("result").asString()).isEqualTo("MISS");

        send(host, Map.of("type", "fire", "cell", "A10"));
        assertThat(host.next("error").get("code").asString()).isEqualTo("ALREADY_SHOT");

        // Restante da partida até o host afundar toda a frota.
        List<String> targets = TestFleets.guestFleetCells();
        List<String> water = TestFleets.waterCellsAgainstHost();
        for (int i = 1; i < targets.size(); i++) {
            send(host, Map.of("type", "fire", "cell", targets.get(i)));
            JsonNode hostShot = host.next("shot_result");
            JsonNode guestShot = guest.next("shot_result");
            assertThat(hostShot.get("cell").asString()).isEqualTo(targets.get(i));
            assertThat(guestShot.get("cell").asString()).isEqualTo(targets.get(i));
            if (i == targets.size() - 1) {
                assertThat(hostShot.get("gameOver").asBoolean()).isTrue();
                assertThat(guestShot.get("gameOver").asBoolean()).isTrue();
                assertThat(hostShot.get("yourTurn").asBoolean()).isFalse();
                assertThat(guestShot.get("yourTurn").asBoolean()).isFalse();
            } else {
                send(guest, Map.of("type", "fire", "cell", water.get(i)));
                assertThat(guest.next("shot_result").get("result").asString()).isEqualTo("MISS");
                assertThat(host.next("shot_result").get("result").asString()).isEqualTo("MISS");
            }
        }

        JsonNode hostOver = host.next("game_over");
        JsonNode guestOver = guest.next("game_over");
        assertThat(hostOver.get("winner").asString()).isEqualTo("you");
        assertThat(guestOver.get("winner").asString()).isEqualTo("opponent");
        assertThat(hostOver.get("yourFleet").size()).isEqualTo(5);
        assertThat(hostOver.get("opponentFleet").size()).isEqualTo(5);
        assertThat(hostOver.get("stats").get("yourShots").asInt()).isEqualTo(17);
        assertThat(hostOver.get("stats").get("yourHits").asInt()).isEqualTo(17);
        assertThat(hostOver.get("stats").get("opponentShots").asInt()).isEqualTo(16);
        assertThat(hostOver.get("stats").get("shipsSunk").asInt()).isEqualTo(5);

        // Revanche: primeiro pedido fica pendente, segundo inicia nova fase de posicionamento.
        send(host, Map.of("type", "rematch"));
        JsonNode hostPending = host.next("rematch_pending");
        assertThat(hostPending.get("youRequested").asBoolean()).isTrue();
        assertThat(hostPending.get("opponentRequested").asBoolean()).isFalse();
        JsonNode guestPending = guest.next("rematch_pending");
        assertThat(guestPending.get("youRequested").asBoolean()).isFalse();
        assertThat(guestPending.get("opponentRequested").asBoolean()).isTrue();

        send(guest, Map.of("type", "rematch"));
        assertThat(host.next("rematch_started").get("fleetConfig").size()).isEqualTo(5);
        assertThat(guest.next("rematch_started").get("fleetConfig").size()).isEqualTo(5);

        // Após revanche, é preciso posicionar novamente.
        send(host, Map.of("type", "fire", "cell", "A10"));
        assertThat(host.next("error").get("code").asString()).isEqualTo("INVALID_PHASE");
    }

    @Test
    void malformedMessagesAndUnknownRoomsReturnErrorsWithoutClosing() throws Exception {
        WsClient client = connect();

        client.send("{not json");
        assertThat(client.next("error").get("code").asString()).isEqualTo("BAD_MESSAGE");

        client.send("[]");
        assertThat(client.next("error").get("code").asString()).isEqualTo("BAD_MESSAGE");

        send(client, Map.of("type", "does_not_exist"));
        assertThat(client.next("error").get("code").asString()).isEqualTo("BAD_MESSAGE");

        send(client, Map.of("type", "join_room", "roomCode", "ZZZZ"));
        assertThat(client.next("error").get("code").asString()).isEqualTo("ROOM_NOT_FOUND");

        send(client, Map.of("type", "fire", "cell", "A1"));
        assertThat(client.next("error").get("code").asString()).isEqualTo("NOT_IN_ROOM");

        // A conexão continua utilizável.
        send(client, Map.of("type", "create_room"));
        assertThat(client.next("room_created").get("role").asString()).isEqualTo("HOST");
    }

    @Test
    void disconnectNotifiesOpponent() throws Exception {
        WsClient host = connect();
        WsClient guest = connect();

        send(host, Map.of("type", "create_room"));
        String code = host.next("room_created").get("roomCode").asString();
        send(guest, Map.of("type", "join_room", "roomCode", code));
        guest.next("room_joined");
        host.next("opponent_joined");
        host.next("placement_started");
        guest.next("placement_started");

        guest.close();

        JsonNode left = host.next("opponent_left");
        assertThat(left.get("message").asString()).isNotBlank();
        send(host, Map.of("type", "rematch"));
        assertThat(host.next("error").get("code").asString()).isEqualTo("ROOM_NOT_FOUND");
    }

    // ------------------------------------------------------------------
    // Helpers
    // ------------------------------------------------------------------

    private WsClient connect() {
        WsClient client = new WsClient();
        clients.add(client);
        return client;
    }

    private void send(WsClient client, Map<String, Object> payload) throws Exception {
        client.send(objectMapper.writeValueAsString(payload));
    }

    private Map<String, Object> fleetMessage(List<ShipPlacement> fleet) {
        Map<String, Object> message = new LinkedHashMap<>();
        message.put("type", "place_fleet");
        message.put("ships", fleetPayload(fleet));
        return message;
    }

    private List<Map<String, Object>> fleetPayload(List<ShipPlacement> fleet) {
        List<Map<String, Object>> ships = new ArrayList<>();
        for (ShipPlacement placement : fleet) {
            Map<String, Object> ship = new LinkedHashMap<>();
            ship.put("length", placement.length());
            ship.put("cells", placement.cells().stream().map(Coord::format).toList());
            ships.add(ship);
        }
        return ships;
    }

    private final class WsClient {
        private final BlockingQueue<String> messages = new LinkedBlockingQueue<>();
        private final StringBuilder partial = new StringBuilder();
        private final WebSocket webSocket;

        private WsClient() {
            this.webSocket = httpClient.newWebSocketBuilder()
                    .connectTimeout(Duration.ofSeconds(5))
                    .buildAsync(URI.create("ws://localhost:" + port + "/ws"), new WebSocket.Listener() {
                        @Override
                        public void onOpen(WebSocket ws) {
                            ws.request(1);
                        }

                        @Override
                        public CompletionStage<?> onText(WebSocket ws, CharSequence data, boolean last) {
                            partial.append(data);
                            if (last) {
                                messages.add(partial.toString());
                                partial.setLength(0);
                            }
                            ws.request(1);
                            return null;
                        }

                        @Override
                        public CompletionStage<?> onClose(WebSocket ws, int statusCode, String reason) {
                            return null;
                        }

                        @Override
                        public void onError(WebSocket ws, Throwable error) {
                            // A falha é percebida como timeout nos testes.
                        }
                    })
                    .orTimeout(5, TimeUnit.SECONDS)
                    .join();
        }

        void send(String json) throws Exception {
            webSocket.sendText(json, true).get(3, TimeUnit.SECONDS);
        }

        JsonNode next(String expectedType) throws Exception {
            long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
            while (true) {
                long remaining = deadline - System.nanoTime();
                if (remaining <= 0) {
                    throw new AssertionError("Timeout aguardando mensagem do tipo " + expectedType);
                }
                String json = messages.poll(remaining, TimeUnit.NANOSECONDS);
                if (json == null) {
                    throw new AssertionError("Timeout aguardando mensagem do tipo " + expectedType);
                }
                JsonNode node = objectMapper.readTree(json);
                if (expectedType.equals(node.get("type").asString())) {
                    return node;
                }
            }
        }

        void close() {
            try {
                if (!webSocket.isOutputClosed()) {
                    webSocket.sendClose(WebSocket.NORMAL_CLOSURE, "fim do teste")
                            .get(1, TimeUnit.SECONDS);
                }
            } catch (Exception ignored) {
                webSocket.abort();
            }
        }
    }
}
