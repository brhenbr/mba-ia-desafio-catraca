. /home/bruno/avaliacao/uat-tools/env.sh
export EVFILE="$EVD/rajada.txt"
login org-a "$A_EMAIL" "$A_PASS" >/dev/null
q() { docker compose -p catraca-uat exec -T db psql -U catraca -d catraca -At -c "$1"; }
note "## variação 1: lotação 1, 30 compras, 5 eventos novos (último lugar)"
for i in 1 2 3 4 5; do
  E=$(mkevent org-a "U$i-$(date +%s)" Sala "$(future 30)" 1 "10,00"); post org-a /manage/events/$E/publish >/dev/null
  c=$(seq 30 | xargs -P 30 -I{} curl -s -o /dev/null -w "%{http_code}\n" -X POST "$API/api/partner/events/$E/purchases" -H "X-Api-Key: $KEY" -H "Content-Type: application/json" -d "{\"buyerEmail\":\"u{}-$i@example.com\",\"cardNumber\":\"4000000000000001\"}" | sort | uniq -c | tr -s ' \n' ' ')
  note "evento=$E codigos=[$c] ocupadas_sql=$(cd $REPO && q "select count(*) from tickets where event_id='$E' and status in ('pending','confirmed')")"
done
note "## variação 2: última vaga com canais misturados (10 participantes na vitrine + 20 de parceiro), lotação 2 com 1 já vendida, 4 eventos"
for u in $(seq 10); do rm -f m$u.jar; post m$u /signup --data-urlencode "name=m$u" --data-urlencode "email=mix$u-$(date +%s)@example.com" --data-urlencode "password=senha-forte-123" >/dev/null; done
for i in 1 2 3 4; do
  E=$(mkevent org-a "M$i-$(date +%s)" Sala "$(future 30)" 2 "10,00"); post org-a /manage/events/$E/publish >/dev/null
  apibuy $E first@example.com $(card 0001) >/dev/null
  : > mix-v.sh; : > mix-p.sh
  for u in $(seq 10); do N=$(get m$u /events/$E | grep -o 'name="nonce" value="[^"]*"' | cut -d'"' -f4); echo "bash /home/bruno/avaliacao/uat-tools/vit.sh m$u.jar $WEB/events/$E/purchase $N" >> mix-v.sh; done
  for u in $(seq 20); do echo "curl -s -o /dev/null -w 'parceiro:%{http_code}\n' -X POST $API/api/partner/events/$E/purchases -H 'X-Api-Key: $KEY' -H 'Content-Type: application/json' -d '{\"buyerEmail\":\"mx$u@example.com\",\"cardNumber\":\"4000000000000001\"}'" >> mix-p.sh; done
  # odd rounds: storefront requests are dispatched first; even rounds: shuffled
  if [ $((i % 2)) = 1 ]; then cat mix-v.sh mix-p.sh > mix.sh; else cat mix-v.sh mix-p.sh | shuf > mix.sh; fi
  c=$(tr '\n' '\0' < mix.sh | xargs -0 -P 30 -I{} sh -c '{}' | sort | uniq -c | tr -s ' \n' ' ')
  note "evento=$E resultados=[$c] ocupadas_sql=$(cd $REPO && q "select count(*) from tickets where event_id='$E' and status in ('pending','confirmed')") (esperado 2; exatamente um sucesso entre os dois canais)"
done
note "## variação 3: invariante amostrado durante 50 compras com cartão 0002 em lotação 5"
E=$(mkevent org-a "S-$(date +%s)" Sala "$(future 30)" 5 "10,00"); post org-a /manage/events/$E/publish >/dev/null
printf "select count(*) from tickets where event_id='%s' and status in ('pending','confirmed') \\\\watch i=0.1 c=70\n" "$E" | (cd $REPO && docker compose -p catraca-uat exec -T db psql -U catraca -d catraca -At) > samples.txt 2>&1 &
SP=$!
node -e "setTimeout(()=>{},800)"
c=$(seq 50 | xargs -P 50 -I{} curl -s -o /dev/null -w "%{http_code}\n" -X POST "$API/api/partner/events/$E/purchases" -H "X-Api-Key: $KEY" -H "Content-Type: application/json" -d "{\"buyerEmail\":\"s{}@example.com\",\"cardNumber\":\"4000000000000002\"}" | sort | uniq -c | tr -s ' \n' ' ')
wait $SP
note "evento=$E codigos=[$c] amostras=$(grep -c -E '^[0-9]+$' samples.txt) maior_amostra=$(grep -E '^[0-9]+$' samples.txt | sort -n | tail -1) final=$(grep -E '^[0-9]+$' samples.txt | tail -1)"
note "## ao fim"
cd "$REPO"; ./catraca audit > "$RUN/audit-all.txt" 2>&1; note "./catraca audit (todos os eventos) rc=$?"; sed -n '1,/--- Ingressos/p' "$RUN/audit-all.txt" | tee -a "$EVFILE"; tail -2 "$RUN/audit-all.txt" | tee -a "$EVFILE"
docker compose -p catraca-uat logs app db > "$RUN/logs-after-burst.txt" 2>&1
note "logs desde a última subida: 40P01/deadlock=$(grep -c -i -E 'deadlock|40P01' $RUN/logs-after-burst.txt) 55P03/lock timeout=$(grep -c -i -E '55P03|lock timeout' $RUN/logs-after-burst.txt) statusCode 5xx=$(grep -c -E '\"statusCode\":5[0-9]{2}' $RUN/logs-after-burst.txt)"
note "carga fim: $(uptime)"
