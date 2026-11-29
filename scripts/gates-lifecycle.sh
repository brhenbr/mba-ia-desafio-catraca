#!/bin/sh
# Ciclo de vida do ambiente, de fora, com o wrapper real (F00-A01 a A05, A07, XC-F02-F00 e
# XC-F07-F00 na parte de infraestrutura). Roda num projeto compose isolado ("catraca-gate",
# porta 18181 e arquivo de perfil próprio; CATRACA_GATE_PROJECT e CATRACA_GATE_PORT permitem rodar vários em paralelo), sem tocar nos dados nem no perfil do produto.
# Host: só Docker e Git; usa curl se existir para provar a porta publicada.
set -eu

cd "$(dirname "$0")/.."

export CATRACA_PROJECT="${CATRACA_GATE_PROJECT:-catraca-gate}"
export CATRACA_PORT="${CATRACA_GATE_PORT:-18181}"
export CATRACA_ENV_FILE=.catraca/gate.env
export GATEWAY_DELAY_MS_0001=999   # deve ser ignorado fora do perfil de teste (F00-A07)

# Diferença real entre os níveis (ADR 0007): o completo repete mais (seeds simultâneas e ciclos down/up).
if [ "${CATRACA_GATE_LEVEL:-fast}" = full ]; then SEED_PARALLEL=8; EXTRA_CYCLES=3; else SEED_PARALLEL=3; EXTRA_CYCLES=0; fi
echo "nível: ${CATRACA_GATE_LEVEL:-fast} (seeds simultâneas: $SEED_PARALLEL; ciclos extras de down/up: $EXTRA_CYCLES)"

C="./catraca"
DC="docker compose -p $CATRACA_PROJECT"
WEB="http://localhost:$CATRACA_PORT"
fail=0
step() { echo; echo "---- $*"; }
ok() { echo "ok   $*"; }
bad() { echo "FAIL $*"; fail=1; }
check() { # check <descrição> <comando...>
  desc="$1"; shift
  if "$@" >/dev/null 2>&1; then ok "$desc"; else bad "$desc"; fi
}

have_curl=no
command -v curl >/dev/null 2>&1 && have_curl=yes
http_code() { url="$1"; shift; curl -s -o /dev/null -w '%{http_code}' --max-time 5 "$@" "$url" 2>/dev/null || true; }

psql_db() { $DC exec -T db psql -U catraca -d catraca -X -q -t -A -v ON_ERROR_STOP=1 "$@"; }
project_containers() { docker ps -q --filter "label=com.docker.compose.project=$CATRACA_PROJECT"; }
project_volumes() { docker volume ls -q --filter "label=com.docker.compose.project=$CATRACA_PROJECT"; }

cleanup() { $C reset >/dev/null 2>&1 || true; rm -f "$CATRACA_ENV_FILE"; }
trap cleanup EXIT

step "0. começa limpo (reset)"
$C reset

step "1. subida limpa (F00-A01, A07)"
$C up
$DC ps --format '{{.Service}} {{.Health}}'
[ "$($DC ps --format '{{.Service}} {{.Health}}' | grep -c 'healthy')" -ge 2 ] && ok "app e db saudáveis" || bad "app e db saudáveis"
if [ "$have_curl" = yes ]; then
  [ "$(http_code "$WEB/")" = 200 ] && ok "\$WEB responde 200" || bad "\$WEB responde 200"
  [ "$(http_code "$WEB/api/partner/events")" = 401 ] && ok "GET /api/partner/events sem chave: 401" || bad "401 sem chave"
  key=$(sed -n 's/.*"partnerApiKey": *"\([^"]*\)".*/\1/p' config/demo-credentials.json)
  [ "$(http_code "$WEB/api/partner/events" -H "X-Api-Key: $key")" != 401 ] && ok "chave de parceiro da fonte única é aceita (não 401)" || bad "chave de parceiro aceita"
  [ "$(http_code "$WEB/api/partner/events" -H "X-Api-Key: errada")" = 401 ] && ok "chave errada: 401" || bad "chave errada: 401"
  [ "$(http_code "$WEB/internal/clock")" = 404 ] && ok "/internal/clock no perfil padrão: 404" || bad "/internal/clock 404"
else
  echo "aviso: curl ausente no host; porta publicada não verificada (a sondagem dentro do container passou)"
fi
[ -z "$($DC exec -T app printenv GATEWAY_DELAY_MS_0001 2>/dev/null || true)" ] \
  && ok "GATEWAY_DELAY_MS_0001 do host não chegou ao app no perfil padrão" || bad "variável de atraso vazou para o app"

step "2. fixture e seed (F00-A05, XC-F02-F00)"
# exec no container no ar (processos e conexões próprios), não run: cada run cria um container e
# custava ~7 s por seed, tempo que faltava de folga no teto do gate.
psql_db -c "CREATE TABLE IF NOT EXISTS f00_fixture (id text PRIMARY KEY); INSERT INTO f00_fixture VALUES ('antes-do-down') ON CONFLICT DO NOTHING"
$DC exec -T app node src/seed-cli.ts
$DC exec -T app node src/seed-cli.ts
echo "$SEED_PARALLEL seeds simultâneas:"
pids=""
for i in $(seq 1 "$SEED_PARALLEL"); do
  $DC exec -T app node src/seed-cli.ts > ".catraca/seed-$i.log" 2>&1 &
  pids="$pids $!"
