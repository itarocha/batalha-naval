package com.batalhanaval.domain;

import java.util.List;

/**
 * Navio já validado e posicionado. As casas ficam em ordem ao longo do casco.
 */
public final class Ship {

    private final String name;
    private final int length;
    private final List<Coord> cells;
    private int hits;

    Ship(String name, List<Coord> cells) {
        this.name = name;
        this.cells = List.copyOf(cells);
        this.length = this.cells.size();
    }

    public String name() {
        return name;
    }

    public int length() {
        return length;
    }

    public List<Coord> cells() {
        return cells;
    }

    public int hits() {
        return hits;
    }

    public boolean isSunk() {
        return hits >= cells.size();
    }

    public boolean contains(Coord coord) {
        return cells.contains(coord);
    }

    void registerHit() {
        if (hits < cells.size()) {
            hits++;
        }
    }
}
