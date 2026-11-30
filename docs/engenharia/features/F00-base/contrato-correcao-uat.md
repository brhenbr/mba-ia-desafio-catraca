# F00: correções do UAT (UAT-02, UAT-03 e UAT-04): contrato de verificação

Dono: engenheiro (escreve); avaliador (executa). Parte do [contrato da F00](contrato.md), onde estes itens são citados como `UAT-V1` a `UAT-V12` (a seção 0 de lá diz como executar os três na `main`). Basta este contrato, o código do commit, PRD, README, `AGENTS.md` e [contratos.md](../../../arquitetura/software/contratos.md) (§5, §11.1, §12 e §14). A correção entrou na `main` pelo PR #13. Os `git diff` usam o intervalo fixo `8cf61fa 4413319` (a `main` antes da correção e o merge do PR #13), porque a `main` segue adiante; os demais comandos valem no commit avaliado.

## O que muda
| Parte | Comportamento sob avaliação |
|---|---|
| UAT-03 | contratos §11.1: nenhuma resposta 5xx, em página ou JSON, nos dois perfis, traz código, mensagem, consulta, pilha ou dado do erro; `57014` e `55P03` sem tratamento próprio dão 503, o resto 500. O detalhe vai para o log sem dado sensível. As respostas 503 próprias das features, os 4xx e os formatos de erro dos contratos não mudam |
| UAT-04 | contratos §5: a "Seção de exemplo" e a rota dela só existem no perfil de teste. O ponto de extensão não muda |
| UAT-02 | `docs/testes/fluxo-avaliador.md`: `card <final de 4 dígitos>` gera um cartão de 16 dígitos |

Fora do escopo: respostas **4xx** do framework em JSON nas telas (inclusive 400 de URL mal codificada e 414), que seguem como na base.

## Pré-requisitos
Docker (Compose v2), Git, `curl` e `bash`; raiz do repositório, no commit informado. Havendo outros ambientes, exporte `CATRACA_PROJECT`, `CATRACA_PORT`, `CATRACA_GATE_PROJECT` e `CATRACA_GATE_PORT` próprios, passe sempre `-p` ao `docker compose` e rode os gates com `flock /tmp/catraca-gates.lock ./catraca gates`. Os blocos formam **uma sessão contínua de bash**.

## 1. Preparação (modo padrão)
```sh
./catraca reset && ./catraca up
WEB="http://localhost:${CATRACA_PORT:-18080}"; PR="${CATRACA_PROJECT:-catraca}"
KEY=$(sed -n 's/.*"partnerApiKey": *"\([^"]*\)".*/\1/p' config/demo-credentials.json)
D=$(mktemp -d)
dc()    { docker compose -p "$PR" "$@"; }
sql()   { dc exec -T db psql -U catraca -d catraca -X -q -t -A -v ON_ERROR_STOP=1 -c "$1" </dev/null; }
signin(){ curl -s -c "$D/$1.jar" -o /dev/null -w '%{http_code}\n' -H "Origin: $WEB" --data-urlencode "email=$2" --data-urlencode "password=$3" "$WEB/login"; }
signin a organizador.a@catraca.test organizadorA-2026
signin p participante@catraca.test participante-2026
FUT=$(date -u -d '+30 days' +%Y-%m-%dT21:00 2>/dev/null || date -u -v+30d +%Y-%m-%dT21:00)
E=$(curl -s -b "$D/a.jar" -o /dev/null -w '%{redirect_url}' -H "Origin: $WEB" -d name=Porta -d location=Bar -d "startsAt=$FUT" -d capacity=5 -d price=10,00 "$WEB/manage/events/new" | grep -o 'evt_[a-z0-9]*')
curl -s -b "$D/a.jar" -o /dev/null -w '%{http_code}\n' -X POST -H "Origin: $WEB" "$WEB/manage/events/$E/publish"
R=$(curl -s -H "X-Api-Key: $KEY" -H 'Content-Type: application/json' -d '{"buyerEmail":"porta@example.com","cardNumber":"4000000000000001"}' "$WEB/api/partner/events/$E/purchases")
TID=$(echo "$R" | grep -o 'tkt_[a-z0-9]*'); CODE=$(echo "$R" | sed -n 's/.*"code":"\([^"]*\)".*/\1/p')
NONCE=$(curl -s -b "$D/p.jar" "$WEB/events/$E" | sed -n 's/.*name="nonce" value="\([^"]*\)".*/\1/p')
# status, tipo, <h1> ou corpo JSON, e quantas linhas do corpo trazem detalhe do erro
show()  { curl -s -o "$D/body" -w '%{http_code} %{content_type} ' "$@"; case $(head -c1 "$D/body") in '{'|'[') cat "$D/body";; *) grep -o '<h1>[^<]*' "$D/body" | head -1 | tr -d '\n';; esac
          echo " vaza=$(grep -ciE '55P03|57014|42P01|22021|canceling|lock timeout|statement|relation|tickets_fora|select |node_modules|    at |4000000000' "$D/body")"; }
all()   { for u in / /events/$E; do echo -n "$u "; show "$WEB$u"; done
          echo -n "/my-tickets "; show -b "$D/p.jar" "$WEB/my-tickets"
          echo -n "gestão "; show -b "$D/a.jar" "$WEB/manage/events/$E"
          echo -n "api-lista "; show -H "X-Api-Key: $KEY" "$WEB/api/partner/events"
          echo -n "api-ingresso "; show -H "X-Api-Key: $KEY" "$WEB/api/partner/tickets/$TID"; }
echo "E=$E TID=$TID CODE=$CODE NONCE=${NONCE:+ok}"
```
Esperado: `303` três vezes; `E`, `TID`, `CODE` e `NONCE=ok` preenchidos.

