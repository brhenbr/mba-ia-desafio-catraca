. /home/bruno/avaliacao/uat-tools/env.sh
export EVFILE="$EVD/pendencia-c-trava.txt"; : > "$EVFILE"
note "perfil padrão; trava criada por psql no banco do meu ambiente: LOCK TABLE tickets IN ACCESS EXCLUSIVE MODE por 40 s; início $(now); carga: $(uptime)"
rm -f org-a.jar part.jar; login org-a "$A_EMAIL" "$A_PASS" >/dev/null; login part "$P_EMAIL" "$P_PASS" >/dev/null
E=$(mkevent org-a "trava-$(date +%s)" Sala "$(future 30)" 5 "10,00"); post org-a /manage/events/$E/publish >/dev/null
NONCE=$(get part /events/$E | grep -o 'name="nonce" value="[^"]*"' | cut -d'"' -f4)
(cd "$REPO" && printf 'begin;\nlock table tickets in access exclusive mode;\nselect pg_sleep(40);\nrollback;\n' | docker compose -p catraca-uat exec -T db psql -U catraca -d catraca -q >/dev/null 2>&1) & LP=$!
node -e "setTimeout(()=>{},1500)"
probe() { label=$1; shift; s=$(mono); out=$(curl -s -m 25 -w '\nHTTP %{http_code}' "$@"); el=$(( $(mono)-s )); note "$label -> $(echo "$out" | tail -1) em ${el}ms :: $(echo "$out" | sed '$d' | sed 's/<[^>]*>/ /g' | tr -s ' \n' ' ' | head -c 300)"; }
probe "GET página de gestão (dono)" -b org-a.jar $WEB/manage/events/$E
probe "GET vitrine" $WEB/
probe "GET API listagem" -H "X-Api-Key: $KEY" $API/api/partner/events
probe "GET Meus ingressos" -b part.jar $WEB/my-tickets
probe "GET página do evento" $WEB/events/$E
wait $LP
(cd "$REPO" && printf 'begin;\nlock table tickets in access exclusive mode;\nselect pg_sleep(28);\nrollback;\n' | docker compose -p catraca-uat exec -T db psql -U catraca -d catraca -q >/dev/null 2>&1) & LP=$!
node -e "setTimeout(()=>{},1500)"
probe "POST check-in (dono)" -b org-a.jar -H "Origin: $WEB" -X POST $WEB/manage/events/$E/checkin -d code=AAAAAAAA
probe "POST compra vitrine" -b part.jar -H "Origin: $WEB" -X POST $WEB/events/$E/purchase -d "cardNumber=4000000000000001&nonce=$NONCE"
wait $LP
probe "depois da trava: GET gestão" -b org-a.jar $WEB/manage/events/$E
cd "$REPO"; docker compose -p catraca-uat logs --since 3m app > "$RUN/logs-c.txt" 2>&1
note "log do app: linhas de erro (nível 50)=$(grep -c '"level":50' $RUN/logs-c.txt); linhas com 'detail'=$(grep -c '"detail"' $RUN/logs-c.txt); com 16 dígitos 4000000000000=$(grep -c '400000000000' $RUN/logs-c.txt)"
grep '"level":50' "$RUN/logs-c.txt" | sed 's/.*"msg":"\([^"]*\)".*/\1/' | sort | uniq -c | tee -a "$EVFILE"
note "$(./catraca audit | tail -1); carga fim: $(uptime)"
