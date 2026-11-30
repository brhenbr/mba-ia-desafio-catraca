. /home/bruno/avaliacao/uat2-tools/env.sh
export EVFILE="$EVD/passo-09-11.txt"; : > "$EVFILE"
export E1 C1 C2 T3
note "# Passos 9 a 11"
note "## Passo 9"
ev postb org-a /manage/events/$E1/eventedit --data-urlencode "capacity=1" > last.txt; note "$(grep -E '^HTTP' last.txt) form-error: $(tid form-error < last.txt)"
ev bash -c 'get org-a /manage/events/$E1 | grep -o "name=\"capacity\"[^>]*>"'
ev post org-a /manage/events/$E1/eventedit --data-urlencode "price=150,00" --data-urlencode "capacity=3"
ev bash -c 'apiev | jget "j.find(e=>e.id===process.env.E1)"'
ev apibuy $E1 t4@example.com $(card 0001) > last.txt; cat last.txt
T4=$(jf ticketId last.txt); save T4 "$T4"
sleep 5
ev apitk $T4
ev panel $E1
ev catraca audit $E1

note "## Complemento do passo 5: tempo ate a confirmacao de C1, pelos carimbos do banco (SQL somente leitura)"
ev bash -c 'cd "$REPO" && docker compose -p catraca-uat exec -T db psql -U catraca -d catraca -X -c "select code, status, round(extract(epoch from (status_changed_at - created_at))::numeric,3) as segundos from tickets order by created_at" </dev/null'

note "## Passo 10"
for c in "$C1" "$C1" "$C2" ZZZZZZZZ; do
  ev postb org-a /manage/events/$E1/checkin --data-urlencode code=$c > last.txt
  note "code=$c -> $(grep -E '^HTTP' last.txt) checkin-message: $(tid checkin-message < last.txt)"
done
ev bash -c 'get org-a /manage/events/$E1 | tid dashboard-checkins; get org-a /manage/events/$E1 | tid dashboard-confirmed'
note "ticketId de C1: Meus ingressos nao mostra o id; obtido por SQL somente leitura"
TC1=$(cd "$REPO" && docker compose -p catraca-uat exec -T db psql -U catraca -d catraca -X -t -A -c "select id from tickets where code='$C1'" </dev/null); save TC1 "$TC1"
ev apitk $TC1
ADDR="$WEB/manage/events/$E1"; export ADDR; note "$ADDR"

note "## Passo 11"
ev bash -c 'get org-b /manage | txt | grep -c "E1 jazz"'
ev curl -s -b org-b.jar -w '\nHTTP %{http_code}\n' "$ADDR" > b-e1.txt; cat b-e1.txt
note "ocorrencias de dados de E1 no corpo para B: $(sed '/^## /d' b-e1.txt | sed "s/$E1/ID/g" | grep -cE "E1 jazz|$C1|dashboard-|ticket")"
ev curl -s -b part.jar -w '\nHTTP %{http_code}\n' "$ADDR" > part-e1.txt; note "participante: $(grep -E '^HTTP' part-e1.txt)"
ev curl -s -i "$ADDR" > vis.txt; grep -iE '^(HTTP|location)' vis.txt
ev curl -s -b org-b.jar -w '\nHTTP %{http_code}\n' "$WEB/manage/events/evt_inexistente" > b-inex.txt
ev bash -c 'diff <(sed "/^## /d;s/$E1/ID/g" b-e1.txt) <(sed "/^## /d;s/evt_inexistente/ID/g" b-inex.txt) && echo "B: sem diferenca"; diff <(sed "/^## /d;s/$E1/ID/g" part-e1.txt) <(sed "/^## /d;s/evt_inexistente/ID/g" b-inex.txt) && echo "participante: sem diferenca"'
note "envio direto de B (cancelar E1):"
ev post org-b /manage/events/$E1/cancel
ev bash -c 'apiev | jget "j.some(e=>e.id===process.env.E1)"'
E2=$(mkevent org-b "E2 rock" Palco "$(future 30)" 1 "20,00"); save E2 "$E2"
ev post org-b /manage/events/$E2/publish
ev apibuy $E2 t8@example.com $(card 0001) > last.txt; cat last.txt
C3=$(jf code last.txt); save C3 "$C3"
sleep 5
ev apitk $(jf ticketId last.txt)
ev postb org-a /manage/events/$E1/checkin --data-urlencode code=$C3 > last.txt
note "C3 em E1 -> $(grep -E '^HTTP' last.txt) checkin-message: $(tid checkin-message < last.txt)"
