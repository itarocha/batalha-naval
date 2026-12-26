# Especificação e Plano de Execução — Batalha Naval em Rede Local

> Status: **implementado e validado** — a organização final do código é `app/` (Java 21 + Spring Boot) e `front/` (HTML/CSS/JS puro).
> Documentação de uso, regras, protocolo, testes e checklist manual: [`README.md`](README.md).
> Diretório do projeto: `/home/itamar/projetos_java/batalha_naval`.
> Este arquivo preserva a especificação e o plano de execução original; pequenos detalhes de implementação constam no README.

## 1. Objetivo

Construir o jogo clássico Batalha Naval para dois jogadores em rede local (LAN), com:

- servidor e regras em **Java 21**;
- comunicação em tempo real via **WebSocket**;
- interface no navegador em **HTML + CSS + JavaScript puro** (sem frameworks, sem CDNs, sem bibliotecas);
- dois tabuleiros 10×10 por jogador (ataque e própria frota);
- frota de 5 navios totalizando 17 casas;
- visual moderno neon/esfumaçado, responsivo e com animações de erro, acerto, afundamento e fim de jogo.

O host executa o servidor e cria uma sala; o adversário entra pelo navegador de outra máquina/depois da mesma rede usando o endereço IP do host e o código da sala. O host aguarda o adversário em tempo real.

---

## 2. Decisões de arquitetura e premissas

### 2.1 Spring Boot é viável?

**Sim — confirmado pelo usuário.** A combinação aprovada é:

- **Java 21** (LTS);
- **Spring Boot 4.2.1** (última estável no Maven Central; exige Java 17+ e suporta Java 21);
- `spring-boot-starter-web` (HTTP + recursos estáticos + Jackson para JSON);
- `spring-boot-starter-websocket` (WebSocket nativo, sem STOMP/SockJS);
- `spring-boot-starter-test` apenas para testes;
- **Maven** como build (com Maven Wrapper, se possível).

O front-end continua 100% puro: o Spring Boot só entrega arquivos estáticos e o endpoint WebSocket. Não há dependência de front-end, CDN ou fonte externa; depois de empacotado (`mvn package`), o jogo roda offline na LAN.

**Custo/observação:** Spring Boot não é "biblioteca zero" — o primeiro build baixa dependências do Maven Central. O usuário confirmou que o backend pode usar Spring Boot, mantendo o front-end 100% puro. A alternativa em Java puro sem dependências (API `com.sun.net.httpserver` + WebSocket RFC 6455 sobre sockets) fica apenas como registro, fora do escopo.

### 2.2 Ambiente atual verificado

- Diretório do projeto vazio.
- **JDK 21 disponível** em `/home/itamar/jdks/temurin-21.0.13` (Temurin 21.0.13.1+2 LTS, com `java` e `javac`). Ele não está no `PATH` padrão; usar `JAVA_HOME=/home/itamar/jdks/temurin-21.0.13` (e `PATH="$JAVA_HOME/bin:$PATH"`) nos comandos de build/execução.
- **Maven não está instalado** (há apenas `~/.m2/repository`). Na etapa 0, baixar Apache Maven 3.9.x (binário) para uma pasta de ferramentas do usuário (ex.: `/home/itamar/tools/`) ou bootstrap do Maven Wrapper, sempre com `JAVA_HOME` apontando para o Temurin 21. Também incluir o Maven Wrapper (`mvnw`/`.mvn/wrapper`) no projeto para builds reproduzíveis.
- Validar com `"$JAVA_HOME/bin/java" -version` e `mvn -version` antes de criar o código.

### 2.3 Premissas de jogo (confirmar antes de codificar)

| Tema | Premissa adotada |
|---|---|
| Orientação dos navios | Apenas horizontal ou vertical; navios não podem ser diagonais. |
| Contato entre navios | **Confirmado:** navios podem se tocar (inclusive na diagonal), mas não podem compartilhar casas nem se sobrepor. |
| Quem começa | **Confirmado:** o **host** dispara primeiro. |
| Alternância de turno | **Confirmado:** o turno troca **sempre** após um disparo válido (acerto, erro ou afundamento), salvo fim de jogo. |
| Nomes da frota | **Confirmado:** Porta-aviões (5), Encouraçado (4), Destroier (3), Submarino (3) e Barco de patrulha (2); a vitória ocorre ao afundar a frota inteira (5 navios / 17 casas). |
| Repetição de tiro | Proibida para o mesmo jogador na mesma casa; o servidor rejeita. |
| Revanche | **Confirmado:** após o fim, jogar de novo na mesma sala; ambos clicam em "Revanche", as frotas são limpas e voltam ao posicionamento. Sem revanche, basta criar uma nova sala. |
| Extras opcionais | **Confirmado:** som sintetizado (com botão de mudo) e posicionamento aleatório. O posicionamento aleatório é apenas um ponto de partida: o jogador pode mover, girar ou remover qualquer navio antes de confirmar a frota. |
| Reconexão | Fora do escopo: queda de conexão encerra a partida para o adversário. |

---

## 3. Escopo

### Dentro do escopo

