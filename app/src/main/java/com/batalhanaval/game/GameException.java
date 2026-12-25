package com.batalhanaval.game;

/**
 * Erro de protocolo/negócio que deve ser enviado ao cliente como mensagem "error".
 */
public class GameException extends RuntimeException {

    private final String code;

    public GameException(String code, String message) {
        super(message);
        this.code = code;
    }

    public String code() {
        return code;
    }
}