## 2. UAT-03
### V1: trava presa além do prazo do banco (reprodução do relatório de UAT)
```sh
sql "BEGIN; LOCK TABLE tickets IN ACCESS EXCLUSIVE MODE; SELECT pg_sleep(120); ROLLBACK" >/dev/null 2>&1 &
until [ "$(sql "SELECT count(*) FROM pg_locks WHERE relation='tickets'::regclass AND mode='AccessExclusiveLock' AND granted")" = 1 ]; do sleep 0.2; done
all
echo -n "check-in "; show -b "$D/a.jar" -H "Origin: $WEB" -d "code=$CODE" "$WEB/manage/events/$E/checkin"; grep -c 'A entrada não foi registrada' "$D/body"
echo -n "compra "; show -b "$D/p.jar" -H "Origin: $WEB" -d cardNumber=4000000000000001 -d "nonce=$NONCE" "$WEB/events/$E/purchase"; grep -c 'Voltar à vitrine' "$D/body"
sql "SELECT count(pg_terminate_backend(pid)) FROM pg_stat_activity WHERE query LIKE '%pg_sleep(120)%' AND pid <> pg_backend_pid()"; wait
all
```
Esperado, com a trava (cada pedido leva de 5 a cerca de 10 s), tudo com `vaza=0`: as quatro telas `503 text/html` com `<h1>Serviço ocupado`; as duas rotas de API `503` com `{"error":"busy"}`; check-in `503` e `1`; compra `503` e `1`. Depois: `1` e os seis pedidos com `200` e `vaza=0`.

### V2: falha que não é de prazo
```sh
sql "ALTER TABLE tickets RENAME TO tickets_fora"; all; sql "ALTER TABLE tickets_fora RENAME TO tickets"
```
Esperado, tudo com `vaza=0`: telas `500 text/html` com `<h1>Erro inesperado`; API `500` com `{"error":"internal_error"}`.

### V3: o detalhe vai para o log, sem dado sensível
```sh
dc logs app > "$D/app.log"
grep -c '"code":"55P03"' "$D/app.log"; grep -c '"code":"42P01"' "$D/app.log"; grep -c '"stack":' "$D/app.log"
grep -cE '"detail"|4000000000000001|porta@example\.com|participante-2026|organizadorA-2026' "$D/app.log"
```
Esperado: três números maiores que 0 e depois `0`. (`responseTime` é um decimal longo e não casa com os padrões da última busca.)

### V4: 4xx e a 404 não mudaram
```sh
show -H "Origin: $WEB" -H 'Content-Type: lixo' -d x "$WEB/logout"; cat "$D/body"; echo
show "$WEB/api/partner/events"; show -H "X-Api-Key: $KEY" "$WEB/api/partner/tickets/tkt_naoexiste0"
show "$WEB/rota-inexistente"; show "$WEB/internal/clock"
```
Esperado: `415` com o JSON padrão do framework (`"code":"FST_ERR_CTP_INVALID_MEDIA_TYPE"`); `401` `{"error":"unauthorized"}`; `404` `{"error":"ticket_not_found"}`; duas vezes `404 text/html` com `<h1>Página não encontrada`.

## 3. UAT-04
### V5: perfil padrão sem seção e sem rota
```sh
curl -s -b "$D/a.jar" "$WEB/manage/events/$E" > "$D/page"
grep -o 'data-section-id="[^"]*"' "$D/page" | cut -d'"' -f2 | tr '\n' ' '; echo; grep -cE 'Seção de exemplo|example-form' "$D/page"
req() { curl -s -i -b "$D/a.jar" "$@" | tr -d '\r' | grep -vi '^date:'; }
for o in "-X GET" "-X POST -H Origin:$WEB" "-X POST"; do
  [ "$(req $o "$WEB/manage/events/$E/example")" = "$(req $o "$WEB/rota-inexistente")" ] && echo "IGUAL $o: $(req $o "$WEB/manage/events/$E/example" | head -1)" || echo "DIFERENTE $o"
done
```
Esperado: `dashboard checkin eventedit`; `0`; três `IGUAL`: `404`, `404` e `403`.

