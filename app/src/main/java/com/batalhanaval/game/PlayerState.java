package com.batalhanaval.game;

import com.batalhanaval.domain.Board;
import com.batalhanaval.domain.Coord;

import java.util.HashSet;
import java.util.Set;

/**
 * Estado de um jogador dentro de uma sala. O id é o id da sessão WebSocket.
 */
final class PlayerState {

    final String id;
    Board board;
    boolean fleetReady;
    boolean rematchRequested;
    final Set<Coord> shotsFired = new HashSet<>();
    int hits;

    PlayerState(String id) {
        this.id = id;
    }

    void resetForRematch() {
        board = null;
        fleetReady = false;
        rematchRequested = false;
        shotsFired.clear();
        hits = 0;
    }
}
