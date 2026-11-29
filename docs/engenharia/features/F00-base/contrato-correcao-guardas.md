# F00: correção dos guardas, testes sob carga e gate: contrato de verificação

Dono: engenheiro (escreve); avaliador (executa). Basta este contrato, o código do commit, PRD, README, `AGENTS.md` e `contratos.md`.

## O que a branch muda
A base de comparação é o commit `abf78d0` da `main` (já incluído na branch, com F01 a F05, F07 e F08).

| Parte | Mudança |
|---|---|
| A. Segurança | os guardas decidiam pela URL crua, mas o roteador decodifica `%xx`, aceita a forma absoluta `http://host/caminho` e corta em `#`: formas alternativas chegavam a rotas protegidas sem credencial. Agora `src/core/request-scope.ts` decide: para **exigir** credencial vale a rota casada **ou** o caminho normalizado; para **dispensar** sessão e Origin, com rota casada só ela decide |
| B. Testes sob carga | testes que dependiam da velocidade da máquina passaram a ordenar por barreira ou condição observada; dois arquivos rodam isolados |
| C. Dois testes com falha sem defeito de produto | F08 (lista exata de seções) e varreduras de cartão em log (F03-A22 e F07) |
| D. Gate | `./catraca` confere o daemon com `docker version` no lugar de `docker info` (mais rápido). O teto de 300 s não mudou |

**Regra de segurança:** nenhuma forma de escrever a URL que o roteador aceite alcança rota de `/api/partner` sem chave nem de `/internal` sem `X-Test-Token`. As rotas de parceiro recusam o prefixo não canônico mesmo com a chave.

**Regra para B, C e D:** nenhum limite do PRD nem verificação foi retirado ou afrouxado, salvo as duas folgas de espera declaradas em T4 e T3.

## Pré-requisitos
Docker (Compose v2), Git e `curl`; raiz do repositório no commit informado. `WEB=http://localhost:18080` (ou a porta de `CATRACA_PORT`); `KEY=catraca-parceiro-demo-2026` (README); token do perfil de teste: `catraca-test-token`. `CATRACA_PROJECT`, `CATRACA_GATE_PROJECT` e `CATRACA_GATE_PORT` isolam execuções paralelas. O `curl` precisa mandar o alvo como escrito: `--request-target` para a forma absoluta, `--path-as-is` nas demais. Código de status: `curl -s -o /dev/null -w '%{http_code}\n' ...`. Medições de tempo (G8, T1, T2) pedem a máquina sem outra carga; informe a carga de cada execução.

## A. Segurança
| Item | Comando | Resultado esperado |
|---|---|---|
| G1 | com `./catraca up`, sem chave e com chave errada: `curl --path-as-is $WEB/api/%70artner/events`, `$WEB/%61pi/partner/events` e `curl --request-target http://x/api/partner/events $WEB/` | `401` nos três |
| G1a | **com a chave certa**: os três alvos do G1 com `-H "X-Api-Key: $KEY"`; e `curl -X POST --path-as-is -H "X-Api-Key: $KEY" -H "Origin: $WEB" -H 'Content-Type: application/json' -d '{"buyerEmail":"a@example.com","cardNumber":"4000000000000001"}' $WEB/api/%70artner/events/evt_naoexiste0/purchases`, repetido sem o `Origin` | `401` `{"error":"unauthorized"}` em todos |
| G1b | forma canônica com a chave certa: `$WEB/api/partner/events` e `$WEB/api/partner/tickets/tkt_naoexiste0`; sem chave, as mesmas | com chave: `200` e `404` `ticket_not_found`; sem chave: `401` |
| G2 | com `./catraca up --test`, sem token: `$WEB/%69nternal/clock`, `--request-target http://x/internal/clock` e `$WEB/%69nternal/accounts/counts` | `401` nos três; com `-H 'X-Test-Token: catraca-test-token'`: `200`; com token errado: `401` |
| G3 | com `./catraca up`: `curl -i --path-as-is $WEB/%69nternal/clock`, a forma absoluta e `$WEB/rota-inexistente`, em GET e em `-X POST` sem `Origin` | todos `404` com corpo idêntico ao da rota inexistente |
| G4 | com `./catraca up`, sem cookie: `curl -si --request-target http://outro.example/manage $WEB/` e `curl -si --path-as-is $WEB/%6Danage` | `303` para `/login?next=%2Fmanage` |
| G5 | `./catraca gates` e procurar `f00-guards-bypass` e `f07-` na saída | todos aprovados. Leia `f00-guards-bypass.test.ts`: HTTP real; rota de parceiro de exemplo (sem o hook da F07) por formas alternativas negada sem chave; formas parecidas que não alcançam a rota; caminho sem rota; rota curinga `/*`; isenção de sessão só pela rota casada; união com as rotas reais; `isPartnerPath` usado só para recusar |
| G6 | prova de que o teste detecta a falha: em um clone descartável, `git checkout ec0eb3d -- src/core/guards.ts src/core/app.ts src/modules/accounts/session-plugin.ts src/modules/manage/guard.ts` e rodar `docker compose -p <projeto> --profile tests run --rm --build tests sh -c 'npx vitest run tests/integration/f00-guards-bypass.test.ts'`; depois descartar o clone e rodar `docker compose -p <projeto> --profile tests down` | o arquivo reprova (dezenas de casos, entre eles `/api/%70artner/events`, `/%61pi/partner/events`, `http://x/api/partner/events` e `/%69nternal/clock`) |
| G7 | `git grep -nE "raw\.url\|req\.url\|request\.url" -- src`; `git grep -n isPartnerPath -- src`; `git diff --name-only abf78d0 HEAD -- src` | URL crua lida só em `src/core/request-scope.ts` e em `isPartnerPath` (`src/core/guards.ts`; a outra ocorrência é comentário); `isPartnerPath` usado só em `src/modules/partner/routes.ts`, na recusa com `401`; o diff lista só `core/app.ts`, `core/guards.ts`, `core/request-scope.ts`, `accounts/session-plugin.ts` e `manage/guard.ts` |