- Servidor HTTP + WebSocket em Java 21/Spring Boot, com estado em memória e salas por código.
- Regras autoritativas no servidor: validação de frota, turnos, tiros, resultados, vitória.
- Lobby com criação/entrada em sala e compartilhamento de link LAN.
- Posicionamento visual dos navios (mouse e toque), com rotação.
- Partida em tempo real: grade de ataque e grade da própria frota com jogadas do adversário.
- Mensagens coloridas de erro/acerto/afundamento com comprimento do navio.
- Animações e identidade visual neon/esfumaçada.
- Testes unitários e teste de integração ponta a ponta em Java.
- README com instruções de execução e acesso pela LAN.

### Fora do escopo

- Contas, login, banco de dados, persistência entre reinícios.
- Jogo online pela internet, matchmaking, TLS/HTTPS.
- Bot/IA adversária, chat, espectadores.
- Aplicativo mobile nativo.
- Bibliotecas/frameworks no front-end, fontes externas, CDNs.
- Reconexão após queda, torneios, ranking.
- Som (pode ser adicionado como extra opcional com Web Audio API, com botão de mudo).

---

## 4. Regras do jogo (fonte da verdade: servidor)

### 4.1 Tabuleiro

- 10 colunas: **A a J** (índices 0–9).
- 10 linhas: **1 a 10** (índices 0–9).
- Coordenada canônica: letra maiúscula + linha, ex.: `C7`, `J10`.
- Entrada do usuário é normalizada para maiúsculas; formato válido: `^[A-J]([1-9]|10)$`.

### 4.2 Frota

| Navio | Comprimento | Quantidade | Casas |
|---|---:|---:|---:|
| Porta-aviões | 5 | 1 | 5 |
| Encouraçado | 4 | 1 | 4 |
| Destroier | 3 | 1 | 3 |
| Submarino | 3 | 1 | 3 |
| Barco de patrulha | 2 | 1 | 2 |
| **Total** | | **5** | **17** |

### 4.3 Posicionamento

O servidor valida (e o cliente replica para feedback imediato):

1. Exatamente 5 navios, com multiconjunto de comprimentos `{5, 4, 3, 3, 2}`.
2. Todas as casas dentro de A1–J10, sem duplicatas dentro do mesmo navio.
3. Cada navio é uma sequência contígua e reta: todas as casas na mesma linha (horizontal) ou na mesma coluna (vertical).
4. Nenhuma casa ocupada por mais de um navio.
5. Total de 17 casas ocupadas.
6. Navios não podem ser diagonais; encostar em outro navio é permitido.

A frota é enviada inteira de uma vez (`place_fleet`). Só é aceita uma vez por jogador e apenas na fase `PLACING`. A frota do oponente nunca é enviada antes do fim do jogo (exceto casas de navios já afundados, que já foram todas atingidas).

### 4.4 Fases da partida

```
WAITING ──(2º jogador entra)──► PLACING ──(ambos confirmam frota)──► PLAYING
                                                                         │
                                        ┌────────────────────────────────┘
                                        ▼ (todas as 17 casas atingidas)
                                    FINISHED ──(ambos pedem revanche)──► PLACING
```

- `WAITING`: host conectado, sala criada, aguardando adversário.
- `PLACING`: ambos conectados; cada um posiciona a frota de forma independente e simultânea.
- `PLAYING`: ambas as frotas aceitas; host inicia; turnos alternados.
- `FINISHED`: partida encerrada; frotas reveladas; estatísticas; opção de revanche.
- Em qualquer fase, desconexão de um jogador encerra a sala e notifica o outro.

**Revanche (esclarecimento):** é a opção de jogar outra partida na mesma sala, sem precisar criar novo código nem reenviar o convite. Na tela de fim de jogo, cada jogador vê o botão **Revanche**. Quando os dois clicam, os tabuleiros são zerados, ambos voltam ao posicionamento (podendo reposicionar os navios livremente) e o host começa a nova partida. Se apenas um clicar, o outro vê "Adversário quer revanche". Se preferirem não jogar de novo, basta sair e criar uma nova sala.

### 4.5 Disparo e resultados

Um disparo válido exige: fase `PLAYING`, jogador da vez, coordenada válida e ainda não disparada por ele.

| Situação | Resultado | Mensagem | Efeito visual |
|---|---|---|---|
| Nenhum navio na casa | `MISS` | "ÁGUA! Você errou." (marcação **branca**) | Onda/ripple branco, splash |
| Casa de navio ainda não afundado | `HIT` | "Você **acertou** um navio de comprimento **N**!" (marcação **vermelha**) | Explosão vermelha, shake |
| Última casa viva de um navio | `SUNK` | "Você **afundou** um navio de comprimento **N**!" | Casas acendem em sequência, explosão, banner |
| Todas as 17 casas atingidas | `SUNK` + `gameOver` | "Frota inimiga destruída! Você venceu!" | Overlay de vitória |

