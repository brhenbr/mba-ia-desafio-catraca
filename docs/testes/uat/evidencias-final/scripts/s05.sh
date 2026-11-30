. /home/bruno/avaliacao/uat2-tools/env.sh
export EVFILE="$EVD/passo-05-08.txt"; : > "$EVFILE"
export E1
note "# Passos 5 a 8"
note "## Passo 5"
NEWMAIL="novo$(date +%s)@example.com"
ev post novo /signup --data-urlencode "name=Pessoa Nova" --data-urlencode "email=$NEWMAIL" --data-urlencode "password=senha-forte-123"
ev curl -s -b novo.jar -o /dev/null -w '%{http_code} %{redirect_url}\n' "$WEB/my-tickets"
NONCE=$(get novo /events/$E1 | grep -o '<input[^>]*name="nonce"[^>]*>' | grep -o 'value="[^"]*"' | cut -d'"' -f2); save NONCE "$NONCE"
note "cartao gerado por card 0001 (funcao do roteiro): $(card 0001) ($(card 0001 | tr -d '\n' | wc -c) digitos)"
s=$(mono)
ev post novo /events/$E1/purchase --data-urlencode "cardNumber=$(card 0001)" --data-urlencode "nonce=$NONCE"
T5=$(now); note "T5=$T5"
ev bash -c 'get novo /my-tickets | tid ticket-event; get novo /my-tickets | tid ticket-status; get novo /my-tickets | tid ticket-code'
sleep 5
ev bash -c 'get novo /my-tickets | tid ticket-status'
note "(leitura $(( $(mono)-s )) ms depois do envio da compra)"
C1=$(get novo /my-tickets | tid ticket-code); export C1; save C1 "$C1"
note "C1=$C1"
note "### reenvio do mesmo nonce"
ev postb novo /events/$E1/purchase --data-urlencode "cardNumber=$(card 0001)" --data-urlencode "nonce=$NONCE" > last.txt
note "$(grep -E '^HTTP' last.txt) form-error: $(tid form-error < last.txt) | ingressos em Meus ingressos: $(get novo /my-tickets | tid ticket-status | wc -l)"

note "## Passo 6"
s6=$(mono)
ev apibuy $E1 t2@example.com $(card 0004) | tee last.txt >/dev/null
T6=$(now); note "T6=$T6"; cat last.txt
T2=$(jf ticketId last.txt); C2=$(jf code last.txt); save T2 "$T2"; save C2 "$C2"
ev bash -c 'apiev | jget "j.find(e=>e.id===process.env.E1).availableSeats"'
note "## Passo 7"
note "decorrido desde T6: $(( $(mono)-s6 )) ms (inclui o tempo do passo 6)"
ev apibuy $E1 t3@example.com $(card 0001)
ev bash -c 'get novo /events/$E1 | tid sold-out'
ev bash -c 'get novo /events/$E1 | grep -c "name=\"cardNumber\""'
note "passo 7 concluido a $(( $(mono)-s6 )) ms do envio da compra do passo 6"

note "## Passo 8 (depois de T6 + 45 s)"
sleep 46
note "decorrido desde o passo 6: $(( $(mono)-s6 )) ms"
ev apitk $T2
ev bash -c 'apiev | jget "j.find(e=>e.id===process.env.E1).availableSeats"'
s8=$(mono)
ev apibuy $E1 t3@example.com $(card 0001) > last.txt; cat last.txt
T3=$(jf ticketId last.txt); save T3 "$T3"
sleep 5
ev apitk $T3
note "consulta $(( $(mono)-s8 )) ms depois do envio da compra"