## B. Testes sensíveis à carga
Revise `git diff abf78d0 HEAD -- tests vitest.config.ts` e confira, nos testes e na saída verbose do gate:

| Item | Onde | O que tem de continuar verificado |
|---|---|---|
| T1 | `vitest.config.ts` | grupo `isolado` (`f03-latency`, `f03-soak`) roda um por vez, depois do grupo `suite`, nos dois níveis. Nenhum arquivo fica de fora: `Test Files` (aprovados mais pulados) é igual a `git ls-files 'src/*.test.ts' 'tests/*.test.ts' \| wc -l` |
| T2 | `f03-latency.test.ts` (veio de `f03-concurrency`) | F03-A01 do PRD: rajada de 30 com cartão 0003, **cada** resposta em menos de 1000 ms e `pending`; 30 ocupadas por contagem direta; auditorias limpas. A saída imprime o máximo observado |
| T3 | `f03-concurrency.test.ts` (F03-A08, C12) e `tests/support/f03-ledger.ts` | fase 1: 50 compras sem recusa possível, exatamente 5 aceitas e 45 `sold_out`. Fase 2: as 5 passam a recusar em 600 ms (rápido) ou 2000 ms (completo) e as compras seguem até passar 3 vezes esse tempo **e** haver revenda. Amostra a cada 100 ms, leitura única e conexão própria, máximo 5 e densidade mínima; razão por gatilho: em toda inserção ocupadas <= 5, nenhuma vaga reaberta antes do `due_at`, toda venda além da 5ª precedida de recusas; contagem final igual. Folgas, fora de critério do PRD: espera pelo `declined` de 5,6 s para 30 s e teto do caso em 90 s |
| T4 | `f03-domain.test.ts`, "erro em um lote" | uma única passada com o app desligado resolve os lotes seguintes e relança o erro; religado, o laço de fundo falha e volta a tentar (3 falhas contadas por sequência); sem o gatilho, recupera. Folga, fora de critério do PRD: espera da recuperação de 3 s para 30 s |
| T5 | `f03-mutation.test.ts`, C4 e C2 | em vez de atraso, barreira: a leitura mutante (sem `FOR UPDATE`) avisa que leu e só segue quando liberada. Mesmas asserções: 5 ocupadas em lotação 4 (A1); pendente em evento cancelado (A2) |
| T6 | `f04-default-profile` (F04-A06), `f04-gateway` ("ADR 0004") e `tests/support/f04-due.ts` | "não entrega antes do `due_at`": só conta a rodada em que, **depois** da consulta, o relógio do banco ainda está antes do prazo, e então o resultado tem de ser vazio. F04-A06 exige 5 (rápido) ou 20 (completo) rodadas conclusivas por final, em no máximo 3 vezes isso, com as mesmas faixas de atraso. ADR 0004: `due_at - now() >= 600 + atraso - 10`, vazio antes e `approved` depois, na mesma transação, até 10 tentativas |
| T7 | `f03-soak.test.ts` (C14) | mesmas asserções e durações (30 s e 120 s): zero erro (inclusive `55P03`), zero deadlock, auditorias a cada segundo. O acréscimo é só diagnóstico impresso |

O grupo isolado separa o teste dos outros arquivos, não do resto do host.

## C. Testes que falhavam sem defeito de produto
| Item | Onde | Resultado esperado |
|---|---|---|
| C1 | `f08-checkin.test.ts`, XC-F08-F05 | a asserção filtra as seções para `checkin` e `example` e exige `['checkin','example']`: presença, uma vez cada e nesta ordem. Antes exigia a lista inteira, e qualquer seção de feature futura reprovaria o teste. O restante do caso não mudou |
| C2 | `tests/support/log-timings.ts`, `f03-privacy-static` (F03-A22), `f07-privacy` e `f00-log-timings.test.ts` | o log traz `responseTime` em ponto flutuante, e `"responseTime":2.740000000000009` contém `400000000000` (reprovação observada). A busca do cartão nos logs zera **só** o valor numérico desse campo, com até 9 dígitos antes do ponto. O teste novo prova que o cartão continua acusado em outro campo, em texto livre, como texto no próprio campo e como número longo. Busca de e-mail, respostas e banco não mudou |

## D. Gate
| Item | Comando | Resultado esperado |
|---|---|---|
| D1 | `DOCKER_HOST=unix:///nonexistent/docker.sock ./catraca down; echo $?` (a variável vale só nesse comando) | `o daemon do Docker não responde` e código diferente de 0 |
| D2 | `git diff abf78d0 HEAD -- catraca scripts compose.yaml Dockerfile package.json` | a única mudança é essa conferência do daemon em `catraca`; etapas do gate e tetos (300 s e 1500 s) iguais |
| G8 | `./catraca gates; echo $?` | código `0`, `TESTES EXECUTADOS: N` maior que zero, `CICLO DE VIDA: OK` e duração dentro de 300 s |
| G9 | `./catraca gates --full; echo $?` | código `0`, mesmas linhas, dentro de 1500 s |

## Fora deste contrato
Demais comportamento de F00 a F08, já avaliado; tela de login e validação de `next`; folga futura do teto com features ainda não integradas.
