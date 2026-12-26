package com.batalhanaval;

import com.batalhanaval.domain.Coord;
import com.batalhanaval.domain.ShipPlacement;

import java.util.ArrayList;
import java.util.List;

/**
 * Frotas fixas usadas nos testes.
 *
 * Frota do host: A1-E1 (5), A3-D3 (4), F1-F3 (3), H5-H7 (3), J9-J10 (2).
 * Frota do convidado: A10-E10 (5), A5-A8 (4), C5-C7 (3), E5-G5 (3), J1-J2 (2).
 */
public final class TestFleets {

    private TestFleets() {
    }

    public static ShipPlacement ship(int length, String... cells) {
        List<Coord> coords = new ArrayList<>();
        for (String cell : cells) {
            coords.add(Coord.parse(cell));
        }
        return new ShipPlacement(length, coords);
    }

    public static List<ShipPlacement> hostFleet() {
        return List.of(
                ship(5, "A1", "B1", "C1", "D1", "E1"),
                ship(4, "A3", "B3", "C3", "D3"),
                ship(3, "F1", "F2", "F3"),
                ship(3, "H5", "H6", "H7"),
                ship(2, "J9", "J10")
        );
    }

    public static List<ShipPlacement> guestFleet() {
        return List.of(
                ship(5, "A10", "B10", "C10", "D10", "E10"),
                ship(4, "A5", "A6", "A7", "A8"),
                ship(3, "C5", "C6", "C7"),
                ship(3, "E5", "F5", "G5"),
                ship(2, "J1", "J2")
        );
    }

    /** Casas da frota do convidado na ordem em que serão atingidas nos testes de partida completa. */
    public static List<String> guestFleetCells() {
        return List.of(
                "A10", "B10", "C10", "D10", "E10",
                "A5", "A6", "A7", "A8",
                "C5", "C6", "C7",
                "E5", "F5", "G5",
                "J1", "J2"
        );
    }

    /** Casas de água no tabuleiro do host, seguras para o convidado disparar sem acertar navios. */
    public static List<String> waterCellsAgainstHost() {
        return List.of(
                "A2", "B2", "C2", "D2", "E2",
                "G1", "G2", "G3",
                "H1", "H2",
                "I1", "I2", "I3", "I4", "I5",
                "E3"
        );
    }
}
