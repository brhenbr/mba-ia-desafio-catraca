. /home/bruno/avaliacao/uat2-tools/env.sh
export EVFILE="$EVD/passo-01.txt"; : > "$EVFILE"; rm -f "$RUN/vars.sh"
note "# Passo 1. Clone limpo do GitHub; projeto compose catraca-uat, porta 18300"
ev git -C "$REPO" log -1 --format='%H %ad %s' --date=iso
ev git -C "$REPO" status --short --branch
ev bash -c 'env | grep -E "^(CATRACA|GATEWAY)" | sort'
ev uptime
ev catraca reset
s=$(mono); ev catraca up; note "duracao do up: $(( $(mono)-s )) ms"
ev curl -s -o /dev/null -w '%{http_code}\n' "$WEB/"
ev curl -s -w '\nHTTP %{http_code}\n' "$API/api/partner/events"
curl -s -i "$WEB/internal/clock" > interno.txt; curl -s -i "$WEB/rota-inexistente" > inexistente.txt
ev bash -c 'head -1 interno.txt; diff <(grep -iv "^date:" interno.txt) <(grep -iv "^date:" inexistente.txt) && echo "sem diferenca"'
ev curl -s -o /dev/null -w '%{http_code}\n' -H 'X-Test-Token: catraca-test-token' "$WEB/internal/clock"
ev login org-a "$A_EMAIL" "$A_PASS"; ev login org-b "$B_EMAIL" "$B_PASS"; ev login part "$P_EMAIL" "$P_PASS"
ev bash -c 'cd "$REPO" && docker compose -p catraca-uat exec -T db psql -U catraca -d catraca -X -c "\dt *.*" </dev/null | grep -vE "pg_catalog|information_schema"'
ev catraca audit
