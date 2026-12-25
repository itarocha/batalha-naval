package com.batalhanaval.domain;

import java.util.List;

/**
 * Resultado de um disparo. {@code shipLength} é nulo apenas em MISS.
 * {@code sunkCells} contém todas as casas do navio quando o resultado é SUNK.
 */
public record ShotResult(ShotOutcome outcome, Integer shipLength, List<Coord> sunkCells, boolean gameOver) {

    public ShotResult {
        sunkCells = sunkCells == null ? List.of() : List.copyOf(sunkCells);
    }

    public boolean sunk() {
        return outcome == ShotOutcome.SUNK;
    }
}
