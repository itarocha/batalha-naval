package com.batalhanaval.domain;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.List;

import static com.batalhanaval.TestFleets.guestFleet;
import static com.batalhanaval.TestFleets.guestFleetCells;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class BoardTest {

    private Board board;

    @BeforeEach
    void setUp() {
        board = new Board(FleetValidator.validate(guestFleet()));
    }

    @Test
    void missReturnsWaterResult() {
        ShotResult result = board.fireAt(Coord.parse("B2"));

        assertThat(result.outcome()).isEqualTo(ShotOutcome.MISS);
        assertThat(result.shipLength()).isNull();
        assertThat(result.sunk()).isFalse();
        assertThat(result.sunkCells()).isEmpty();
        assertThat(result.gameOver()).isFalse();
        assertThat(board.hasBeenShot(Coord.parse("B2"))).isTrue();
    }

    @Test
    void hitReturnsShipLengthButDoesNotSink() {
        ShotResult result = board.fireAt(Coord.parse("A10"));

        assertThat(result.outcome()).isEqualTo(ShotOutcome.HIT);
        assertThat(result.shipLength()).isEqualTo(5);
        assertThat(result.sunk()).isFalse();
        assertThat(result.sunkCells()).isEmpty();
        assertThat(result.gameOver()).isFalse();
    }

    @Test
    void sinkingShipReturnsAllCellsAndLength() {
        board.fireAt(Coord.parse("A10"));
        board.fireAt(Coord.parse("B10"));
        board.fireAt(Coord.parse("C10"));
        board.fireAt(Coord.parse("D10"));
        ShotResult result = board.fireAt(Coord.parse("E10"));

        assertThat(result.outcome()).isEqualTo(ShotOutcome.SUNK);
        assertThat(result.shipLength()).isEqualTo(5);
        assertThat(result.sunk()).isTrue();
        assertThat(result.sunkCells()).extracting(Coord::format)
                .containsExactly("A10", "B10", "C10", "D10", "E10");
        assertThat(result.gameOver()).isFalse();
        assertThat(board.sunkCount()).isEqualTo(1);
    }

    @Test
    void duplicateShotOnBoardIsRejected() {
        board.fireAt(Coord.parse("B2"));

        assertThatThrownBy(() -> board.fireAt(Coord.parse("B2")))
                .isInstanceOf(IllegalStateException.class);
    }

    @Test
    void sinkingAllShipsFinishesGameOnLastCell() {
        List<String> cells = guestFleetCells();
        ShotResult last = null;
        for (int i = 0; i < cells.size(); i++) {
            last = board.fireAt(Coord.parse(cells.get(i)));
            if (i < cells.size() - 1) {
                assertThat(last.gameOver()).as("jogo não deve acabar antes da 17ª casa").isFalse();
            }
        }

        assertThat(last).isNotNull();
        assertThat(last.gameOver()).isTrue();
        assertThat(last.outcome()).isEqualTo(ShotOutcome.SUNK);
        assertThat(board.allSunk()).isTrue();
        assertThat(board.sunkCount()).isEqualTo(5);
    }

    @Test
    void boardRequiresShips() {
        assertThatThrownBy(() -> new Board(List.of())).isInstanceOf(IllegalArgumentException.class);
    }
}
