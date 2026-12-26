package com.batalhanaval.domain;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Valida um posicionamento de frota e constrói os navios.
 *
 * Regras: 5 navios (5, 4, 3, 3, 2), todos dentro do tabuleiro, contíguos e retos
 * (horizontal ou vertical). Navios podem encostar, mas não podem compartilhar casas.
 */
public final class FleetValidator {

    private FleetValidator() {
    }

    public static List<Ship> validate(List<ShipPlacement> placements) {
        if (placements == null || placements.size() != FleetSpec.TOTAL_SHIPS) {
            throw new FleetValidationException("A frota deve ter exatamente 5 navios.");
        }

        List<Integer> lengths = new ArrayList<>();
        for (ShipPlacement placement : placements) {
            if (placement == null) {
                throw new FleetValidationException("Posicionamento de navio inválido.");
            }
            lengths.add(placement.length());
        }
        lengths.sort(Integer::compareTo);
        if (!lengths.equals(FleetSpec.REQUIRED_LENGTHS)) {
            throw new FleetValidationException(
                    "A frota deve conter 1 navio de 5, 1 de 4, 2 de 3 e 1 de 2 casas.");
        }

        Set<Coord> occupied = new HashSet<>();
        Map<Integer, Integer> seenByLength = new HashMap<>();
        List<Ship> ships = new ArrayList<>();

        for (ShipPlacement placement : placements) {
            int length = placement.length();
            List<Coord> cells = placement.cells();
            if (cells == null || cells.size() != length) {
                throw new FleetValidationException(
                        "O navio de comprimento " + length + " deve ocupar exatamente " + length + " casa(s).");
            }
            if (cells.contains(null)) {
                throw new FleetValidationException("Coordenada inválida no posicionamento do navio.");
            }

            Set<Coord> ownCells = new HashSet<>();
            for (Coord cell : cells) {
                if (!ownCells.add(cell)) {
                    throw new FleetValidationException(
                            "Um navio não pode ocupar a mesma casa duas vezes (" + cell.format() + ").");
                }
            }

            validateStraightLine(cells, length);
            List<Coord> ordered = orderedAlongHull(cells);

            for (Coord cell : ordered) {
                if (!occupied.add(cell)) {
                    throw new FleetValidationException(
                            "Dois navios não podem ocupar a mesma casa (" + cell.format() + ").");
                }
            }

            int occurrence = seenByLength.merge(length, 1, Integer::sum) - 1;
            ships.add(new Ship(FleetSpec.nameFor(length, occurrence), ordered));
        }

        return List.copyOf(ships);
    }

    private static void validateStraightLine(List<Coord> cells, int length) {
        if (length == 1) {
            return;
        }
        boolean sameRow = cells.stream().allMatch(c -> c.row() == cells.get(0).row());
        boolean sameCol = cells.stream().allMatch(c -> c.col() == cells.get(0).col());
        if (!sameRow && !sameCol) {
            throw new FleetValidationException(
                    "O navio de comprimento " + length + " deve ficar na horizontal ou na vertical, sem diagonais.");
        }
        int minRow = cells.stream().mapToInt(Coord::row).min().orElseThrow();
        int maxRow = cells.stream().mapToInt(Coord::row).max().orElseThrow();
        int minCol = cells.stream().mapToInt(Coord::col).min().orElseThrow();
        int maxCol = cells.stream().mapToInt(Coord::col).max().orElseThrow();
        int span = sameRow ? (maxCol - minCol) : (maxRow - minRow);
        if (span != length - 1) {
            throw new FleetValidationException(
                    "O navio de comprimento " + length + " deve ser contínuo, sem espaços vazios.");
        }
    }

    private static List<Coord> orderedAlongHull(List<Coord> cells) {
        if (cells.size() <= 1) {
            return List.copyOf(cells);
        }
        boolean horizontal = cells.stream().allMatch(c -> c.row() == cells.get(0).row());
        List<Coord> ordered = new ArrayList<>(cells);
        if (horizontal) {
            ordered.sort((a, b) -> Integer.compare(a.col(), b.col()));
        } else {
            ordered.sort((a, b) -> Integer.compare(a.row(), b.row()));
        }
        return List.copyOf(ordered);
    }
}
