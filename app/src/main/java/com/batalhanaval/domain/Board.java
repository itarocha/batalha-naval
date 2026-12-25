package com.batalhanaval.domain;

import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Tabuleiro de um jogador: seus navios e os disparos recebidos.
 */
public final class Board {

    private final List<Ship> ships;
    private final Set<Coord> shotCells = new HashSet<>();

    public Board(List<Ship> ships) {
        if (ships == null || ships.isEmpty()) {
            throw new IllegalArgumentException("O tabuleiro precisa de navios.");
        }
        this.ships = List.copyOf(ships);
    }

    public List<Ship> ships() {
        return ships;
    }

    public boolean hasBeenShot(Coord coord) {
        return shotCells.contains(coord);
    }

    /**
     * Aplica um disparo em uma casa ainda não atingida deste tabuleiro.
     */
    public ShotResult fireAt(Coord coord) {
        if (!shotCells.add(coord)) {
            throw new IllegalStateException("A casa " + coord.format() + " já foi atingida.");
        }
        for (Ship ship : ships) {
            if (ship.contains(coord)) {
                ship.registerHit();
                if (ship.isSunk()) {
                    return new ShotResult(ShotOutcome.SUNK, ship.length(), ship.cells(), allSunk());
                }
                return new ShotResult(ShotOutcome.HIT, ship.length(), List.of(), false);
            }
        }
        return new ShotResult(ShotOutcome.MISS, null, List.of(), false);
    }

    public boolean allSunk() {
        return ships.stream().allMatch(Ship::isSunk);
    }

    public int sunkCount() {
        return (int) ships.stream().filter(Ship::isSunk).count();
    }
}
