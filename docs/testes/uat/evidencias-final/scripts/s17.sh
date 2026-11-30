. /home/bruno/avaliacao/uat2-tools/env.sh
export EVFILE="$EVD/passo-17.txt"; : > "$EVFILE"
export E1
note "# Passo 17: restart, down, up (os gates estao em passo-17-gates.txt)"
ev bash -c 'cd "$REPO" && docker compose -p catraca-uat exec -T db psql -U catraca -d catraca -X -c "select role, count(*) from users group by role order by role" </dev/null'
ev catraca restart
ev bash -c 'apiev | jget "j.some(e=>e.id===process.env.E1)"'
ev catraca down
ev docker ps --format '{{.Names}} {{.Status}}'
ev bash -c 'echo "containers de projetos catraca-uat*: $(docker ps -a --format "{{.Names}}" | grep -c "^catraca-uat")"'
ev curl -s -m 3 -o /dev/null -w '%{http_code}\n' "$WEB/"
ev curl -s -m 3 -o /dev/null -w '%{http_code}\n' "$API/api/partner/events"
ev catraca up > up.txt; grep -E 'sondagem|Catraca no ar' up.txt
ev curl -s -o /dev/null -w '%{http_code}\n' "$WEB/"
ev login org-a "$A_EMAIL" "$A_PASS"; ev login org-b "$B_EMAIL" "$B_PASS"; ev login part "$P_EMAIL" "$P_PASS"
ev bash -c 'apiev | jget "j.some(e=>e.id===process.env.E1)"'
ev bash -c 'cd "$REPO" && docker compose -p catraca-uat exec -T db psql -U catraca -d catraca -X -c "select role, count(*) from users group by role order by role" </dev/null'
