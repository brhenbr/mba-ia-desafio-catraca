. /home/bruno/avaliacao/uat2-tools/env.sh
export EVFILE="$EVD/passo-12-14.txt"; : > "$EVFILE"
export E1
note "# Passos 12 a 14"
note "## Passo 12"
E3=$(mkevent org-a E3 Bar "$(future 30)" 5 "50,00"); export E3; save E3 "$E3"; note "E3=$E3"
ev post org-a /manage/events/$E3/publish
get org-a /manage/events/$E3 | tid event-state > pagina-e3-aberta.txt; note "pagina aberta: $(cat pagina-e3-aberta.txt)"
s=$(mono)
ev timed $E3 t5@example.com $(card 0003) > last.txt; cat last.txt
T5=$(jf ticketId last.txt); T5T=$(now); save T5 "$T5"; note "T5T=$T5T"
ev timed $E3 t6@example.com $(card 0001) > last.txt; cat last.txt
T6B=$(jf ticketId last.txt); C6=$(jf code last.txt); export C6; save T6B "$T6B"; save C6 "$C6"
sleep 5
ev apitk $T6B
ev post org-a /manage/events/$E3/cancel
C0=$(now); c0m=$(mono); note "C0=$C0 (cancelamento respondido $(( c0m - s )) ms depois do envio da compra lenta)"

note "## Passo 13"
ev apitk $T6B > a.txt; cat a.txt; note "primeira leitura refunded: $(( $(mono)-c0m )) ms apos C0"
ev apitk $T5 > a.txt; cat a.txt; note "primeira leitura cancelled: $(( $(mono)-c0m )) ms apos C0"
ev bash -c 'apiev | jget "j.some(e=>e.id===process.env.E3)"'
ev bash -c 'curl -s "$WEB/" | txt | grep -c "E3"'
ev apibuy $E3 t7@example.com $(card 0001)
ev bash -c 'get org-a /manage/events/$E3 | tid event-state'
ev postb org-a /manage/events/$E3/eventedit --data-urlencode "name=Alterado" > last.txt; note "$(grep -E '^HTTP' last.txt) form-error: $(tid form-error < last.txt)"
ev bash -c 'get org-a /manage/events/$E3 | grep -o "name=\"name\"[^>]*>"; get org-a /manage/events/$E3 | grep -o "<h1>[^<]*"'

note "## Passo 14 (depois de T5T + 45 s)"
sleep 46
note "decorrido desde a compra lenta: $(( $(mono)-s )) ms"
ev apitk $T5
ev apitk $T6B
ev postb org-a /manage/events/$E3/checkin --data-urlencode code=$C6 > last.txt; note "$(grep -E '^HTTP' last.txt) checkin-message: $(tid checkin-message < last.txt)"
ev panel $E3
ev catraca audit $E3
