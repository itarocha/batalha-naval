package com.batalhanaval.domain;

import java.util.List;
import java.util.Map;

/**
 * Definição oficial da frota de cada jogador.
 */
public final class FleetSpec {

    public record ShipSpec(String name, int length, int quantity) {
    }

    public static final int TOTAL_SHIPS = 5;
    public static final int TOTAL_CELLS = 16;

    public static final List<ShipSpec> STANDARD = List.of(
            new ShipSpec("Porta-aviões", 5, 1),
            new ShipSpec("Encouraçado", 4, 1),
            new ShipSpec("Cruzador", 3, 1),
            new ShipSpec("Fragata", 3, 1),
            new ShipSpec("Submarino", 1, 1)
    );

    /** Comprimentos esperados, em ordem crescente (usado para validar o multiconjunto). */
    public static final List<Integer> REQUIRED_LENGTHS = List.of(1, 3, 3, 4, 5);

    private static final Map<Integer, String> SINGLE_NAMES = Map.of(
            5, "Porta-aviões",
            4, "Encouraçado",
            1, "Submarino"
    );

    private FleetSpec() {
    }

    /**
     * Nome do navio conforme comprimento e ordem de ocorrência entre navios de mesmo tamanho.
     */
    static String nameFor(int length, int occurrence) {
        String single = SINGLE_NAMES.get(length);
        if (single != null) {
            return single;
        }
        if (length == 3) {
            return occurrence == 0 ? "Cruzador" : "Fragata";
        }
        throw new IllegalArgumentException("Comprimento de navio não previsto: " + length);
    }
}
