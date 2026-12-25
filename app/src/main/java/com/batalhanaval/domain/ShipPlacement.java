package com.batalhanaval.domain;

import java.util.List;

/**
 * Entrada bruta de posicionamento de um navio, como recebida do cliente.
 */
public record ShipPlacement(int length, List<Coord> cells) {
}