- Todo acerto (`HIT` ou `SUNK`) informa `shipLength`.
- `SUNK` também informa `sunkCells` (todas as casas do navio afundado).
- O jogador que sofre o disparo recebe o mesmo resultado na perspectiva dele (marca na sua grade e vê a mensagem com o comprimento do navio).
- Após tiro válido sem fim de jogo, o turno passa ao adversário.
- Tiros inválidos (fora do turno, repetido, coordenada inválida, fase errada) são rejeitados com `error` e não alteram o estado.

### 4.6 Vitória

- Vence quem atingir todas as 17 casas da frota adversária (todos os 5 navios afundados).
- Ao final, ambas as frotas são reveladas e cada jogador recebe estatísticas: tiros, acertos, precisão (`acertos / tiros`) e navios afundados.

---

## 5. Arquitetura

### 5.1 Visão geral

```
Navegador A (host)                         Navegador B (adversário)
┌──────────────────────┐                  ┌──────────────────────┐
│ HTML/CSS/JS puro     │                  │ HTML/CSS/JS puro     │
│ index.html + módulos │                  │ index.html + módulos │
└──────────┬───────────┘                  └───────────┬──────────┘
           │ WebSocket (JSON)                         │ WebSocket (JSON)
           └───────────────►  Spring Boot :8080  ◄────┘
                              ├─ /ws  → GameWebSocketHandler
                              ├─ /api/lan-info (REST)
                              ├─ /*   → static/ (HTML/CSS/JS)
                              ├─ GameRoom (regras/estado, lock por sala)
                              └─ RoomService (salas em memória)
```

- Estado 100% em memória (`ConcurrentHashMap<String, GameRoom>`), sem banco.
- Servidor escuta em `0.0.0.0:8080` (porta configurável via `server.port` / variável `PORT`).
- Front-end faz `new WebSocket((location.protocol === 'https:' ? 'wss' : 'ws') + '://' + location.host + '/ws')`.

### 5.2 Backend — pacotes e responsabilidades

```
src/main/java/com/batalhanaval/
├── BatalhaNavalApplication.java
├── domain/                    (Java puro, sem Spring, totalmente testável)
│   ├── Coord.java             (record col/row 0-9; parse/format)
│   ├── Orientation.java       (HORIZONTAL, VERTICAL)
│   ├── Ship.java              (nome, comprimento, casas, acertos, isSunk)
│   ├── FleetSpec.java         (frota padrão e validação de layout)
│   ├── Board.java             (navios, shipAt, aplicar acerto, frota afundada)
│   └── ShotResult.java        (MISS/HIT/SUNK + shipLength + sunkCells + gameOver)
├── game/                      (orquestração de partida, sem detalhes de WebSocket)
│   ├── GamePhase.java
│   ├── PlayerState.java       (id, board, frota pronta, tiros, acertos, revanche)
│   ├── GameRoom.java          (máquina de estados, turno, disparo, revanche)
│   ├── GameEvent.java         (evento de saída endereçado a um jogador)
│   └── RoomService.java       (criar/entrar/remover salas, TTL, sessão→jogador)
└── web/
    ├── WebSocketConfig.java   (registra handler em /ws)
    ├── GameWebSocketHandler.java (TextWebSocketHandler: JSON ↔ GameRoom)
    ├── LanInfoController.java (GET /api/lan-info)
    └── protocol/              (records/constantes do protocolo JSON)
```

Responsabilidades:

- **Domínio (`domain`)**: regras puras, sem dependência de Spring/WebSocket. Não conhece salas nem sessões.
- **GameRoom**: é a autoridade sobre a partida. Recebe comandos (`join`, `placeFleet`, `fire`, `rematch`, `disconnect`) e devolve eventos endereçados. Não faz I/O de rede dentro do lock.
- **RoomService**: gera códigos únicos (4 caracteres de alfabeto sem ambíguos, ex.: `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`), controla limite de 2 jogadores, mapeia `WebSocketSession.getId() → (roomCode, playerId)` e limpa salas.
- **GameWebSocketHandler**: converte texto JSON em comandos, chama RoomService/GameRoom, serializa e envia eventos; trata `error` e fechamento.
- **LanInfoController**: devolve IPv4 não-loopback da máquina para montar o link de convite.

### 5.3 Concorrência e integridade

- WebSocket é assíncrono; os comandos dos dois jogadores podem chegar ao mesmo tempo.
- Toda mutação de `GameRoom` ocorre sob um lock da sala. Os eventos são montados dentro do lock e **enviados fora dele**, evitando bloquear a sala por causa de uma sessão lenta.
- O servidor é a única fonte da verdade: ignora frotas/resultados calculados pelo cliente. Turno, repetição de tiro, validação de frota e vitória são sempre reconferidos no servidor.
- Cada evento é personalizado por perspectiva (`you` / `opponent`); nunca há broadcast de dados privados.
- Remoção de sala: ao desconectar; além disso, limpeza periódica de salas inativas (TTL de 60 min) para evitar vazamento de memória.
- Envio de mensagens usa sessão decorada/segura para concorrência ou envio sincronizado fora do lock; falha de envio dispara o fluxo de desconexão.

### 5.4 Estrutura de arquivos prevista

