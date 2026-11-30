. /home/bruno/avaliacao/uat-tools/env.sh
export EVFILE="$EVD/vazamento-logs-e-banco.txt"; : > "$EVFILE"
note "perfil padrão; $(now)"
rm -f org-a.jar lk.jar; login org-a "$A_EMAIL" "$A_PASS" >/dev/null
E=$(mkevent org-a "leak-$(date +%s)" Sala "$(future 30)" 5 "10,00"); post org-a /manage/events/$E/publish >/dev/null
post lk /signup --data-urlencode name=Leak --data-urlencode "email=leakuser-$RANDOM@example.com" --data-urlencode password=SenhaSecreta-Leak-991 >/dev/null
SID=$(awk '$6=="sid"{print $7}' lk.jar)
N=$(get lk /events/$E | grep -o 'name="nonce" value="[^"]*"' | cut -d'"' -f4)
note "compra vitrine 4111222233334441: $(post lk /events/$E/purchase -d cardNumber=4111222233334441 -d nonce=$N)"
apibuy $E segredo-comprador@example.com 4111222233334442 > r1.txt; note "compra parceiro: $(tr '\n' ' ' < r1.txt)"
curl -s -X POST $API/api/partner/events/$E/purchases -H "X-Api-Key: $KEY" -H 'Content-Type: application/json' -d '{"buyerEmail":"segredo2@example.com","cardNumber":"4111222233334443"' > r2.txt; note "JSON truncado com cartão (parceiro) -> $(cat r2.txt)"
curl -s -X POST $WEB/signup -H "Origin: $WEB" -H 'Content-Type: application/json' -d '{"password":"SenhaSecreta-Leak-992","cardNumber":"4111222233334444"' > r3.txt; note "JSON truncado com senha e cartão (tela) -> $(cat r3.txt)"
note "respostas e páginas com os cartões usados: $( (cat r1.txt r2.txt r3.txt; get lk /my-tickets; get org-a /manage/events/$E) | grep -c 41112222 )"
note "evento com parâmetro longo no perfil padrão: /events/<120> -> $(curl -s -w ' HTTP %{http_code}' $WEB/events/$(printf 'a%.0s' $(seq 120)) | sed 's/a\{20,\}/a.../')"
cd "$REPO"; docker compose -p catraca-uat logs app db > "$RUN/logs-leak.txt" 2>&1
note "linhas de log: $(wc -l < $RUN/logs-leak.txt)"
for pat in 41112222 SenhaSecreta organizadorA-2026 catraca-parceiro-demo-2026 "$SID" segredo-comprador segredo2 leakuser; do note "log contém [$( [ "$pat" = "$SID" ] && echo 'valor do cookie sid' || echo "$pat")]: $(grep -cF -- "$pat" $RUN/logs-leak.txt)"; done
note "dump do banco: cartão completo=$(docker compose -p catraca-uat exec -T db pg_dump -U catraca catraca > $RUN/dump.sql; grep -c 41112222 $RUN/dump.sql) senha em texto=$(grep -cE 'SenhaSecreta|organizadorA-2026|participante-2026' $RUN/dump.sql) token sid em texto=$(grep -cF -- "$SID" $RUN/dump.sql)"
note "colunas de credencial: $(docker compose -p catraca-uat exec -T db psql -U catraca -d catraca -At -c "select 'prefixo senha='||string_agg(distinct split_part(password_hash,'\$',1),',')||' contas='||count(*) from users" -c "select 'sessions: tipo token_hash='||pg_typeof(token_hash)||' bytes='||octet_length(token_hash) from sessions limit 1" | tr '\n' ' ')"
note "audit: $(./catraca audit | tail -1)"
rm -f "$RUN/dump.sql"