### V6: perfil de teste mantém o modelo
```sh
./catraca up --test
curl -s -b "$D/a.jar" "$WEB/manage/events/$E" | grep -o 'data-section-id="[^"]*"' | cut -d'"' -f2 | tr '\n' ' '; echo
show -b "$D/a.jar" -H "Origin: $WEB" -d note=oi "$WEB/manage/events/$E/example"; grep -c 'data-testid="example-echo">oi<' "$D/body"
```
Esperado: `dashboard checkin eventedit example`; `200 text/html` (o `<h1>` é o nome do evento); `1`.

O ponto de extensão (PRD F05-A08, seção nova sem alterar arquivo existente) continua provado nos testes `f05-sections` (V9).

### V7: byte nulo em `/internal` (perfil de teste, UAT-03)
```sh
T='X-Test-Token: catraca-test-token'; J='Content-Type: application/json'
show -H "$T" -H "$J" -d '{"name":"a\u0000","email":"n@example.com","password":"senha-boa-123"}' "$WEB/internal/accounts/register"
show -H "$T" -H "$J" -d '{"email":"a\u0000@example.com","password":"senha-boa-123"}' "$WEB/internal/accounts/login"
for u in 'gateway/results?ids=%00' gateway/authorizations/%00 audit/event/%00 events/%00; do show -H "$T" "$WEB/internal/$u"; done
show "$WEB/internal/gateway/results?ids=%00"
dc logs app | grep -c '"code":"22021"'; ./catraca up; rm -rf "$D"
```
Esperado: seis vezes `500 application/json` com `{"error":"internal_error"}` e `vaza=0`; sem token, `401`; um número maior que 0.

## 4. UAT-02
### V8: cartões do roteiro
```sh
f=docs/testes/fluxo-avaliador.md
sh -c "$(grep '^card()' $f)
for n in 0001 0002 0003 0004; do card \$n; done"
grep -oE '\b40{6,}[0-9]*\b' $f | awk '{print length($0)}' | sort | uniq -c
git diff 8cf61fa 4413319 -- $f
```
Esperado: `4000000000000001` a `...0004`; na contagem, comprimentos `12` (uma vez, o prefixo dentro de `card()`) e `16`, nenhum outro; o diff muda só a linha de `card()`.

## 5. Código, testes e gates
| Item | O que conferir | Esperado |
|---|---|---|
| V9 | `./catraca gates` e `./catraca gates --full` | código 0, total de testes maior que 0, tetos de 300 e 1500 s (informe a carga). Na saída verbose, aprovados: `src/core/errors.test.ts` (5xx nos dois formatos e perfis, 4xx inalterado, log sem dado), `f00-errors.test.ts` (processo real no perfil padrão com `55P03`, `57014` e `23505`; byte nulo; cartões do roteiro) e `f05-sections.test.ts` |
| V10 | os testes falham sem a correção: em clone descartável do commit avaliado, `git checkout 8cf61fa -- src/core/app.ts src/core/logger.ts src/modules/manage/index.ts docs/testes/fluxo-avaliador.md`; `docker compose -p <projeto> --profile tests run --rm --build tests sh -c "npx vitest run tests/integration/f00-errors.test.ts tests/integration/f05-sections.test.ts"`; depois `docker compose -p <projeto> --profile tests down -v` | reprovam 4 casos: tela com `500` no lugar de `503`, byte nulo, `card()` e a seção no perfil padrão |
| V11 | leitura de `src/core/errors.ts` e `safeError` (`src/core/logger.ts`); `git diff --stat 8cf61fa 4413319 -- src` | conforme §11.1: o tratador não repete nada do erro; o log usa lista do que entra. Em `src`, mudam só `core/` (`app.ts`, `errors.ts`, `errors.test.ts`, `logger.ts`) e `modules/manage/index.ts` |
| V12 | `git diff 8cf61fa 4413319 -- tests` | nos testes antigos, mudam só duas coisas. O último caso de `f05-sections.test.ts`: a base exigia `['example']` no perfil padrão; agora exige nenhuma seção, a rota igual à desconhecida e a gestão em `200`. A busca do cartão no log em `f04-network-privacy.test.ts`: passa por `withoutTimings` (`tests/support/log-timings.ts`, igual à base), que zera só o número de `responseTime`; os testes novos `errors.test.ts` e `f00-errors.test.ts` fazem o mesmo, porque os decimais desse campo podem repetir os dígitos do cartão |