```
batalha_naval/
├── spec.md
├── README.md
├── pom.xml
├── mvnw / mvnw.cmd / .mvn/wrapper/...   (se viável incluir)
├── src/main/java/com/batalhanaval/...   (conforme 5.2)
├── src/main/resources/
│   ├── application.yml                  (server.port, compressão, etc.)
│   └── static/
│       ├── index.html
│       ├── css/style.css                (tema, layout, animações)
│       └── js/
│           ├── main.js                  (bootstrap e troca de telas)
│           ├── net.js                   (cliente WebSocket + protocolo)
│           ├── rules.js                 (coordenadas e validação local da frota)
│           ├── board.js                 (componente de grade 10×10)
│           ├── ship-art.js              (silhuetas SVG vista de cima por tipo de navio)
│           ├── placement.js             (frota, arrastar/soltar, rotacionar)
│           ├── game.js                  (estado da partida, log, estatísticas)
│           ├── animations.js            (partículas e efeitos via WAAPI/CSS)
│           └── lobby.js                 (criar/entrar sala, link LAN)
└── src/test/java/com/batalhanaval/...
```

Todos os módulos JS são ES Modules nativos (`<script type="module">`), sem bundler.

---

## 6. Protocolo WebSocket (JSON)

Endpoint: `ws://<host>:8080/ws`. Todas as mensagens são objetos JSON com campo `type`. Tamanho máximo de mensagem limitado (ex.: 16 KB). Mensagem inválida → `error` sem derrubar a conexão.

### 6.1 Cliente → Servidor

| `type` | Campos | Quando | Efeito |
|---|---|---|---|
| `create_room` | — | Lobby, sem sala | Cria sala, associa jogador como `HOST` |
| `join_room` | `roomCode` | Lobby, sem sala | Entra como `GUEST` se sala existir e estiver aberta |
| `place_fleet` | `ships: [{ length, cells: ["A1", ...] }]` | Fase `PLACING`, uma vez | Valida e fixa frota |
| `fire` | `cell: "C7"` | Fase `PLAYING`, jogador da vez | Resolve disparo |
| `rematch` | — | Fase `FINISHED` | Marca intenção de revanche |

### 6.2 Servidor → Cliente

| `type` | Campos principais | Destinatário |
|---|---|---|
| `room_created` | `roomCode`, `role: "HOST"` | Host |
| `room_joined` | `roomCode`, `role: "GUEST"` | Convidado |
| `opponent_joined` | `roomCode` | Host |
| `placement_started` | `fleetConfig` (comprimentos/quantidades) | Ambos |
| `fleet_accepted` | — | Quem enviou |
| `opponent_ready` | — | O outro jogador |
| `game_started` | `yourTurn: boolean` | Ambos |
| `shot_result` | `by: "you"\|"opponent"`, `cell`, `result`, `shipLength?`, `sunk`, `sunkCells[]`, `gameOver`, `yourTurn` | Ambos (personalizado) |
| `game_over` | `winner: "you"\|"opponent"`, `yourFleet`, `opponentFleet`, `stats` | Ambos (personalizado) |
| `rematch_pending` | `youRequested`, `opponentRequested` | Ambos |
| `rematch_started` | `fleetConfig` (mesmo formato de `placement_started`) | Ambos |
| `opponent_left` | `message` | Jogador restante |
| `error` | `code`, `message` | Remetente |

`fleetConfig`: `[{ "name": "Porta-aviões", "length": 5, "quantity": 1 }, ...]`.
`stats`: `{ "yourShots", "yourHits", "yourAccuracy", "opponentShots", "opponentHits", "opponentAccuracy", "shipsSunk" }`.
`yourAccuracy`/`opponentAccuracy`: número entre 0 e 1 (exibido como porcentagem no cliente).

### 6.3 Exemplos

```json
// C → S
{ "type": "join_room", "roomCode": "K7QM" }

// C → S
{ "type": "fire", "cell": "C7" }

// S → C (para quem atirou) — acerto que afunda navio de 4 casas
{
  "type": "shot_result", "by": "you", "cell": "C7",
  "result": "SUNK", "shipLength": 4, "sunk": true,
  "sunkCells": ["C7", "C8", "C9", "C10"],
  "gameOver": false, "yourTurn": false
}

// S → C (para quem recebeu o tiro) — mesma jogada, outra perspectiva
{
  "type": "shot_result", "by": "opponent", "cell": "C7",
  "result": "SUNK", "shipLength": 4, "sunk": true,
  "sunkCells": ["C7", "C8", "C9", "C10"],
  "gameOver": false, "yourTurn": true
}

// S → C — erro (não altera estado)
{ "type": "error", "code": "NOT_YOUR_TURN", "message": "Aguarde a sua vez." }
```

Ordem no fim de jogo: o servidor envia `shot_result` (com `gameOver: true`) e em seguida `game_over`. O cliente anima o último tiro e só então exibe o overlay de vitória/derrota (respeitando `prefers-reduced-motion`).

### 6.4 Códigos de erro

`ROOM_NOT_FOUND`, `ROOM_FULL`, `ALREADY_IN_ROOM`, `INVALID_PHASE`, `INVALID_FLEET`, `INVALID_COORDINATE`, `NOT_YOUR_TURN`, `ALREADY_SHOT`, `REMATCH_NOT_ALLOWED`, `BAD_MESSAGE`.

