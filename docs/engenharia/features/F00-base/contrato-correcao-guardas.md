# F00: correção dos guardas do núcleo: contrato de verificação

Dono: engenheiro (escreve); avaliador (executa). Complementa o [contrato de F00](contrato.md). Decisão: [ADR 0006](../../../arquitetura/adr/0006-autorizacao-sessao.md).

**Regra verificada:** nenhuma forma de escrever a URL que o roteador aceite alcança rota de `/api/partner` sem chave nem de `/internal` sem `X-Test-Token`. Na união com a F07, as rotas de parceiro continuam recusando o prefixo não canônico mesmo com a chave.

## Pré-requisitos
Docker (Compose v2), Git e `curl`; raiz do repositório no commit informado. `WEB=http://localhost:18080` (ou a porta de `CATRACA_PORT`); `KEY` do README. O `curl` precisa mandar o alvo como escrito: `--request-target` para a forma absoluta, `--path-as-is` nas demais. Código de status: `curl -s -o /dev/null -w '%{http_code}\n' ...`.

## Itens
| Item | Comando | Resultado esperado |
|---|---|---|
| G1 | com `./catraca up`, sem chave e com chave errada: `curl --path-as-is $WEB/api/%70artner/events`, `$WEB/%61pi/partner/events` e `curl --request-target http://x/api/partner/events $WEB/` | `401` nos três (antes da correção, sem a F07: `404`, a requisição passava da guarda) |
| G1a | união com a F07, **com a chave certa**: os três alvos do G1 com `-H "X-Api-Key: $KEY"`; e `curl -X POST --path-as-is -H "X-Api-Key: $KEY" -H "Origin: $WEB" -H 'Content-Type: application/json' -d '{"buyerEmail":"a@example.com","cardNumber":"4000000000000001"}' $WEB/api/%70artner/events/evt_naoexiste0/purchases`, repetido sem o `Origin` | `401` `{"error":"unauthorized"}` em todos: prefixo não canônico é recusado mesmo com a chave (comportamento aprovado da F07) |
| G1b | forma canônica com a chave certa: `$WEB/api/partner/events` e `$WEB/api/partner/tickets/tkt_naoexiste0`; sem chave, as mesmas | com chave: `200` e `404` `ticket_not_found`; sem chave: `401` |
| G2 | com `./catraca up --test`, sem token: `$WEB/%69nternal/clock`, `--request-target http://x/internal/clock` e `$WEB/%69nternal/accounts/counts` | `401` nos três (antes: `200`); com `-H 'X-Test-Token: catraca-test-token'`: `200`; com token errado: `401` |
| G3 | com `./catraca up`: `curl -i --path-as-is $WEB/%69nternal/clock`, a forma absoluta e `$WEB/rota-inexistente`, em GET e em `-X POST` sem `Origin` | todos `404` com corpo idêntico ao da rota inexistente |
| G4 | com `./catraca up`, sem cookie: `curl -si --request-target http://outro.example/manage $WEB/` e `curl -si --path-as-is $WEB/%6Danage` | `303` para `/login?next=%2Fmanage` |
| G5 | suíte: `./catraca gates` e procurar `f00-guards-bypass` e `f07-` na saída | todos aprovados juntos, inclusive: rota de parceiro de exemplo (sem o hook da F07) casada por formas alternativas e negada sem chave; formas parecidas que não alcançam a rota; caminho sem rota; rota curinga `/*`; isenção de sessão só pela rota casada; união com as rotas reais da F07; `isPartnerPath` usado só para recusar |
| G6 | prova de que o teste detecta a falha: em um clone descartável, `git checkout ec0eb3d -- src/core/guards.ts src/core/app.ts src/modules/accounts/session-plugin.ts src/modules/manage/guard.ts` e rodar `docker compose -p <projeto> --profile tests run --rm --build tests sh -c 'npx vitest run tests/integration/f00-guards-bypass.test.ts'`; depois descartar o clone e rodar `docker compose -p <projeto> --profile tests down` | o arquivo reprova (dezenas de casos, entre eles `/api/%70artner/events`, `/%61pi/partner/events`, `http://x/api/partner/events` e `/%69nternal/clock`) |
| G7 | `git grep -nE "raw\.url\|req\.url\|request\.url" -- src` e `git grep -n isPartnerPath -- src` | URL crua lida só em `src/core/request-scope.ts` e em `isPartnerPath` (`src/core/guards.ts`); `isPartnerPath` usado só em `src/modules/partner/routes.ts`, na recusa com `401` |
| G8 | `./catraca gates; echo $?` | código `0`, `TESTES EXECUTADOS: N` maior que zero e `CICLO DE VIDA: OK` |

## Fora deste contrato
Demais respostas das rotas de parceiro ([contrato da F07](../F07-parceiros/contrato.md)); tela de login e validação de `next` (F06). Os demais itens de F00 seguem no [contrato de F00](contrato.md).
