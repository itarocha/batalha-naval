# Batalha Naval — Console Tático em Rede Local

Jogo clássico de **Batalha Naval para 2 jogadores** em rede local (LAN), com partidas em tempo real via **WebSocket**, backend em **Java 21 + Spring Boot 4.2.1** e front-end em **HTML + CSS + JavaScript puro** (ES Modules nativos, sem frameworks, sem bibliotecas, sem CDN e sem fontes externas).

O host executa o servidor, cria uma sala e compartilha o código ou o link de convite; o adversário entra pelo navegador na mesma rede. Cada jogador posiciona sua frota de 5 navios (17 casas) em um tabuleiro 10×10 e, na partida, alterna tiros com o adversário até afundar toda a frota inimiga. A interface tem visual de console naval tático com neon e névoa, animações para erro/acerto/afundamento, som sintetizado e layout responsivo.

---

## Sumário

- [Estrutura do projeto](#estrutura-do-projeto)
- [Requisitos](#requisitos)
- [Como compilar e executar](#como-compilar-e-executar)
- [Como jogar](#como-jogar)
- [Acesso pela rede local (LAN) e firewall](#acesso-pela-rede-local-lan-e-firewall)
- [Testes automatizados](#testes-automatizados)
- [Protocolo WebSocket e API REST](#protocolo-websocket-e-api-rest)
- [Arquitetura e decisões](#arquitetura-e-decisões)
- [Acessibilidade e responsividade](#acessibilidade-e-responsividade)
- [Extras implementados](#extras-implementados)
- [Validação já realizada](#validação-já-realizada)
- [Checklist manual de aceite](#checklist-manual-de-aceite)
- [Solução de problemas](#solução-de-problemas)
- [Limitações e escopo](#limitações-e-escopo)

---

## Estrutura do projeto

```
batalha_naval/
├── README.md                  # este arquivo
├── spec.md                    # especificação e plano de execução original
├── .gitignore
├── app/                       # backend Java 21 + Spring Boot (Maven)
│   ├── pom.xml                # build; copia ../front para dentro do JAR
│   ├── mvnw / mvnw.cmd        # Maven Wrapper (Maven 3.9.16)
│   ├── .mvn/wrapper/
│   └── src/
│       ├── main/java/com/batalhanaval/
│       │   ├── BatalhaNavalApplication.java
│       │   ├── domain/        # regras puras: Coord, Ship, FleetValidator, Board, ShotResult...
│       │   ├── game/          # GameRoom, RoomService, PlayerState, GamePhase, GameEvent...
│       │   └── web/           # GameWebSocketHandler, WebSocketConfig, LanInfoController
│       ├── main/resources/
│       │   └── application.yml
│       └── test/java/com/batalhanaval/
│           ├── domain/        # CoordTest, FleetValidatorTest, BoardTest
│           ├── game/          # GameRoomTest, RoomServiceTest
│           └── web/           # GameWebSocketIntegrationTest (2 clientes WebSocket reais)
└── front/                     # front-end puro (servido pelo Spring Boot)
    ├── index.html             # lobby, posicionamento, partida, overlays e HUD
    ├── css/style.css          # tema neon/névoa, animações, responsivo, reduced-motion
    └── js/
        ├── main.js            # bootstrap, roteamento de mensagens, troca de telas
        ├── net.js             # cliente WebSocket com reconexão de transporte
        ├── rules.js           # coordenadas, frota, validação local, posicionamento aleatório
        ├── board.js           # componente de grade 10×10, células acessíveis, silhuetas
        ├── ship-art.js        # desenhos SVG vista de cima por tipo de navio
        ├── placement.js       # doca, arrastar/soltar, girar, prévia, aleatório, limpar, confirmar
        ├── game.js            # partida, turnos, HUD, log, animações, fim de jogo, revanche
        ├── animations.js      # partículas e efeitos (WAAPI/CSS)
        ├── audio.js           # efeitos sintetizados via Web Audio API
        └── lobby.js           # criar/entrar sala, código, link LAN, copiar
```

- **`app/`** contém todo o projeto Java/Maven.
- **`front/`** contém todo o front-end, sem dependências externas. Em desenvolvimento (`./mvnw spring-boot:run` dentro de `app/`, ou executando a classe `BatalhaNavalApplication` pela IDE com diretório de trabalho na raiz ou em `app/`), ele é servido ao vivo de `front/`; no build (`./mvnw package`), o Maven copia `front/` para dentro do JAR (`BOOT-INF/classes/static/`), de modo que o JAR é autossuficiente.

---

## Requisitos

- **JDK 21** (testado com Eclipse Temurin 21.0.13.1).
- **Maven 3.9+** — ou use o Maven Wrapper incluído (`./mvnw`), que baixa o Maven 3.9.16 na primeira execução.
- **Navegador moderno** com JavaScript (ES Modules), WebSocket e Web Audio API (Firefox, Chrome, Edge, Safari atuais), em desktop ou celular.
- **Acesso à internet apenas no primeiro build** para o Maven baixar dependências/plugins. Em tempo de execução o jogo é 100% offline na LAN.
- Para jogar entre duas máquinas: ambas na mesma rede local (Wi-Fi/Ethernet), sem isolamento de clientes (AP isolation), e a porta do servidor liberada no firewall do host.

> **Neste ambiente**, o JDK fica fora do `PATH` padrão. Antes dos comandos Maven/Java:
>
> ```bash
> export JAVA_HOME=/home/itamar/jdks/temurin-21.0.13
> export PATH="$JAVA_HOME/bin:/home/itamar/tools/apache-maven-3.9.16/bin:$PATH"
> ```
>
> O `./mvnw` usa o `JAVA_HOME` (ou o `java` do `PATH`), então basta exportar `JAVA_HOME` para usar o wrapper.

---

## Como compilar e executar

Todos os comandos Maven são executados **dentro de `app/`**.

### 1. Rodar os testes

```bash
cd app
export JAVA_HOME=/home/itamar/jdks/temurin-21.0.13
export PATH="$JAVA_HOME/bin:/home/itamar/tools/apache-maven-3.9.16/bin:$PATH"

./mvnw test          # ou: mvn test
```

### 2. Gerar o JAR executável

```bash
cd app
./mvnw clean package
```

Isso executa os testes, empacota o backend e copia `front/` para dentro do JAR:

```
app/target/batalha-naval-1.0.0.jar
```

### 3. Executar

```bash
# a partir da raiz do projeto (o JAR é autossuficiente)
java -jar app/target/batalha-naval-1.0.0.jar

# ou a partir de app/
cd app
java -jar target/batalha-naval-1.0.0.jar
```

A aplicação sobe em **`http://localhost:8080`** (escuta em todas as interfaces, `0.0.0.0:8080`).

Para mudar a porta:

```bash
java -jar app/target/batalha-naval-1.0.0.jar --server.port=9090
# ou
PORT=9090 java -jar app/target/batalha-naval-1.0.0.jar
```

### 4. Modo desenvolvimento (front ao vivo)

```bash
cd app
./mvnw spring-boot:run
```

Nesse modo o Spring serve `front/` diretamente (alterações em HTML/CSS/JS aparecem ao recarregar a página, sem rebuild). Também funciona executando `BatalhaNavalApplication` pela IDE (IntelliJ/Eclipse), com diretório de trabalho na raiz do projeto ou em `app/`, mesmo que a IDE não copie o front para `target/classes/static`. Ao executar o JAR de qualquer outro diretório, o fallback `classpath:/static/` (cópia empacotada) é usado automaticamente.

### 5. Parar o servidor

`Ctrl+C` no terminal onde o processo está rodando (ou encerrar o processo Java correspondente).

---

## Como jogar

1. **Host**: abra `http://localhost:8080`, clique em **Criar sala**. O lobby mostra o código de 4 caracteres, o link de convite LAN e o indicador "Aguardando adversário…".
2. **Convidado**: abra o link recebido (o campo de código é preenchido por `?sala=CODIGO`) ou digite o código e clique em **Entrar**. Os dois vão para o posicionamento em tempo real.
3. **Posicionamento**:
   - Clique em um navio na doca e depois em uma casa da grade para posicioná-lo; ou **arraste** o navio da doca até a grade (mouse ou toque).
   - A prévia na grade mostra **verde/ciano** quando a posição é válida e **vermelho** quando é inválida (fora do tabuleiro ou sobrepondo outro navio).
   - Gire o navio selecionado com **`R`**, com o botão **⟳ Girar** ou com **botão direito** na grade.
   - Navios já posicionados podem ser arrastados para outra casa, ter a orientação girada, ser removidos pelo botão da doca, por **`Delete`/`Backspace`**, ou selecionados e movidos por clique. **`Esc`** cancela a seleção.
   - **🎲 Aleatório** distribui os 5 navios em um layout válido como sugestão — tudo continua editável (mover, girar, remover, limpar) antes de confirmar.
   - **✕ Limpar** remove todos os navios. **Confirmar frota** só habilita com os 5 navios posicionados (17 casas válidas).
   - Após confirmar, a grade é bloqueada e aparece "Frota confirmada. Aguardando adversário…". Quando ambos confirmam, a partida começa com **o host disparando primeiro**.
4. **Partida**:
   - A **grade de ataque** (frota inimiga) fica à esquerda no desktop: mostra apenas os seus tiros. Ela só é interativa na sua vez.
   - A **sua grade** (minha frota) fica à direita no desktop: mostra os navios em ciano e os tiros recebidos do adversário; é somente leitura. Em telas menores, as duas grades voltam a ficar empilhadas.
   - Clique em uma casa da grade de ataque para disparar (ou use as setas do teclado e `Enter`). O turno **sempre alterna** após um tiro válido, inclusive em acerto/afundamento.
   - Resultado nas duas telas: **erro/água** = marcação branco-gelo (`✕ ÁGUA`); **acerto** = marca vermelha/laranja (`✸ ACERTO`) e mensagem com o **comprimento** do navio; **afundado** = casas em âmbar/laranja (`✹ AFUND.`), animação em sequência e aviso "afundou um navio de comprimento N", com as casas do navio.
   - Os navios inimigos só são revelados nas casas atingidas/afundadas (e a frota inteira no fim de jogo).
5. **Fim de jogo**: vence quem afundar os 5 navios / atingir as 17 casas da frota adversária. O overlay mostra vitória/derrota, estatísticas (precisão, tiros, acertos, navios afundados, tiros/precisão do adversário) e as frotas reveladas.
6. **Revanche**: na mesma sala, cada jogador clica em **⚔ Revanche**. Se um clicar primeiro, o outro vê "O adversário quer revanche!"; quando os dois clicam, os tabuleiros são limpos, ambos voltam ao posicionamento e o host começa a nova partida. Também é possível sair para o lobby e criar outra sala.
7. **Desistir / sair**: o botão **Desistir** no topo encerra a sala e avisa o adversário. Se o outro jogador desconectar, aparece o overlay "O adversário saiu da partida" com **Voltar ao lobby**.

### Regras resumidas

- Tabuleiro 10×10: colunas **A–J**, linhas **1–10**; coordenada canônica letra maiúscula + número (ex.: `C7`, `J10`).
- Frota: **Porta-aviões** (5), **Encouraçado** (4), **Destroier** (3), **Submarino** (3), **Barco de patrulha** (2) — total **17 casas**.
- Cada navio é uma sequência contígua em linha (horizontal) ou coluna (vertical). Navios **podem encostar** (inclusive na diagonal), mas **não podem se sobrepor**.
- Não é permitido repetir uma coordenada já disparada pelo mesmo jogador. Tiros fora do turno ou em fases erradas são rejeitados pelo servidor.
- O **servidor é a única fonte da verdade**: valida frotas, turnos, repetição, resultados e vitória.

### Controles de teclado

| Contexto | Tecla | Ação |
|---|---|---|
| Posicionamento | `R` | Gira o navio selecionado |
| Posicionamento | `Esc` | Cancela a seleção |
| Posicionamento | `Delete` / `Backspace` | Remove o navio selecionado para a doca |
| Grade de ataque (sua vez) | Setas | Move o foco entre casas disponíveis |
| Grade de ataque (sua vez) | `Enter` / `Espaço` | Dispara na casa focada |
| Global | `Tab` | Navega pelos controles; primeiro `Tab` mostra o link "Ir para o conteúdo principal" |

---

## Acesso pela rede local (LAN) e firewall

### Na máquina do host

1. Inicie o servidor (`java -jar app/target/batalha-naval-1.0.0.jar`).
2. Descubra o IP IPv4 da máquina na rede local:
   - o próprio lobby mostra o IP detectado em `/api/lan-info` e monta o link `http://<IP>:8080/?sala=CODIGO`;
   - ou use `hostname -I` / `ip -4 addr` (Linux), `ipconfig` (Windows) ou `ifconfig` (macOS).
3. Libere a porta **8080/TCP** no firewall do host, se estiver ativo:
   - **Ubuntu/Debian (ufw)**:
     ```bash
     sudo ufw allow 8080/tcp
     ```
   - **Fedora/RHEL (firewalld)**:
     ```bash
     sudo firewall-cmd --add-port=8080/tcp --permanent && sudo firewall-cmd --reload
     ```
   - **Windows Defender Firewall**: permitir o `java.exe`/porta TCP 8080 em redes privadas.
   - Se usar outra porta (`--server.port=9090`), libere a porta correspondente.
4. Envie o link exibido no lobby (ex.: `http://192.168.0.10:8080/?sala=K7QM`) ou apenas o código para o convidado.

### Na máquina do convidado

- Abra o link no navegador (ou `http://<IP-do-host>:8080` e digite o código).
- Não é preciso instalar nada, nem ter internet: apenas estar na mesma rede local do host.
- Teste rápido de conectividade: `curl http://<IP-do-host>:8080/api/lan-info` (deve responder JSON).

> **Observações de rede**: os dois dispositivos precisam estar na mesma sub-rede e o roteador/access point não pode ter "isolamento de clientes" (AP isolation) ativado. VPNs no host ou no convidado podem esconder a rota LAN. Se o navegador abrir `http://IP:8080` mas o link de convite usar outro IP, prefira o IP correto da interface conectada à mesma rede (o `/api/lan-info` lista os IPv4 não-loopback; o primeiro é usado no link).

---

## Testes automatizados

```bash
cd app
export JAVA_HOME=/home/itamar/jdks/temurin-21.0.13
export PATH="$JAVA_HOME/bin:/home/itamar/tools/apache-maven-3.9.16/bin:$PATH"
./mvnw test
```

Suíte atual: **60 testes**, todos verdes (`0 failures`, `0 errors`).

| Classe de teste | Testes | Cobertura principal |
|---|---:|---|
| `domain.CoordTest` | 5 | parse/format de coordenadas, normalização de maiúsculas, rejeição de inválidas (`K1`, `A0`, `A11`, `C07`, vazio) |
| `domain.FleetValidatorTest` | 12 | frota válida H/V, quantidade/comprimentos errados, diagonal, descontínuo, fora do tabuleiro, sobreposição, casa duplicada, contato permitido |
| `domain.BoardTest` | 6 | `MISS`/`HIT`/`SUNK`, comprimento nos acertos, `sunkCells`, 17 casas, vitória ao afundar a frota |
| `game.GameRoomTest` | 19 | fases `WAITING → PLACING → PLAYING → FINISHED`, host começa, alternância sempre após tiro válido, tiro fora do turno/repetido/coordenada inválida, frota imutável após confirmação, revanche, desconexão, vazamento de frota |
| `game.RoomServiceTest` | 14 | criação/entrada em salas, código de 4 caracteres, sala cheia/inexistente, `ALREADY_IN_ROOM`, desconexão remove a sala e notifica, sessão restante pode criar/entrar em outra sala, limpeza por TTL |
| `web.GameWebSocketIntegrationTest` | 4 | aplicação real em porta aleatória com dois clientes WebSocket (`java.net.http.WebSocket`): fluxo completo até o fim, erros de sala inexistente/terceiro jogador/fora do turno, ausência de vazamento da frota, entrega de `/` com "BATALHA NAVAL" e `/api/lan-info` |

O teste de integração sobe o contexto Spring Boot completo (`@SpringBootTest(webEnvironment = RANDOM_PORT)`), conecta dois clientes WebSocket reais em `/ws`, joga uma partida inteira e verifica mensagens e erros. Nenhuma biblioteca extra de teste é usada além de `spring-boot-starter-test`.

---

## Protocolo WebSocket e API REST

- **Endpoint WebSocket**: `ws://<host>:<porta>/ws` (o cliente usa `wss` se a página for HTTPS).
- Todas as mensagens são objetos **JSON** com campo `type`. Tamanho máximo de mensagem de texto: 16 KB. JSON inválido, `type` desconhecido ou campos inválidos retornam `error` (`BAD_MESSAGE`) sem derrubar a conexão.
- O servidor envia mensagens **personalizadas por jogador** (`by: "you"|"opponent"`, `winner`, `yourTurn`, estatísticas e frotas na perspectiva de quem recebe). Dados privados da frota nunca são enviados antes do fim do jogo.

### Cliente → Servidor

| `type` | Campos | Quando | Efeito |
|---|---|---|---|
| `create_room` | — | Lobby, sem sala ativa | Cria sala e associa o jogador como `HOST` |
| `join_room` | `roomCode` | Lobby, sem sala ativa | Entra como `GUEST` se a sala existir e estiver aguardando |
| `place_fleet` | `ships: [{ "length": N, "cells": ["A1", ...] }]` | Fase `PLACING`, uma vez | Valida e fixa a frota |
| `fire` | `cell: "C7"` | Fase `PLAYING`, jogador da vez | Resolve o disparo e alterna o turno |
| `rematch` | — | Fase `FINISHED` | Registra a intenção de revanche |

### Servidor → Cliente

| `type` | Campos principais | Destinatário |
|---|---|---|
| `room_created` | `roomCode`, `role: "HOST"` | Host |
| `room_joined` | `roomCode`, `role: "GUEST"` | Convidado |
| `opponent_joined` | `roomCode` | Host |
| `placement_started` | `fleetConfig` | Ambos (host e convidado ao entrar) |
| `fleet_accepted` | — | Quem enviou a frota |
| `opponent_ready` | — | O outro jogador |
| `game_started` | `yourTurn: boolean` | Ambos (host: `true`; convidado: `false`) |
| `shot_result` | `by: "you"\|"opponent"`, `cell`, `result: "MISS"\|"HIT"\|"SUNK"`, `shipLength?`, `sunk: boolean`, `sunkCells: [..]`, `gameOver`, `yourTurn` | Ambos (personalizado) |
| `game_over` | `winner: "you"\|"opponent"`, `yourFleet`, `opponentFleet`, `stats` | Ambos (personalizado) |
| `rematch_pending` | `youRequested`, `opponentRequested` | Ambos |
| `rematch_started` | `fleetConfig` | Ambos (tabuleiros limpos, volta a `PLACING`) |
| `opponent_left` | `message` | Jogador restante |
| `error` | `code`, `message` | Remetente da ação inválida |

Formatos auxiliares:

```json
// fleetConfig (itens)
[
  { "name": "Porta-aviões", "length": 5, "quantity": 1 },
  { "name": "Encouraçado", "length": 4, "quantity": 1 },
  { "name": "Destroier", "length": 3, "quantity": 1 },
  { "name": "Submarino", "length": 3, "quantity": 1 },
  { "name": "Barco de patrulha", "length": 2, "quantity": 1 }
]

// stats em game_over
{
  "yourShots": 17, "yourHits": 17, "yourAccuracy": 1.0,
  "opponentShots": 16, "opponentHits": 0, "opponentAccuracy": 0.0,
  "shipsSunk": 5
}
```

`yourAccuracy`/`opponentAccuracy` são frações entre 0 e 1 (o cliente exibe em porcentagem). Em `game_over`, cada navio de `yourFleet`/`opponentFleet` tem `{ name, length, cells, hits, sunk }`.

### Ordem no fim de jogo

O servidor envia `shot_result` (com `gameOver: true`) e em seguida `game_over` para os dois jogadores. O cliente anima o último tiro e só então exibe o overlay de vitória/derrota (ou imediatamente, respeitando `prefers-reduced-motion`).

### Exemplos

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

// S → C — erro (não altera o estado)
{ "type": "error", "code": "NOT_YOUR_TURN", "message": "Aguarde a sua vez." }
```

### Códigos de erro

`ROOM_NOT_FOUND`, `ROOM_FULL`, `ALREADY_IN_ROOM`, `NOT_IN_ROOM`, `INVALID_PHASE`, `INVALID_FLEET`, `INVALID_COORDINATE`, `NOT_YOUR_TURN`, `ALREADY_SHOT`, `REMATCH_NOT_ALLOWED`, `BAD_MESSAGE`.

### API REST auxiliar

- `GET /api/lan-info` → `{ "port": 8080, "addresses": ["192.168.0.10"] }` — IPv4 não-loopback do host, usado pelo lobby para montar o link de convite LAN.
- `GET /` → `index.html`; `/css/style.css` e `/js/*.js` → arquivos do front-end (sem cache, `Cache-Control: no-cache`).

---

## Arquitetura e decisões

- **Domínio puro** (`domain/`): `Coord`, `Ship`, `ShipPlacement`, `FleetValidator`, `Board`, `ShotResult`, `FleetSpec` — sem Spring/WebSocket, totalmente testável.
- **Jogo** (`game/`): `GameRoom` é a máquina de estados autoritativa de uma sala (fases `WAITING`, `PLACING`, `PLAYING`, `FINISHED`), com lock por sala; `RoomService` gerencia o mapa de salas em memória, códigos únicos de 4 caracteres (alfabeto sem caracteres ambíguos), associação sessão → sala/jogador, limite de 2 jogadores e TTL de 60 minutos para salas inativas. Os eventos são montados sob o lock e enviados fora dele.
- **Transporte** (`web/`): `GameWebSocketHandler` (Spring `TextWebSocketHandler`) faz o parse/serialização JSON (Jackson 3), despacha comandos e trata desconexões; `WebSocketConfig` registra `/ws` com buffers de 16 KB; `LanInfoController` expõe `/api/lan-info`.
- **Estado 100% em memória**: reiniciar o servidor encerra salas e partidas (não há banco de dados).
- **Desconexão**: queda de qualquer jogador remove a sala, notifica o adversário com `opponent_left` e o cliente mostra o overlay "O adversário saiu da partida". A reconexão de partida em andamento está fora do escopo; o cliente WebSocket reconecta o transporte para permitir voltar ao lobby e criar/entrar em outra sala sem recarregar a página.
- **Sem vazamento de frota**: a frota só é incluída em `game_over`; durante `PLAYING` apenas `shot_result` informa comprimento/casas de navios efetivamente atingidos/afundados.
- **Front-end**: módulos ES nativos, sem build/bundler; o CSS usa variáveis, grid, `clamp()`, `aspect-ratio`, `backdrop-filter` e animações/keyframes; os efeitos de impacto usam classes CSS + partículas DOM temporárias (removidas ao final); o áudio usa osciladores/ruído sintetizados via Web Audio API.
- **Empacotamento**: `maven-resources-plugin` (execução `copy-frontend` na fase `process-resources`) copia `../front` para `${project.build.outputDirectory}/static`, tornando o JAR autossuficiente. `application.yml` define `static-locations: file:${user.dir}/front/,file:${user.dir}/../front/,classpath:/static/` para servir o front ao vivo tanto com o processo iniciado na raiz do projeto (IDEs) quanto em `app/` (Maven), com fallback para a cópia empacotada no JAR.

---

## Acessibilidade e responsividade

- Layout em grid que colapsa para coluna única em telas menores; grades 10×10 dimensionadas com CSS (`clamp`, `aspect-ratio`, `minmax(0, 1fr)`) sem overflow horizontal; suporte a toque (Pointer Events) e área de toque adequada.
- Em desktops (largura a partir de 1024 px, do 1280×720 ao 1920×1080, inclusive com zoom/escala do navegador), a partida mostra as duas grades lado a lado e o HUD em uma faixa inferior, com tamanho adaptado à altura da janela (`100dvh`) para caber em uma única tela sem rolagem vertical; o posicionamento também é compactado para caber em uma única tela. Em alturas menores o HUD é compactado e o radar decorativo é ocultado.
- Estados das células diferenciados por **cor + símbolo + texto**: intocada (`·` e rótulo acessível "não atingida"), água (`✕` + `ÁGUA` quando há espaço), acerto (`✸` + `ACERTO`), afundado (`✹` + `AFUND.`). Em telas pequenas os símbolos continuam visíveis e o texto completo permanece em `aria-label`.
- Células são botões com `aria-label` descritivo e atualizado a cada estado; grade de ataque navegável por setas com foco visível; `role="grid"` com rótulos A–J e 1–10.
- Regiões `aria-live` (`polite`/`assertive`) para anúncios, último evento, log, toasts e overlay de fim de jogo; foco é movido para o botão **Revanche** ao abrir o overlay de fim de jogo e para **Voltar ao lobby** no overlay de adversário ausente.
- Botões com `aria-pressed` no som, rótulos e títulos; erros inline com `role="alert"`.
- `@media (prefers-reduced-motion: reduce)` desativa animações longas, partículas, tremor da grade, varredura do radar e transições, mantendo o feedback por cor/símbolo/mensagem e reduzindo os tempos de exibição do banner.
- Tema escuro com contraste alto; `lang="pt-BR"`, link "Ir para o conteúdo principal", `noscript` de aviso.

---

## Extras implementados

- **Som sintetizado** (Web Audio API) para cliques, confirmação, erro, água, acerto, afundamento, vitória e derrota, sem arquivos de áudio; botão de **mudo** no topo com preferência salva em `localStorage`. O áudio só é desbloqueado após o primeiro gesto do usuário, conforme política dos navegadores.
- **Posicionamento aleatório editável**: gera sempre um layout válido (5 navios, 17 casas, sem sobreposição), que pode ser movido, girado, removido ou limpo antes de confirmar.
- **Link de convite LAN** com detecção de IP via `/api/lan-info`, botões de copiar código e link (com fallback de cópia quando `navigator.clipboard` não está disponível em HTTP na LAN) e preenchimento automático via `?sala=`.
- **Revanche na mesma sala** com aviso de pendência para o adversário e botão "Aguardando adversário…".
- **Radar/sonar decorativo** no painel HUD, silhuetas vetoriais de navios vistas de cima em SVG inline com desenho próprio por tipo (porta-aviões com convés de voo, pista e ilha; encouraçado com torres e canhões; destroier com canhão de proa, lançadores e heliponto; submarino com vela, escotilha e aletas; barco de patrulha com cabine, antena e canhão), usadas na grade, na prévia e na doca; animações de erro (onda/ripple branco), acerto (explosão/partículas + shake), afundamento (casas em sequência + banner), troca de turno (banner) e fim de jogo (overlay com raios e entrada animada).
- **Log de eventos** numerado no painel de comunicações e mensagem do último evento em destaque.

---

## Validação já realizada

- `./mvnw clean package` em `app/`: **60 testes verdes**, JAR `app/target/batalha-naval-1.0.0.jar` gerado (≈21 MB), com `front/` embutido em `BOOT-INF/classes/static/`.
- JAR executado a partir de um diretório diferente de `app/` (para forçar o uso do `classpath:/static/`): `/`, `/css/style.css`, `/js/*.js`, `/api/lan-info` responderam `200`, HTML com os overlays e `{"port":8080,"addresses":["192.168.15.4"]}`.
- **Teste ponta a ponta no navegador** (Selenium + Firefox headless, dois perfis isolados representando host e convidado, executado contra o JAR autossuficiente): todos os passos abaixo passaram:
  - lobby: estado online, botão de som (alterna mudo), erro de sala inexistente, criação de sala, código, link de convite e dica LAN, entrada via `?sala=` com prefill e URL limpa;
  - posicionamento: rotação com `R`, prévia válida/inválida, arrastar da doca para a grade, botão direito para girar, posicionamento manual dos 5 navios, aleatório, limpar (desabilita confirmação), retirar e recolocar navio;
  - confirmação de ambos, início da partida, host começa, host pode atirar e convidado não pode fora do turno, ausência de silhuetas inimigas na grade de ataque;
  - acerto no porta-aviões (mensagem com comprimento 5 nas duas telas), erro do convidado em água, alternância de turno, afundamento dos navios de comprimentos 5, 4, 3, 3 e 2 com banners/logs, vitória/derrota com estatísticas (17 tiros, 17 acertos, 100%, 5/5; adversário 16 tiros, 0%, 0/5) e frotas reveladas;
  - revanche: host pede, convidado vê aviso, ambos voltam ao posicionamento com tabuleiros limpos, nova partida inicia com host começando e HUD zerado;
  - desconexão do convidado: overlay de adversário ausente no host, retorno ao lobby e criação de nova sala na mesma sessão;
  - inspeção visual desktop (1920×1080, 1536×864, 1366×768 e 1280×720) e mobile (≈500 px de largura) de lobby, posicionamento, prévia, frota confirmada, partida com acertos/afundamentos e overlay de fim de jogo, verificando grades lado a lado e ausência de rolagem vertical no desktop.
- Cópia do front em `front/` sem referências externas (sem CDN, fontes, imagens ou bibliotecas).

---

## Checklist manual de aceite

Execute preferencialmente com **duas abas/janelas** (mesma máquina) e depois com **duas máquinas na mesma LAN**.

### Lobby e conexão
- [ ] Abrir `http://localhost:8080` e ver o indicador **CONECTADO**.
- [ ] Clicar em **Criar sala**: aparece código de 4 caracteres, link de convite LAN com o IP correto, radar "Aguardando adversário…" e botão **Cancelar sala**.
- [ ] Copiar código e link (verificar toast de confirmação).
- [ ] Abrir o link em outra janela/máquina: o campo de código vem preenchido (`?sala=CODIGO`); clicar em **Entrar** e confirmar que ambos vão para o posicionamento em tempo real.
- [ ] Tentar entrar com código inexistente (`ZZZZ`): mensagem de erro inline clara; tentar com a sala já cheia/em andamento: erro de sala cheia.
- [ ] Cancelar uma sala antes do convidado entrar e confirmar que o código deixa de existir.

### Posicionamento
- [ ] Arrastar navios da doca para a grade (mouse e, se possível, toque) e soltar em posições válidas.
- [ ] Selecionar navio na doca, clicar em uma casa e confirmar o posicionamento.
- [ ] Girar com `R`, com o botão **⟳ Girar** e com botão direito na grade.
- [ ] Ver prévia verde/ciano em posição válida e vermelha em posição inválida (sobreposição ou fora do tabuleiro); tentar sobrepor navios e confirmar que não é aceito.
- [ ] Encostar navios (inclusive na diagonal) e confirmar que é permitido.
- [ ] Mover um navio já posicionado, removê-lo pelo botão da doca e por `Delete`, usar **✕ Limpar**.
- [ ] **Confirmar frota** só habilita com os 5 navios / 17 casas; confirmar e ver a grade bloqueada + "Aguardando adversário…".
- [ ] Testar **🎲 Aleatório**: 5 navios em posições válidas e ainda editáveis antes de confirmar.
- [ ] Confirmar no servidor que frotas inválidas são rejeitadas (opcionalmente via DevTools ou teste de integração já coberto).

### Partida
- [ ] Ambos confirmam: partida começa, **host** vê "Sua vez" e pode clicar na grade de ataque; convidado vê "Vez do adversário" e a grade de ataque fica bloqueada.
- [ ] Tiro em água: marca branco-gelo (`✕`/`ÁGUA`), animação de ripple branco, mensagem de erro nas duas telas; turno passa ao adversário.
- [ ] Tiro em navio: marca vermelha/laranja (`✸`/`ACERTO`), explosão/partículas, shake e mensagem "acertou um navio de comprimento N" nas duas telas; turno passa ao adversário mesmo no acerto.
- [ ] Última casa de um navio: casas do navio acendem em sequência, banner "NAVIO AFUNDADO — comprimento N", aviso nas duas telas; silhueta do navio afundado aparece na grade de ataque.
- [ ] Clicar rapidamente duas vezes na mesma casa durante a animação: apenas um tiro é computado (sem erro visível ou com bloqueio visual).
- [ ] Confirmar que a grade de ataque não mostra silhuetas de navios não atingidos (inspecionar visualmente e no DOM).
- [ ] Confirmar que a sua grade mostra sua frota em ciano e as marcas dos tiros recebidos (água branca, acerto laranja, afundado âmbar).
- [ ] Verificar HUD: precisão, navios afundados X/5, tiros e acertos atualizam em tempo real; log de comunicações registra os eventos.
- [ ] Afundar os 5 navios / 17 casas: overlay de vitória para quem venceu e de derrota para o outro, com estatísticas corretas, frotas reveladas nas duas grades e foco no botão **Revanche**.

### Revanche, saída e erros
- [ ] Um jogador clica em **Revanche**: botão fica "Aguardando adversário…", o outro vê "O adversário quer revanche!".
- [ ] Ambos clicam: tabuleiros são limpos, ambos voltam ao posicionamento, e após confirmar novamente o host começa a nova partida (HUD zerado).
- [ ] Clicar em **Sair para o lobby** / **Desistir** durante a partida: confirmar o diálogo, voltar ao lobby e verificar que o adversário recebe "O adversário saiu da partida" e consegue voltar ao lobby/criar nova sala.
- [ ] Fechar a aba de um jogador durante posicionamento/partida: o outro vê o overlay de adversário ausente.
- [ ] Finalizar o processo do servidor com a página aberta: o cliente mostra "Conexão perdida" com botão **Recarregar**.
- [ ] Reiniciar o servidor e confirmar que a página recarrega e volta a funcionar (salas antigas são perdidas, como esperado).

### Extras, visual e acessibilidade
- [ ] Botão de som alterna entre 🔊 **Som** e 🔇 **Mudo**, persistindo após recarregar; com som ligado, ouvir cliques, água, acerto, afundamento, vitória/derrota.
- [ ] Redimensionar a janela para largura de celular (ou usar dispositivo móvel): layout em coluna única, sem rolagem horizontal, botões tocáveis, símbolos das células visíveis.
- [ ] Navegar por teclado no posicionamento (`Tab`, `R`, `Esc`, `Delete`) e na grade de ataque (setas + `Enter`) com foco visível.
- [ ] Ativar "Reduzir movimento" no sistema/navegador (`prefers-reduced-motion`): animações longas, partículas, tremor e varredura do radar são desativadas; o jogo continua funcional e informativo.
- [ ] Abrir o DevTools → **Network** durante uma partida: nenhuma requisição a domínios externos (apenas arquivos locais, `/ws`, `/api/lan-info`).

### Duas máquinas na LAN
- [ ] Iniciar o JAR no host, liberar a porta 8080 no firewall e acessar `http://<IP-do-host>:8080` a partir de outro computador/celular da mesma rede.
- [ ] Jogar uma partida completa entre as duas máquinas, incluindo revanche e desconexão.
- [ ] Confirmar que o convidado não precisa de internet nem de instalação (somente navegador).

---

## Solução de problemas

| Sintoma | Causa provável / solução |
|---|---|
| `Port 8080 is already in use` / `Web server failed to start` | Outra instância está rodando ou a porta está ocupada. Encerre o processo antigo ou use `--server.port=9090` (e libere a porta no firewall). |
| Convidado não consegue abrir o link | Verifique se o IP no link é o da interface conectada à mesma rede (`/api/lan-info` ou `hostname -I`), se ambos estão na mesma sub-rede e se o firewall do host libera a porta TCP. |
| Página abre no host, mas não em outra máquina | Firewall do host (ufw/firewalld/Windows Defender), isolamento de clientes (AP isolation) no Wi-Fi, VPN ativa ou rede "pública" bloqueando a porta. |
| Cópia do link/código não funciona | Em `http://IP:8080` (sem HTTPS) a API de clipboard pode ser bloqueada; o app usa fallback automático — se ainda falhar, selecione o texto e copie manualmente (o campo é somente leitura e selecionável). |
| Sem som | Navegadores exigem um gesto do usuário antes de liberar o áudio; clique em qualquer lugar da página. Verifique também se o botão está em **Mudo** e se o sistema/aba não está silenciado. |
| `mvnw: Permission denied` | Execute `chmod +x app/mvnw` ou rode `bash app/mvnw ...`. |
| `JAVA_HOME` não definido / versão errada do Java | Exporte `JAVA_HOME=/home/itamar/jdks/temurin-21.0.13` e `PATH="$JAVA_HOME/bin:$PATH"`. O projeto exige Java 21 (`<java.version>21</java.version>`). |
| Primeiro build lento ou falha ao baixar Maven | É necessário acesso à internet apenas nessa etapa (Maven Central para o wrapper/dependências). Depois o JAR roda offline. |
| Alterações no front não aparecem com `java -jar` | O JAR usa a cópia de `front/` empacotada. Em desenvolvimento use `./mvnw spring-boot:run` em `app/` (serve `front/` ao vivo) ou rode `./mvnw package` novamente. |
| Página "Whitelabel Error Page" / 404 em `/` ao rodar pela IDE | O front precisa ser encontrado em `front/` (diretório de trabalho na raiz ou em `app/`) ou em `classpath:/static/`. Confirme que o `application.yml` atualizado está em uso e que o diretório de trabalho da execução é a raiz do projeto ou `app/` (no IntelliJ: Run → Edit Configurations → Working directory). |
| Tela de fim de jogo demora um pouco | O overlay só aparece depois da animação do último disparo (respeitando `prefers-reduced-motion`, que reduz o tempo). |

---

## Limitações e escopo

- Salas e partidas são mantidas **em memória**: reiniciar o servidor perde tudo. Não há contas, login, banco de dados, ranking ou chat.
- **Sem reconexão de partida**: se a conexão de um jogador cair, a sala é encerrada e o adversário é avisado (o cliente reconecta o transporte para voltar ao lobby e criar/entrar em outra sala).
- Não há suporte a HTTPS/TLS (jogo pensado para LAN local), bots, espectadores ou mais de 2 jogadores por sala.
- O link LAN usa o primeiro IPv4 não-loopback retornado pelo host; em máquinas com várias interfaces pode ser necessário trocar o IP manualmente.
- A interface é otimizada para navegadores modernos; navegadores muito antigos sem ES Modules/WebSocket/Web Audio não são suportados.
- `spec.md` registra a especificação e o plano original; a organização final do código é a descrita neste README (`app/` para Java e `front/` para o front-end).