Mensagens em português, claras para o jogador, ex.: "Essa casa já foi atingida. Escolha outra coordenada." ou "Aguarde a sua vez."

### 6.5 REST auxiliar

`GET /api/lan-info` → `{ "port": 8080, "addresses": ["192.168.0.10"] }` (IPv4 não-loopback). Usado no lobby para montar `http://<ip>:8080/?sala=CODIGO`. Se o parâmetro `sala` existir na URL, o campo de código é preenchido automaticamente.

---

## 7. Interface e experiência do usuário

Idioma: **pt-BR**. Quatro estados de tela, todos numa única página:

### 7.1 Lobby

- Título "BATALHA NAVAL" em estilo HUD naval neon e subtítulo.
- Botão **Criar sala** (host).
- Campo de código (4 caracteres, maiúsculo automático) + botão **Entrar em sala**.
- Ao criar: painel com código em destaque, link de convite LAN (copiar), indicador animado "Aguardando adversário..." e botão para cancelar.
- Erros de sala inexistente/cheia exibidos inline.

### 7.2 Posicionamento

- Grade 10×10 (a mesma que será a sua grade no jogo) com cabeçalhos A–J e 1–10.
- "Doca" lateral/inferior com os 5 navios, seus nomes e comprimentos, indicando quais já foram posicionados.
- Interação:
  - arrastar e soltar navio da doca na grade (Pointer Events: mouse e toque);
  - tecla `R`, botão **Girar** ou botão direito alternam horizontal/vertical;
  - pré-visualização durante o posicionamento: ciano/verde = válido, vermelho = inválido;
  - clicar em navio já posicionado permite recolocá-lo ou removê-lo da doca; botão **Limpar**.
- Botão **Confirmar frota** habilita apenas com os 5 navios posicionados e válidos.
- Botão **Posicionar aleatoriamente** (extra aprovado): distribui os 5 navios em um layout válido apenas como sugestão; depois disso o jogador pode mover, girar, remover ou limpar navios livremente antes de confirmar.
- Após confirmação: grade bloqueada, mensagem "Frota confirmada. Aguardando adversário..." e, quando o outro confirmar, ambos entram em `game_started`.
- Erro de validação do servidor é exibido como toast e permite corrigir (embora o cliente já valide antes).

### 7.3 Partida

Layout principal (desktop, largura a partir de 1024 px, incluindo 1280×720, 1366×768, 1536×864 e 1920×1080): duas grades lado a lado (ataque à esquerda e própria frota à direita) + HUD em faixa inferior estilo console naval (status, estatísticas HUD, radar decorativo e log), com dimensões adaptadas à altura da janela (`100dvh`) e sem rolagem vertical. Em alturas menores o HUD é compactado e o radar decorativo é ocultado. Em larguras menores que 1024 px, as grades voltam a ficar empilhadas com o painel lateral; mobile: tudo em coluna única com rolagem vertical suave. A tela de posicionamento também é compactada no desktop para caber em uma única tela.

- **Cabeçalho**: logo/nome, código da sala, indicador de turno ("Sua vez" / "Vez do adversário") com cor e pulso, e cartões HUD de estatísticas (ex.: "Precisão", "Navios inimigos restantes X/5", "Tiros") com dados reais da partida — nunca valores fictícios como um "win rate" fixo.
- **Grade de ataque — Frota inimiga**:
  - mostra apenas os disparos do próprio jogador;
  - célula intocada: azul-petróleo escuro com linhas de grade ciano; erro: marca branco-gelo; acerto: marca vermelha/laranja incandescente; navio afundado: casas com moldura laranja e chamas estilizadas;
  - interativa somente quando é a vez do jogador; cursor de mira e glow ciano no hover; clicar envia `fire`;
  - durante a animação de resposta, bloqueia cliques (evita disparos duplos; servidor também valida);
  - nunca mostra navios não atingidos (até o fim de jogo, quando as frotas são reveladas).
- **Sua frota — Minha frota / Jogadas do adversário**:
  - navios do jogador desenhados como silhuetas vetoriais vistas de cima em SVG inline, com formato próprio por tipo (porta-aviões, encouraçado, destroier, submarino e barco de patrulha), em ciano luminoso, ocupando as casas corretas na horizontal/vertical;
  - marcações dos tiros recebidos: erro do adversário em branco-gelo, acerto em vermelho/laranja, casas de navio afundado em laranja âmbar com chamas;
  - não interativa durante a partida.
- **Painel HUD**: radar/sonar decorativo com varredura (sem função de jogo), cartões de estatísticas, indicador de turno e log terminal; fica em faixa inferior no desktop amplo e em painel lateral nas larguras intermediárias.
- **Painel de mensagens**: último evento em destaque (toast/banner) + histórico curto com rolagem (ex.: "Você atingiu um navio de comprimento 4 em C7.", "Adversário acertou um navio de comprimento 3.", "Você afundou o porta-aviões (5)."). Região `aria-live="polite"`.
- **Fim de jogo**: overlay em tela cheia com vitória/derrota, animação, estatísticas, frotas reveladas (inclusive na grade de ataque) e botões **Revanche** / **Sair**. Se um pediu revanche, o outro vê "Adversário quer revanche" e o botão muda para "Aguardando..."; ambos → nova fase de posicionamento.
- **Desconexão**: overlay "O adversário saiu da partida" com botão para voltar ao lobby. Se a própria conexão cair, overlay "Conexão perdida" com opção de recarregar.

