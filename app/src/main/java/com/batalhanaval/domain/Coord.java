package com.batalhanaval.domain;

import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Coordenada do tabuleiro 10x10. Colunas A-J (0-9) e linhas 1-10 (0-9).
 */
public record Coord(int col, int row) implements Comparable<Coord> {

    public static final int SIZE = 10;
    private static final Pattern PATTERN = Pattern.compile("^([A-J])(10|[1-9])$");

    public Coord {
        if (col < 0 || col >= SIZE || row < 0 || row >= SIZE) {
            throw new IllegalArgumentException("Coordenada fora do tabuleiro.");
        }
    }

    /**
     * Converte texto como "C7" ou "j10" em coordenada. Aceita maiúsculas/minúsculas e espaços nas bordas.
     */
    public static Coord parse(String text) {
        if (text == null) {
            throw new IllegalArgumentException("Coordenada inválida. Use coluna A-J e linha 1-10 (ex.: C7).");
        }
        Matcher matcher = PATTERN.matcher(text.trim().toUpperCase(Locale.ROOT));
        if (!matcher.matches()) {
            throw new IllegalArgumentException("Coordenada inválida. Use coluna A-J e linha 1-10 (ex.: C7).");
        }
        int col = matcher.group(1).charAt(0) - 'A';
        int row = Integer.parseInt(matcher.group(2)) - 1;
        return new Coord(col, row);
    }

    public static Coord of(int col, int row) {
        return new Coord(col, row);
    }

    public String format() {
        return ((char) ('A' + col)) + Integer.toString(row + 1);
    }

    @Override
    public int compareTo(Coord other) {
        int byRow = Integer.compare(this.row, other.row);
        return byRow != 0 ? byRow : Integer.compare(this.col, other.col);
    }

    @Override
    public String toString() {
        return format();
    }
}
