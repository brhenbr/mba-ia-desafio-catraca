. /home/bruno/avaliacao/uat2-tools/env.sh
export EVFILE="$EVD/uat-01-04.txt"; : > "$EVFILE"
export E1
cd "$REPO" || exit 1
dc()  { docker compose -p catraca-uat "$@"; }
sql() { dc exec -T db psql -U catraca -d catraca -X -q -t -A -v ON_ERROR_STOP=1 -c "$1" </dev/null; }
show(){ curl -s -o "$RUN/body" -w '%{http_code} %{content_type} %{time_total}s ' "$@"; case $(head -c1 "$RUN/body") in '{'|'[') cat "$RUN/body";; *) grep -o '<h1>[^<]*' "$RUN/body" | head -1 | tr -d '\n';; esac
        echo " vaza=$(grep -ciE '55P03|57014|42P01|22021|canceling|lock timeout|statement|relation|tickets_fora|select |node_modules|    at |4000000000' "$RUN/body")"; }

note "# UAT-01: README"
note "## trechos desatualizados apontados no UAT (esperado 0)"
ev grep -ciE 'ainda não tem telas|ainda pendente|^Pendente|fluxo do avaliador.*pendente' README.md
note "## itens que faltavam"
ev grep -noE 'docs/governanca/estado\.json|pull/(2|3|5|7|9|10|12)\)|X-Test-Token: catraca-test-token|### Perfil de teste|`/signup` e `/login`|`/manage` e `/manage/events/new`' README.md

note "# UAT-02: card() do roteiro, como escrito"
ev grep '^card()' docs/testes/fluxo-avaliador.md
ev bash -c 'for n in 0001 0002 0003 0004; do c=$(card $n); echo "$c (${#c} digitos)"; done'

note "# UAT-04: secao de exemplo, perfil padrao"
login org-a "$A_EMAIL" "$A_PASS" >/dev/null
cd "$RUN" || exit 1
login org-a "$A_EMAIL" "$A_PASS" >/dev/null; login part "$P_EMAIL" "$P_PASS" >/dev/null
get org-a /manage/events/$E1 > page.html
note "secoes: $(grep -o 'data-section-id="[^"]*"' page.html | cut -d'"' -f2 | tr '\n' ' ')| ocorrencias de 'Seção de exemplo' ou example-form: $(grep -cE 'Seção de exemplo|example-form' page.html)"
req() { curl -s -i -b org-a.jar "$@" | tr -d '\r' | grep -vi '^date:'; }
for o in "-X GET" "-X POST -H Origin:$WEB"; do
  if [ "$(req $o "$WEB/manage/events/$E1/example")" = "$(req $o "$WEB/rota-inexistente")" ]; then note "rota example igual a desconhecida ($o): $(req $o "$WEB/manage/events/$E1/example" | head -1)"; else note "DIFERENTE ($o)"; fi
done

note "# UAT-03 (c): trava na tabela tickets alem do prazo do banco, perfil padrao"
E=$(mkevent org-a Porta Bar "$(future 30)" 5 "10,00"); post org-a /manage/events/$E/publish >/dev/null
R=$(apibuy $E porta@example.com $(card 0001)); TID=$(echo "$R" | grep -o 'tkt_[a-z0-9]*'); CODE=$(echo "$R" | sed -n 's/.*"code":"\([^"]*\)".*/\1/p')
NONCE=$(get part /events/$E | sed -n 's/.*name="nonce" value="\([^"]*\)".*/\1/p')
all() { for u in / /events/$E; do echo -n "$u "; show "$WEB$u"; done
        echo -n "/my-tickets "; show -b part.jar "$WEB/my-tickets"
        echo -n "gestao "; show -b org-a.jar "$WEB/manage/events/$E"
        echo -n "api-lista "; show -H "X-Api-Key: $KEY" "$WEB/api/partner/events"
        echo -n "api-ingresso "; show -H "X-Api-Key: $KEY" "$WEB/api/partner/tickets/$TID"; }
sql "BEGIN; LOCK TABLE tickets IN ACCESS EXCLUSIVE MODE; SELECT pg_sleep(120); ROLLBACK" >/dev/null 2>&1 &
until [ "$(sql "SELECT count(*) FROM pg_locks WHERE relation='tickets'::regclass AND mode='AccessExclusiveLock' AND granted")" = 1 ]; do sleep 0.2; done
note "## com a trava"
all > all.txt; note "$(cat all.txt)"
note "check-in $(show -b org-a.jar -H "Origin: $WEB" -d "code=$CODE" "$WEB/manage/events/$E/checkin")"
note "compra $(show -b part.jar -H "Origin: $WEB" -d cardNumber=$(card 0001) -d "nonce=$NONCE" "$WEB/events/$E/purchase")"
note "trava encerrada: $(sql "SELECT count(pg_terminate_backend(pid)) FROM pg_stat_activity WHERE query LIKE '%pg_sleep(120)%' AND pid <> pg_backend_pid()")"; wait
note "## depois de soltar a trava"
all > all.txt; note "$(cat all.txt)"
note "## falha que nao e de prazo (tabela renomeada e restaurada no ambiente catraca-uat)"
sql "ALTER TABLE tickets RENAME TO tickets_fora"; all > all.txt; sql "ALTER TABLE tickets_fora RENAME TO tickets"; note "$(cat all.txt)"
note "## depois de restaurar"
all > all.txt; note "$(cat all.txt)"
note "## log do app: codigos registrados e linhas com cartao, e-mail do comprador ou senha"
dc logs app > app.log 2>&1
note "55P03: $(grep -c '"code":"55P03"' app.log) | 42P01: $(grep -c '"code":"42P01"' app.log) | dado sensivel: $(grep -v '"responseTime"' app.log | grep -cE '"detail"|4000000000000001|porta@example\.com|participante-2026|organizadorA-2026') | linhas com responseTime que trazem esses textos fora do campo: $(sed 's/"responseTime":[0-9.]*//' app.log | grep -cE '"detail"|4000000000000001|porta@example\.com|participante-2026|organizadorA-2026')"

note "# UAT-03 (a) e (e) e UAT-04: perfil de teste"
catraca up --test > up.txt 2>&1; note "$(grep -E 'sondagem|Catraca no ar' up.txt)"
login org-a "$A_EMAIL" "$A_PASS" >/dev/null
note "secoes no perfil de teste: $(get org-a /manage/events/$E1 | grep -o 'data-section-id="[^"]*"' | cut -d'"' -f2 | tr '\n' ' ')"
T='X-Test-Token: catraca-test-token'; J='Content-Type: application/json'
note "register com byte nulo: $(show -H "$T" -H "$J" -d '{"name":"a\u0000","email":"n@example.com","password":"senha-boa-123"}' "$WEB/internal/accounts/register")"
note "login com byte nulo: $(show -H "$T" -H "$J" -d '{"email":"a\u0000@example.com","password":"senha-boa-123"}' "$WEB/internal/accounts/login")"
for u in 'gateway/results?ids=%00' gateway/authorizations/%00 audit/event/%00 events/%00; do note "$u: $(show -H "$T" "$WEB/internal/$u")"; done
note "sem token: $(show "$WEB/internal/gateway/results?ids=%00")"
note "22021 no log: $(dc logs app 2>&1 | grep -c '"code":"22021"')"
note "## volta ao modo padrao"
catraca up > up.txt 2>&1; note "$(grep -E 'sondagem|Catraca no ar' up.txt)"
ev catraca audit