### 7.4 Responsividade e acessibilidade

- Grades dimensionadas com CSS (`clamp`, `aspect-ratio`, grid), sem overflow horizontal; alvos de toque confortáveis.
- Em desktops (largura a partir de 1024 px, do 1280×720 ao 1920×1080, inclusive com zoom/escala), partida e posicionamento cabem em uma única tela sem rolagem vertical; abaixo disso, o layout anterior com rolagem é preservado.
- Estados diferenciados por **cor + símbolo + texto** (não depender só de cor): ex. `·` intocado, `✕` erro, `✸` acerto, `☠`/`✹` afundado.
- Células da grade de ataque acessíveis por teclado (botões/grade com foco visível) quando interativas.
- `aria-live` para mensagens; foco gerenciado nos overlays.
- `prefers-reduced-motion`: desativa partículas, shake e transições longas, mantendo feedback de cor e mensagem.

---

## 8. Direção visual e animações

### 8.1 Identidade visual: console naval tático com neon e névoa

**Referência de inspiração fornecida pelo usuário:** `https://www.brasil247.com/tendencias/wp-content/uploads/2026/06/tabuleiro-digital-batalha-naval.jpeg` (imagem analisada em 25/12/2026). Elementos aproveitados:

- atmosfera de **centro de comando naval**: azul-marinho profundo, iluminação fria, painéis técnicos e sensação de sala de operações;
- **grade luminosa ciano** sobre fundo azul-escuro, com coordenadas A–J e 1–10 nas bordas;
- **navios vistos de cima** (casco com proa e silhuetas distintas por tipo) em vez de simples blocos;
- acertos/afundamentos em **laranja e vermelho incandescentes**, com explosão/chamas estilizadas; erros em **branco-gelo**;
- **HUD** com molduras de canto, tipografia condensada em maiúsculas, radar/sonar e cartões de estatísticas.

A referência serve só de direção estética: nenhum arquivo, logo ou imagem dela será usado no jogo. O layout terá as duas grades exigidas (ataque e frota/jogadas do adversário; lado a lado no desktop e empilhadas em telas menores), e não a grade única da imagem.

- **Fundo:** azul-marinho `#04111f` → `#071d2e`, com névoa azul-petróleo animada por camadas desfocadas (CSS puro), vinheta escura, brilho de consoles ao fundo e linhas de varredura sutis.
- **Paleta (variáveis CSS):**
  - ciano luminoso `#35e6ff` (grade, foco, ações, frota própria, títulos);
  - azul aço `#4aa8d8` e azul-painel `#0a263c` (bordas, painéis, células);
  - laranja fogo `#ff8a1f` e vermelho `#ff3b4e` (acerto, afundamento, perigo);
  - âmbar `#ffb020` (avisos, células de navio afundado);
  - branco-gelo `#eaf6ff` (erro/água, texto principal);
  - magenta `#ff2bd6` / violeta `#8a5cff` apenas como acento pontual (título, vitória), preservando o toque neon.
- **Painéis:** vidro azul-escuro translúcido, borda fina ciano/aço, molduras de canto estilo HUD, brilho suave; tipografia `system-ui`/`ui-monospace` em maiúsculas com `letter-spacing` para rótulos (sem fontes externas).
- **Células:** azul-petróleo escuro, linhas de grade ciano com glow discreto, realce interno; rótulos/ícones compactos (`MISS`, `HIT`, `AFUNDADO` + símbolo) para reforçar leitura sem depender só da cor.
- **Navios:** silhuetas vetoriais vistas de cima (SVG inline) ocupando as casas do navio, com desenho específico por tipo: porta-aviões (convés de voo, pista angulada e ilha), encouraçado (torres e canhões principais), destroier (canhão de proa, lançadores e heliponto), submarino (casco arredondado, vela e aletas) e barco de patrulha (cabine, antena e canhão), com brilho ciano; no ataque, somente casas atingidas/afundadas são reveladas. As mesmas silhuetas aparecem na doca e na prévia de posicionamento.
- **Radar/sonar:** elemento decorativo no painel lateral, com varredura ciano animada; não interfere nas regras.

### 8.2 Animações

