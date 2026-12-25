package com.batalhanaval.domain;

/**
 * Lançada quando um posicionamento de frota viola as regras do jogo.
 */
public class FleetValidationException extends RuntimeException {

    public FleetValidationException(String message) {
        super(message);
    }
}
