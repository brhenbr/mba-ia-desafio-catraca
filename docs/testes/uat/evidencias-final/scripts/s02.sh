. /home/bruno/avaliacao/uat2-tools/env.sh
export EVFILE="$EVD/passo-01.txt"
note "## contas existentes depois da seed (SQL somente leitura)"
ev bash -c 'cd "$REPO" && docker compose -p catraca-uat exec -T db psql -U catraca -d catraca -X -c "select role, count(*) from users group by role order by role" </dev/null'

export EVFILE="$EVD/passo-02-04.txt"; : > "$EVFILE"
note "# Passos 2 a 4"
D1=$(future 30)
note "## Passo 2"
E1=$(mkevent org-a "E1 jazz" "Porão" "$D1" 2 "100,00"); export E1; save E1 "$E1"; note "E1=$E1"
ev bash -c 'get org-a /manage/events/$E1 | tid event-state'
ev bash -c 'curl -s "$WEB/" | sed "s/<[^>]*>/ /g" | grep -c "E1 jazz"'
ev bash -c 'apiev'
note "## Passo 3"
DONTEM=$(node -e 'const d=new Date(Date.now()-86400000);console.log(d.toISOString().slice(0,16))')
ev postb org-a /manage/events/new --data-urlencode "name=Passado" --data-urlencode "location=X" --data-urlencode "startsAt=$DONTEM" --data-urlencode "capacity=2" --data-urlencode "price=10,00" > last.txt
grep -E '^HTTP' last.txt; note "form-error: $(tid form-error < last.txt)"
ev bash -c 'get org-a /manage | txt | grep -c Passado'
note "## Passo 4"
ev post org-a /manage/events/$E1/publish
ev bash -c 'get org-a /manage/events/$E1 | tid event-state'
ev bash -c 'apiev | jget "j.filter(e=>e.id===process.env.E1)"'
ev bash -c 'curl -s "$WEB/" | txt | grep -o "E1 jazz"'