| Evento | Animação |
|---|---|
| Hover na grade de ataque | Célula acende em ciano, leve escala, cursor de mira |
| Erro (`MISS`) | Flash branco-gelo, anel de ondulação expandindo, "respingo" branco, mensagem branca; sem shake forte |
| Acerto (`HIT`) | Flash vermelho com halo laranja, explosão radial, partículas de brasa (DOM), shake curto da grade, célula passa a pulsar |
| Navio afundado (`SUNK`) | Todas as casas do navio acendem em sequência (stagger ~80 ms), chamas/explosão laranja maiores, shake, banner "NAVIO AFUNDADO — comprimento N" |
| Troca de turno | Banner/indicador desliza e pulsa na cor do jogador da vez |
| Vitória/Derrota | Overlay com entrada animada, brilho/raios, contagem de estatísticas; partículas de comemoração (vitória) ou tom avermelhado (derrota) |
| Posicionamento | Prévia do navio segue o ponteiro; encaixe com "snap" e pulso ao posicionar |

Implementação: classes CSS + Keyframes + Web Animations API; partículas criadas como elementos DOM temporários e removidas ao final (sem canvas obrigatório, sem libs). Animações não podem atrasar a lógica: o estado é aplicado imediatamente e as animações são puramente visuais.

---

## 9. Tratamento de erros e casos de borda

- JSON malformado, `type` desconhecido, campos ausentes/tipos errados → `error` (BAD_MESSAGE), conexão permanece.
- `fire` fora do turno ou durante animação (duplicado por duplo clique): primeiro é processado; o segundo recebe `ALREADY_SHOT` ou `NOT_YOUR_TURN` e é ignorado.
- `place_fleet` duplicado ou fora de `PLACING` → `INVALID_PHASE`.
- Entrar em sala inexistente/lotada/encerrada → `error` com mensagem clara; usuário pode tentar outro código.
- Terceiro jogador → `ROOM_FULL`.
- Host sai antes do convidado entrar → sala removida.
- Qualquer jogador desconecta durante `PLACING`, `PLAYING` ou `FINISHED` → adversário recebe `opponent_left`; sala removida; cliente mostra overlay.
- Cliente fecha a aba durante envio do servidor → exceção capturada no handler, desconexão tratada.
- Sala abandonada (host conectado que nunca recebe convidado) → TTL de 60 min.
- Partida com muitos tiros: conjuntos/bitsets de casas disparam; operações O(1)/O(17), sem impacto.
- Servidor reiniciado: todas as salas são perdidas (esperado); clientes recebem desconexão e mostram overlay.

---

## 10. Testes e aceitação

### 10.1 Automatizados (JUnit 5 via `spring-boot-starter-test`)

- **Domínio**:
  - parse/format de todas as coordenadas e rejeição de inválidas (`K1`, `A0`, `A11`, `C07`, vazio, minúsculas normalizadas);
  - frota válida nas duas orientações;
  - rejeições: quantidade errada, comprimentos errados, diagonal, descontínuo, fora do tabuleiro, sobreposição, casa duplicada, célula inválida;
  - `MISS`/`HIT`/`SUNK`, comprimento nos acertos, `sunkCells`, contagem de 17 casas, vitória ao afundar toda a frota;
  - navios encostados são aceitos.
- **GameRoom / RoomService**:
  - fluxo completo `WAITING → PLACING → PLAYING → FINISHED`;
  - host começa; alternância após erro/acerto/afundamento; não alterna após tiro inválido;
  - tiro fora do turno, repetido, fora do tabuleiro e na fase errada;
  - frota não pode ser alterada após confirmação;
  - revanche: um pedido não reinicia; dois pedidos reiniciam com tabuleiros limpos e host começando;
  - desconexão notifica adversário e remove a sala.
- **Integração WebSocket** (`@SpringBootTest(webEnvironment = RANDOM_PORT)` + `java.net.http.WebSocket` do JDK, sem libs extras):
  - dois clientes criam/entram, posicionam e jogam uma partida até o fim;
  - verificar mensagens recebidas e ausência de vazamento da frota adversária antes do fim;
  - validar erros para sala inexistente, terceiro jogador e tiro fora do turno.

### 10.2 Manual (navegador, duas abas e duas máquinas na LAN)

Checklist em `README.md`: criar/entrar sala, posicionar com mouse e toque, girar, tentar frota inválida, tiro fora do turno (clique duplo), erro/acerto/afundamento, animações, vitória/derrota, revanche, desconexão, acesso via `http://IP:8080` em outro dispositivo, ausência de requisições externas (aba Network).

### 10.3 Critérios de aceite

1. `mvn test` verde e `mvn package` gera JAR executável que sobe em `:8080`.
2. Host cria sala, vê código e aguarda; segundo jogador entra pelo código e ambos vão para posicionamento em tempo real.
3. Posicionamento obedece todas as regras; o servidor rejeita frotas inválidas mesmo que o cliente seja burlado.
4. Partida alterna turnos, proíbe repetição e tiros fora do turno; host começa.
5. Resultados aparecem nas duas telas em tempo real, com marcação branca (erro) ou vermelha (acerto), comprimento do navio e aviso de afundamento.
6. Vitória ocorre ao atingir as 17 casas / afundar os 5 navios; overlay e revelação das frotas funcionam; revanche funciona.
7. Visual neon/esfumaçado com animações de erro, acerto, afundamento e fim de jogo; layout responsivo; sem recursos externos.
8. Funciona entre duas máquinas na mesma LAN após o host iniciar o JAR, sem internet no cliente e sem instalar nada no adversário além do navegador.

