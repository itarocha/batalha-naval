package com.batalhanaval.domain;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class CoordTest {

    @Test
    void parseAllColumnsAndRows() {
        for (int col = 0; col < 10; col++) {
            for (int row = 0; row < 10; row++) {
                Coord coord = new Coord(col, row);
                String text = "" + (char) ('A' + col) + (row + 1);
                assertThat(coord.format()).isEqualTo(text);
                assertThat(Coord.parse(text)).isEqualTo(coord);
            }
        }
    }

    @Test
    void parseNormalizesCaseAndWhitespace() {
        assertThat(Coord.parse(" c7 ")).isEqualTo(new Coord(2, 6));
        assertThat(Coord.parse("j10")).isEqualTo(new Coord(9, 9));
    }

    @Test
    void rejectsInvalidCoordinates() {
        String[] invalid = {"K1", "A0", "A11", "C07", "", "7C", "AA1", "A-1", "A 1", "J100"};
        for (String text : invalid) {
            assertThatThrownBy(() -> Coord.parse(text))
                    .as("coordenada inválida: '%s'", text)
                    .isInstanceOf(IllegalArgumentException.class);
        }
        assertThatThrownBy(() -> Coord.parse(null)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void constructorRejectsOutOfBounds() {
        assertThatThrownBy(() -> new Coord(-1, 0)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new Coord(10, 0)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new Coord(0, -1)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new Coord(0, 10)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void compareToIsRowMajor() {
        assertThat(Coord.parse("A2")).isGreaterThan(Coord.parse("J1"));
        assertThat(Coord.parse("B1")).isGreaterThan(Coord.parse("A1"));
    }
}
