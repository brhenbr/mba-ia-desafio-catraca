# F00: correção dos guardas do núcleo: contrato de verificação

Dono: engenheiro (escreve); avaliador (executa). Complementa o [contrato de F00](contrato.md). Decisão: [ADR 0006](../../../arquitetura/adr/0006-autorizacao-sessao.md).

**Regra verificada:** nenhuma forma de escrever a URL que o roteador aceite alcança rota de `/api/partner` sem chave nem de `/internal` sem `X-Test-Token`.

## Pré-requisitos
Docker (Compose v2), Git e `curl`; raiz do repositório no commit informado. `WEB=http://localhost:18080` (ou a porta de `CATRACA_PORT`); `KEY` do README. O `curl` precisa mandar o alvo como escrito: `--request-target` para a forma absoluta, `--path-as-is` nas demais. Código de status: `curl -s -o /dev/null -w '%{http_code}\n' ...`.

## Itens
| Item | Comando | Resultado esperado |
|---|---|---|
| G1 | com `./catraca up`, sem chave: `curl --path-as-is $WEB/api/%70artner/events`, `$WEB/%61pi/partner/events` e `curl --request-target http://x/api/partner/events $WEB/` | `401` nos três (antes: `404`, a requisição passava da guarda); repetidos com `-H "X-Api-Key: $KEY"`: não é `401` (`404` enquanto F07 não estiver integrada) |
| G2 | com `./catraca up --test`, sem token: `$WEB/%69nternal/clock`, `--request-target http://x/internal/clock` e `$WEB/%69nternal/accounts/counts` | `401` nos três (antes: `200`); com `-H 'X-Test-Token: catraca-test-token'`: `200`; com token errado: `401` |
| G3 | com `./catraca up`: `curl -i --path-as-is $WEB/%69nternal/clock`, a forma absoluta e `$WEB/rota-inexistente`, em GET e em `-X POST` sem `Origin` | todos `404` com corpo idêntico ao da rota inexistente |
| G4 | com `./catraca up`, sem cookie: `curl -si --request-target http://outro.example/manage $WEB/` e `curl -si --path-as-is $WEB/%6Danage` | `303` para `/login?next=%2Fmanage` |
| G5 | suíte: `./catraca gates` e procurar `f00-guards-bypass` na saída | todos os casos aprovados, inclusive: rota de parceiro de exemplo casada por 11 formas e negada sem chave; formas parecidas que não alcançam a rota; caminho sem rota; rota curinga `/*`; isenção de sessão só pela rota casada |
| G6 | prova de que o teste detecta a falha: em um clone descartável, `git checkout ec0eb3d -- src/core/guards.ts src/core/app.ts src/modules/accounts/session-plugin.ts src/modules/manage/guard.ts` e rodar `docker compose -p <projeto> --profile tests run --rm --build tests sh -c 'npx vitest run tests/integration/f00-guards-bypass.test.ts'`; depois descartar o clone e rodar `docker compose -p <projeto> --profile tests down` | o arquivo reprova (dezenas de casos, entre eles `/api/%70artner/events`, `/%61pi/partner/events`, `http://x/api/partner/events` e `/%69nternal/clock`) |
| G7 | `git grep -nE "raw\.url|req\.url|request\.url" -- src` | só `src/core/request-scope.ts` |
| G8 | `./catraca gates; echo $?` | código `0`, `TESTES EXECUTADOS: N` maior que zero e `CICLO DE VIDA: OK` |

## Fora deste contrato
Rotas e respostas de F07; tela de login e validação de `next` (F06). Os demais itens de F00 seguem no [contrato de F00](contrato.md).