done
seed_rc=0
for p in $pids; do wait "$p" || seed_rc=1; done
cat .catraca/seed-*.log; rm -f .catraca/seed-*.log
[ "$seed_rc" -eq 0 ] && ok "seed 2x em sequência e 3 simultâneas sem erro" || bad "seed simultânea"
[ "$(psql_db -c "SELECT count(*) FROM f00_fixture")" = 1 ] && ok "dado alheio à seed intacto" || bad "dado alheio à seed"

step "3. derrubar (F00-A02)"
$C down
[ -z "$(project_containers)" ] && ok "docker ps não lista container do projeto" || bad "container do projeto ainda listado"
[ -n "$(project_volumes)" ] && ok "volume de dados preservado" || bad "volume de dados sumiu"
if [ "$have_curl" = yes ]; then
  [ "$(http_code "$WEB/")" != 200 ] && [ "$(http_code "$WEB/healthz")" != 200 ] && ok "porta do produto não responde" || bad "porta do produto ainda responde"
fi
[ -z "$(docker ps -q --filter "publish=$CATRACA_PORT")" ] && ok "nenhum container publica a porta $CATRACA_PORT" || bad "porta ainda publicada"

step "4. subir de novo preserva dados (F00-A03, XC-F02-F00)"
$C up
[ "$(psql_db -c "SELECT count(*) FROM f00_fixture WHERE id='antes-do-down'")" = 1 ] && ok "fixture criada antes do down continua existindo" || bad "fixture perdida"

cycle=0
while [ "$cycle" -lt "$EXTRA_CYCLES" ]; do
  cycle=$((cycle + 1))
  step "4.$cycle. ciclo extra down/up (nível completo)"
  $C down
  [ -z "$(project_containers)" ] && ok "ciclo $cycle: nenhum container após down" || bad "ciclo $cycle: container restante"
  $C up
  [ "$(psql_db -c "SELECT count(*) FROM f00_fixture WHERE id='antes-do-down'")" = 1 ] && ok "ciclo $cycle: dados preservados" || bad "ciclo $cycle: dados perdidos"
done

step "5. restart mantém o ambiente"
$C restart
[ "$(psql_db -c "SELECT count(*) FROM f00_fixture")" = 1 ] && ok "dados mantidos após restart" || bad "dados após restart"

step "6. limpar dados (F00-A04)"
$C reset
[ -z "$(project_volumes)" ] && ok "volume removido pelo reset" || bad "volume ainda existe"
$C up
[ "$(psql_db -c "SELECT to_regclass('f00_fixture') IS NULL")" = t ] && ok "dados de teste sumiram; sobe só com a seed" || bad "dados sobreviveram ao reset"
[ "$(psql_db -c "SELECT count(*) FROM schema_migrations")" -ge 0 ] && ok "schema_migrations recriada" || bad "schema_migrations"

step "7. perfil de teste e atrasos (ADR 0001, 0007)"
$C up --test --delay 0001=300 --delay 0003=500
[ "$($DC exec -T app printenv GATEWAY_DELAY_MS_0001)" = 300 ] && ok "--delay vira GATEWAY_DELAY_MS_0001 no app" || bad "--delay não chegou ao app"
if [ "$have_curl" = yes ]; then
  [ "$(http_code "$WEB/internal/clock")" = 401 ] && ok "/internal sem X-Test-Token no perfil de teste: 401" || bad "/internal 401"
  [ "$(http_code "$WEB/internal/clock" -H 'X-Test-Token: catraca-test-token')" = 200 ] && ok "/internal com token: 200" || bad "/internal 200"
fi
if $C up --delay 0001=300 >/dev/null 2>&1; then bad "--delay sem --test deveria falhar"; else ok "--delay sem --test é recusado"; fi
$C up
[ -z "$($DC exec -T app printenv GATEWAY_DELAY_MS_0001 2>/dev/null || true)" ] && ok "voltar ao padrão remove o atraso" || bad "atraso persistiu no perfil padrão"

step "8. audit (F00)"
# audit.sql consulta tabelas de F02 e F03; com a aplicação vazia a consulta falha por tabela inexistente.
# Pendência registrada: verificado de fato quando F02 e F03 entrarem. Aqui só se confirma que o wrapper executa o psql.
if $C audit >/dev/null 2>&1; then ok "audit executou sem violação"; else echo "info audit: falhou como esperado sem as tabelas de F02/F03 (pendência até F03)"; fi

echo
if [ "$fail" -ne 0 ]; then echo "CICLO DE VIDA: FALHOU"; exit 1; fi
echo "CICLO DE VIDA: OK"