---

## 11. Plano de execução por etapas

| Etapa | Entregáveis | Verificação |
|---|---|---|
| **0. Ambiente e esqueleto** | Usar JDK 21 em `/home/itamar/jdks/temurin-21.0.13` (`JAVA_HOME` + `PATH`, sem alterar o PATH global); baixar/configurar Maven 3.9.x (ou bootstrap via wrapper) e commitar `mvnw`; copiar `spec.md` para a raiz; criar `pom.xml` (Spring Boot 4.2.1, Java 21, starters web/websocket/test); criar `application.yml` e `index.html` provisório; README inicial | `"$JAVA_HOME/bin/java" -version` mostra 21; `mvn test` executa; aplicação sobe e serve a página em `:8080` |
| **1. Domínio** | `Coord`, `Orientation`, `Ship`, `FleetSpec`, `Board`, `ShotResult`; testes unitários completos | Testes de regras 100% verdes |
| **2. Salas e máquina de estados** | `GamePhase`, `PlayerState`, `GameRoom`, `GameEvent`, `RoomService`; testes de fluxo, turnos, erros, revanche e desconexão | Testes de `GameRoom`/`RoomService` verdes |
| **3. Transporte WebSocket** | `WebSocketConfig`, `GameWebSocketHandler`, protocolo JSON (`protocol/`), `LanInfoController`, tratamento de erros/desconexão; teste de integração com dois clientes | Teste E2E Java completo verde |
| **4. Front-end: lobby e posicionamento** | `index.html`, tema base, `net.js`, `lobby.js`, `rules.js`, `board.js`, `placement.js`; convite LAN e `?sala=` | Manual: criar/entrar sala, link LAN, posicionar com mouse/toque, girar, validar, confirmar |
| **5. Front-end: partida** | `game.js`, `animations.js`, grades de ataque e frota, status/turno, log, overlay de fim, revanche, desconexão | Manual: partida completa entre duas abas; mensagens e estados corretos |
| **6. Polimento visual e animações** | Refino do tema console naval tático + neon/névoa da referência (paleta azul-marinho/ciano/laranja, HUD, radar, silhuetas de navios), animações de erro/acerto/afundamento/vitória, responsividade, acessibilidade e `prefers-reduced-motion` | Inspeção visual nas larguras desktop/mobile; checklist de animações |
| **7. Endurecimento, testes finais e documentação** | Revisão de concorrência e vazamentos, TTL de salas, mensagens de erro, README com execução/LAN/firewall/checklist manual, build final | `mvn test`, `mvn package`, teste manual em duas máquinas na LAN |
| **8. Extras (aprovados)** | Efeitos sonoros sintetizados via Web Audio API com botão de mudo; botão de posicionamento aleatório da frota, sempre editável pelo jogador antes de confirmar | Sem impacto nas regras; testes continuam verdes; aleatoriedade gera sempre layout válido e pode ser reposicionada |

---

## 12. Riscos e mitigações

| Risco | Mitigação |
|---|---|
| JDK 21 fora do PATH padrão | Sempre exportar `JAVA_HOME=/home/itamar/jdks/temurin-21.0.13` e prefixar `PATH="$JAVA_HOME/bin:$PATH"` nos comandos; documentar no README |
| Diferenças de API do Spring Boot 4 (ex.: starters/Jackson) | Confirmar artefatos e imports no início da etapa 0 com um teste mínimo de contexto |
| Condições de corrida entre dois WebSockets | Lock por sala; envio fora do lock; testes com tiros concorrentes/duplicados |
| Vazamento de frota para o adversário | Payloads personalizados por jogador; teste de integração verificando ausência de dados privados |
| Duplo clique/toque gerando dois tiros | Bloqueio visual durante animação + validação de turno/repetição no servidor |
| Regras divergentes entre cliente e servidor | Servidor é autoritativo; cliente replica apenas para UX; testes cobrem ambos os caminhos |
| Visual bonito atrapalhar legibilidade/desempenho | Animações curtas em CSS/WAAPI, partículas limitadas, `prefers-reduced-motion`, contraste alto |
| Acesso pela LAN bloqueado por firewall | README orienta liberar a porta 8080 no firewall do host |
| Escopo crescer (chat, reconexão etc.) | Lista explícita de fora de escopo na seção 3 |

---

## 13. Pontos para confirmação do usuário

1. **Confirmado:** o backend usará Spring Boot 4.2.1 com Java 21; o front-end permanece HTML/CSS/JS puro.
2. **Confirmado:** navios podem encostar uns nos outros (inclusive na diagonal), desde que não se sobreponham nem compartilhem casas e cada navio seja horizontal ou vertical.
3. **Confirmado:** o host começa e o turno alterna sempre após um tiro válido, mesmo em acerto/afundamento.
4. **Confirmado:** nomes dos navios aprovados; extras aprovados (som com mudo e posicionamento aleatório editável antes de confirmar).
5. **Confirmado:** manter a **revanche** (jogar de novo na mesma sala quando ambos clicam em "Revanche").

**Todos os pontos do plano estão confirmados.** Plano pronto para implementação.
