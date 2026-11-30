. /home/bruno/avaliacao/uat-tools/env.sh
# usage: burst.sh <first round> <last round> <evidence file>
export EVFILE="$EVD/$3"
login org-a "$A_EMAIL" "$A_PASS" >/dev/null
for i in $(seq "$1" "$2"); do
  E=$(mkevent org-a "R$i-$(date +%s)" Sala "$(future 30)" 5 "10,00")
  post org-a /manage/events/$E/publish >/dev/null
  rm -rf burst; mkdir burst
  start=$(mono)
  seq 30 | xargs -P 30 -I{} curl -s -o burst/b{}.json -w "%{http_code} %{time_total}\n" \
    -X POST "$API/api/partner/events/$E/purchases" -H "X-Api-Key: $KEY" -H "Content-Type: application/json" \
    -d "{\"buyerEmail\":\"carga{}-$i@example.com\",\"cardNumber\":\"4000000000000001\"}" > burst/codes.txt
  end=$(mono)
  codes=$(awk '{print $1}' burst/codes.txt | sort | uniq -c | tr -s ' \n' ' ')
  tmax=$(awk '{print $2}' burst/codes.txt | sort -g | tail -1)
  p95=$(awk '{print $2}' burst/codes.txt | sort -g | sed -n '29p')
  ids=$(cat burst/b*.json | grep -o '"ticketId":"[^"]*"' | sort -u | wc -l)
  cds=$(cat burst/b*.json | grep -o '"code":"[^"]*"' | sort -u | wc -l)
  seats=$(apiev | jget "j.find(e=>e.id==='$E').availableSeats")
  while :; do c=$(get org-a /manage/events/$E | tid dashboard-confirmed); el=$(( $(mono)-end )); [ "$c" = 5 ] && break; [ $el -gt 11000 ] && break; sleep 0.25; done
  page=$(get org-a /manage/events/$E)
  conf=$(echo "$page" | tid dashboard-confirmed); sv=$(echo "$page" | tid dashboard-seats)
  audit=$(cd "$REPO" && ./catraca audit "$E" 2>&1); arc=$?
  aline=$(echo "$audit" | grep -E 'AUDITORIA' | tail -1)
  soldout=$(login part "$P_EMAIL" "$P_PASS" >/dev/null; get part /events/$E | tid sold-out)
  note "$(now) rodada $i evento=$E codigos=[$codes] ticketIds=$ids codes=$cds vagas_api=$seats max=${tmax}s p95=${p95}s parede_rajada=$((end-start))ms painel_conf=$conf painel_vagas=$sv confirmados_em=${el}ms_apos_fim sold_out='$soldout' audit(rc=$arc)='$aline' load=$(cut -d' ' -f1-3 /proc/loadavg)"
  echo "$E" >> burst-events.txt
done
