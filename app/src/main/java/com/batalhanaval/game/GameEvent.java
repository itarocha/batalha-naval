package com.batalhanaval.game;

import java.util.Map;

/**
 * Evento de saída endereçado a uma sessão de jogador. O payload já inclui o campo "type".
 */
public record GameEvent(String recipientId, Map<String, Object> payload) {
}
