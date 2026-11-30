. /home/bruno/avaliacao/uat2-tools/env.sh
note_to() { export EVFILE="$EVD/$1"; : > "$EVFILE"; }
burst() {
  seq 30 | xargs -P 30 -I{} curl -s -o /dev/null -w "%{http_code}\n" \
    -X POST "$API/api/partner/events/$1/purchases" -H "X-Api-Key: $KEY" -H "Content-Type: application/json" \
    -d "{\"buyerEmail\":\"carga{}@example.com\",\"cardNumber\":\"4000000000000001\"}" | sort | uniq -c
}
export -f burst
login org-a "$A_EMAIL" "$A_PASS" >/dev/null; login part "$P_EMAIL" "$P_PASS" >/dev/null

# round <label> <capacity>: new event, burst as written in the script, panel, sold-out, audit
round() {
  cap=$2
  EID=$(mkevent org-a "$1" Sala "$(future 30)" "$cap" "10,00"); export EID
  post org-a /manage/events/$EID/publish >/dev/null
  note "### $1 evento=$EID lotacao=$cap carga=$(cut -d' ' -f1-3 /proc/loadavg)"
  ev burst $EID > burst.txt; cat burst.txt
  codes=$(sed -n 's/^ *\([0-9]*\) \([0-9]\{3\}\)$/\1x\2/p' burst.txt | tr '\n' ' ')
  sleep 10
  ev bash -c 'get org-a /manage/events/$EID | tid dashboard-confirmed; get org-a /manage/events/$EID | tid dashboard-seats' > panel.txt; cat panel.txt
  conf=$(get org-a /manage/events/$EID | tid dashboard-confirmed); sv=$(get org-a /manage/events/$EID | tid dashboard-seats)
  so=$(get part /events/$EID | tid sold-out)
  seats=$(apiev | jget "j.find(e=>e.id===process.env.EID).availableSeats")
  note "sold-out (participante): $so"
  ev catraca audit $EID > audit.txt; cat audit.txt
  arc=$(grep -c 'AUDITORIA OK' audit.txt)
  echo "$1 | $EID | lotacao $cap | $codes| confirmados $conf | vagas painel $sv | vagas API $seats | $so | audit OK=$arc" >> summary.txt
}

note_to passo-15.txt; : > summary.txt
note "# Passo 15: rajada de 30 compras; E4 e E5 e mais 3 eventos novos"
for n in E4 E5 E6 E7 E8; do round $n 5; done
note "## Resumo"; while read -r l; do note "$l"; done < summary.txt

note_to rajada-ultima-vaga.txt; : > summary.txt
note "# Rajada na ultima vaga: lotacao 1, 30 compras simultaneas, 10 eventos novos"
for i in $(seq 1 10); do round "UV$i" 1; done
note "## Contagem direta por SQL (somente leitura) nos eventos de lotacao 1"
ev bash -c 'cd "$REPO" && docker compose -p catraca-uat exec -T db psql -U catraca -d catraca -X -c "select e.name, e.capacity, count(*) filter (where t.status in (\$\$pending\$\$,\$\$confirmed\$\$)) as ocupadas, count(*) as ingressos from events e join tickets t on t.event_id=e.id where e.name like \$\$UV%\$\$ group by e.id, e.name, e.capacity order by e.created_at" </dev/null'
note "## Auditoria global ao fim"
ev catraca audit
note "## Logs do app desde a subida: respostas 5xx, deadlock ou lock timeout"
ev bash -c 'cd "$REPO" && docker compose -p catraca-uat logs app 2>&1 | grep -ciE "\"statusCode\":5|deadlock|lock timeout|55P03|57014"'
note "## Resumo"; while read -r l; do note "$l"; done < summary.txt

note_to passo-16.txt
note "# Passo 16"
export E1
for r in "GET /api/partner/events" "GET /api/partner/tickets/tkt_x" "POST /api/partner/events/$E1/purchases"; do
  ev curl -s -X "${r% *}" -w '\nHTTP %{http_code}\n' "$API${r#* }"
  ev curl -s -X "${r% *}" -H "X-Api-Key: errada" -w '\nHTTP %{http_code}\n' "$API${r#* }"
done
ev apibuy $E1 a@example.com 123
ev apitk tkt_inexistente
note "## Precedencia (F07-A09)"
E4=$(sed -n 's/^E4 | \(evt_[a-z0-9]*\).*/\1/p' <(grep -h '^E4 |' "$EVD/passo-15.txt"))
note "evento lotado (E4)=$E4"
note "chave valida, corpo invalido, evento inexistente (esperado 422)"; ev apibuy evt_inexistente a@example.com 123
note "chave valida, corpo valido, evento inexistente (esperado 404)"; ev apibuy evt_inexistente a@example.com $(card 0001)
note "chave valida, corpo valido, evento lotado (esperado 409)"; ev apibuy $E4 a@example.com $(card 0001)
note "corpo invalido com chave errada (esperado 401)"
ev curl -s -w '\nHTTP %{http_code}\n' -X POST "$API/api/partner/events/$E1/purchases" -H "X-Api-Key: errada" -H "Content-Type: application/json" -d '{"cardNumber":"123"}'
