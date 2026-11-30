. /home/bruno/avaliacao/uat-tools/env.sh
# reproduce known open issues; usage: pend.sh default|test
mode=$1
export EVFILE="$EVD/pendencias-$mode.txt"; : > "$EVFILE"
note "perfil $mode; início $(now); carga: $(uptime)"
rm -f org-a.jar part.jar; login org-a "$A_EMAIL" "$A_PASS" >/dev/null; login part "$P_EMAIL" "$P_PASS" >/dev/null; : > anon.jar
show() { curl -s -w '\nHTTP %{http_code}' "$@" | grep -v '^$' | { out=$(cat); echo "$(echo "$out" | tail -1) :: $(echo "$out" | sed '$d' | sed 's/<[^>]*>/ /g' | tr -s ' \n' ' ' | head -c 260)"; }; }
E=$(mkevent org-a "pend-$mode-$(date +%s)" Sala "$(future 30)" 20 "10,00"); post org-a /manage/events/$E/publish >/dev/null
note "## (a) byte nulo em cadastro e login"
note "tela /signup urlencoded nome com %00 -> $(show -X POST $WEB/signup -H "Origin: $WEB" -d "name=a%00b&email=nul$(date +%s)-$RANDOM@example.com&password=senha-forte-123")"
note "tela /signup urlencoded e-mail com %00 -> $(show -X POST $WEB/signup -H "Origin: $WEB" -d "name=a&email=nu%00l$(date +%s)-$RANDOM@example.com&password=senha-forte-123")"
note "tela /login urlencoded %00 -> $(show -X POST $WEB/login -H "Origin: $WEB" -d "email=a%00@x.com&password=senha-forte-123")"
note "tela /login JSON \\u0000 -> $(show -X POST $WEB/login -H "Origin: $WEB" -H 'Content-Type: application/json' -d '{"email":"a\u0000@x.com","password":"senha-forte-123"}')"
note "tela /signup JSON \\u0000 -> $(show -X POST $WEB/signup -H "Origin: $WEB" -H 'Content-Type: application/json' -d "{\"name\":\"a\\u0000\",\"email\":\"nj$(date +%s)-$RANDOM@example.com\",\"password\":\"senha-forte-123\"}")"
if [ $mode = test ]; then
  T='X-Test-Token: catraca-test-token'
  note "/internal/accounts/register nome \\u0000 -> $(show -X POST $WEB/internal/accounts/register -H "$T" -H 'Content-Type: application/json' -d '{"name":"a\u0000","email":"x1@example.com","password":"senha-forte-123"}')"
  note "/internal/accounts/login e-mail \\u0000 -> $(show -X POST $WEB/internal/accounts/login -H "$T" -H 'Content-Type: application/json' -d '{"email":"a\u0000@x.com","password":"senha-forte-123"}')"
fi
note "## (b) logout com content-type inválido e corpo de 2 MB"
head -c 2100000 /dev/zero | tr '\0' a > big.txt
for kind in lixo big normal; do
  rm -f lg.jar; login lg "$P_EMAIL" "$P_PASS" >/dev/null; cp lg.jar keep.jar
  case $kind in
    lixo) r=$(show -b lg.jar -X POST $WEB/logout -H "Origin: $WEB" -H 'Content-Type: lixo' -d x) ;;
    big) r=$(show -b lg.jar -X POST $WEB/logout -H "Origin: $WEB" -H 'Content-Type: text/plain' --data-binary @big.txt) ;;
    normal) r=$(show -b lg.jar -X POST $WEB/logout -H "Origin: $WEB") ;;
  esac
  note "logout [$kind] -> $r ; mesma sessão depois em /my-tickets -> $(curl -s -o /dev/null -w '%{http_code}' -b keep.jar $WEB/my-tickets)"
done
note "## (d) caminho de parceiro com escape inválido; buyerEmail com UTF-8 inválido"
for p in "/api/partner/tickets/%zz" "/api/partner/events/%zz/purchases" "/api/partner/%C3"; do note "com chave $p -> $(show --path-as-is -H "X-Api-Key: $KEY" "$API$p")"; note "sem chave $p -> $(show --path-as-is "$API$p")"; done
printf '{"buyerEmail":"a\xff\xfe@example.com","cardNumber":"4000000000000001"}' > bad-utf8.json
note "buyerEmail com bytes FF FE -> $(show -X POST $API/api/partner/events/$E/purchases -H "X-Api-Key: $KEY" -H 'Content-Type: application/json' --data-binary @bad-utf8.json)"
note "  gravado (hex): $(cd $REPO && docker compose -p catraca-uat exec -T db psql -U catraca -d catraca -At -c "select encode(convert_to(buyer_email,'UTF8'),'hex') from tickets where event_id='$E' and buyer_email like 'a%@example.com' limit 1")"
note "## (f) código seguido de %00 no check-in"
apibuy $E f@example.com $(card 0001) > last.txt; FC=$(jf code last.txt); sleep 5
note "code=<válido>%00 -> $(curl -s -b org-a.jar -X POST $WEB/manage/events/$E/checkin -H "Origin: $WEB" -d "code=$FC%00" | tid checkin-message)"
note "mesmo código sem %00 depois -> $(post_out=$(postb org-a /manage/events/$E/checkin --data-urlencode code=$FC); echo "$post_out" | tid checkin-message)"
if [ $mode = test ]; then
  note "## (e) perfil de teste"
  note "gateway/results?ids=%00 com token -> $(show -H "$T" "$WEB/internal/gateway/results?ids=%00")"
  note "gateway/results?ids=%00 sem token -> $(show "$WEB/internal/gateway/results?ids=%00")"
  L=$(printf 'a%.0s' $(seq 120))
  for p in "/internal/events/$L" "/internal/tickets/$L"; do note "param 120 chars $p(trunc) com token -> $(show -H "$T" "$WEB$p")"; note "  sem token -> $(show "$WEB$p")"; done
  note "demais: /internal/audit/event/%00 -> $(show -H "$T" "$WEB/internal/audit/event/%00"); /internal/events/%00 -> $(show -H "$T" "$WEB/internal/events/%00"); /internal/gateway/authorizations/%00 -> $(show -H "$T" "$WEB/internal/gateway/authorizations/%00")"
  note "param 120 chars em rotas do produto (sem cookie): /events -> $(show "$WEB/events/$L")"
  note "  /manage/events -> $(show "$WEB/manage/events/$L")"
fi
note "carga fim: $(uptime)"
