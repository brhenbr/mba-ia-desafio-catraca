. /home/bruno/avaliacao/uat-tools/env.sh
# targeted security checks, default profile, only against the local UAT environment
export EVFILE="$EVD/seguranca-padrao.txt"; : > "$EVFILE"
note "perfil padrão; início $(now); carga: $(uptime)"
rm -f org-a.jar org-b.jar part.jar
login org-a "$A_EMAIL" "$A_PASS" >/dev/null; login org-b "$B_EMAIL" "$B_PASS" >/dev/null; login part "$P_EMAIL" "$P_PASS" >/dev/null
: > anon.jar
E=$(mkevent org-a "SENTINELA-7731" "Local-Sentinela" "$(future 30)" 4 "777,77"); post org-a /manage/events/$E/publish >/dev/null
apibuy $E sent@example.com $(card 0001) > last.txt; SC=$(jf code last.txt); ST=$(jf ticketId last.txt); sleep 5
D=$(mkevent org-a "RASCUNHO-8842" "L" "$(future 30)" 4 "1,00")
state() { docker compose -p catraca-uat exec -T db psql -U catraca -d catraca -At -c "select md5(coalesce(string_agg(x,'|' order by x),'')) from (select e::text x from events e where id in ('$E','$D') union all select t::text from tickets t where event_id in ('$E','$D')) q"; }
S0=$(cd "$REPO" && state)
note "## 1. autorização: matriz de rotas de gestão (evento $E publicado e $D rascunho, ambos de A)"
note "cada linha: ator método rota -> status | corpo+cabeçalhos iguais ao de evento inexistente? | vazamentos"
req() { # jar method path -> raw response without date headers
  if [ "$2" = POST ]; then curl -s -i -b "$1.jar" -X POST -H "Origin: $WEB" --data-urlencode "name=INVADIDO" --data-urlencode "code=$SC" --data-urlencode "note=x" --data-urlencode "capacity=9" "$WEB$3"; elif [ "$2" = HEAD ]; then curl -s -I -b "$1.jar" "$WEB$3"; else curl -s -i -b "$1.jar" -X "$2" "$WEB$3"; fi | grep -iv -e '^date:' -e '^keep-alive:'
}
total=0; bad=0
for ev_id in $E $D; do
for actor in org-b part anon; do
  for r in "GET " "POST /publish" "POST /cancel" "GET /checkin" "POST /checkin" "GET /eventedit" "POST /eventedit" "GET /dashboard" "GET /example" "POST /example" "GET /nao-existe" "GET /checkin/x" "HEAD " "PUT /eventedit" "DELETE "; do
    m=${r%% *}; sfx=${r#* }
    a=$(req $actor $m /manage/events/$ev_id$sfx | sed "s/$ev_id/ID/g")
    b=$(req $actor $m /manage/events/evt_zzzzzzzzzz$sfx | sed 's/evt_zzzzzzzzzz/ID/g')
    st=$(echo "$a" | head -1 | awk '{print $2}')
    same=IGUAL; [ "$a" = "$b" ] || { same=DIFERENTE; bad=$((bad+1)); }
    leak=$(echo "$a" | grep -c -e SENTINELA -e RASCUNHO -e Sentinela -e "$SC" -e "$ST" -e '777,77')
    [ "$leak" = 0 ] || bad=$((bad+1))
    total=$((total+1))
    note "$actor $m /manage/events/<$ev_id>$sfx -> $st | $same | vazamentos=$leak"
  done
done
done
note "total=$total divergências_ou_vazamentos=$bad"
S1=$(cd "$REPO" && state); note "estado dos eventos e ingressos de A antes=$S0 depois=$S1"
note "dono (controle): GET /manage/events/$E -> $(curl -s -o /dev/null -w '%{http_code}' -b org-a.jar $WEB/manage/events/$E); /manage por participante -> $(curl -s -o /dev/null -w '%{http_code}' -b part.jar $WEB/manage); /manage/events/new por participante -> $(curl -s -o /dev/null -w '%{http_code}' -b part.jar $WEB/manage/events/new); POST criar por participante -> $(post part /manage/events/new --data-urlencode name=x); lista de B contém sentinela: $(get org-b /manage | grep -c -e SENTINELA -e RASCUNHO)"
note "variantes de caminho como B (status | contém sentinela):"
for p in "/manage/events/$E/" "/manage//events/$E" "/Manage/events/$E" "/%6Danage/events/$E" "/manage/events/%65${E#e}" "/manage/events/$E%2Fdashboard" "/manage/events/$E/dashboard%2F.." "/manage/events/$E/..%2F$E" "/manage/events/$E;x" "/manage/events/$E?actorId=x" "/manage/events/$E%00" "/manage/events/$E/%00"; do
  note "  $p -> $(curl -s --path-as-is -o v.txt -w '%{http_code}' -b org-b.jar "$WEB$p") | $(grep -c -e SENTINELA -e '777,77' v.txt)"
done
note "  forma absoluta -> $(curl -s -o v.txt -w '%{http_code}' -b org-b.jar --request-target "http://evil.example/manage/events/$E" "$WEB/") | $(grep -c SENTINELA v.txt)"

note "## 2. participantes"
mkpart() { post $1 /signup --data-urlencode "name=$1" --data-urlencode "email=$1-$(date +%s)-$RANDOM@example.com" --data-urlencode "password=senha-forte-123" >/dev/null; }
mkpart pa; mkpart pb
N=$(get pa /events/$E | grep -o 'name="nonce" value="[^"]*"' | cut -d'"' -f4)
note "pa compra: $(post pa /events/$E/purchase --data-urlencode cardNumber=$(card 0001) --data-urlencode nonce=$N)"
PC=$(get pa /my-tickets | tid ticket-code); note "pa vê próprio código: $(get pa /my-tickets | grep -c "$PC"); pb vê código de pa: $(get pb /my-tickets | grep -c "$PC"); pb?participantId: $(get pb "/my-tickets?participantId=x" | grep -c "$PC")"
N=$(get pa /events/$E | grep -o 'name="nonce" value="[^"]*"' | cut -d'"' -f4)
note "pb usa nonce de pa: $(postb pb /events/$E/purchase --data-urlencode cardNumber=$(card 0001) --data-urlencode nonce=$N | grep -o -e 'HTTP [0-9]*' -e 'Recarregue a página' | tr '\n' ' ')"
note "organizador tenta comprar: $(post org-a /events/$E/purchase --data-urlencode cardNumber=$(card 0001) --data-urlencode nonce=x)"
note "mesmo nonce, 10 envios simultâneos:"
N=$(get pb /events/$E | grep -o 'name="nonce" value="[^"]*"' | cut -d'"' -f4)
seq 10 | xargs -P 10 -I{} curl -s -b pb.jar -o /dev/null -w '%{http_code}\n' -X POST "$WEB/events/$E/purchase" -H "Origin: $WEB" --data-urlencode "cardNumber=4000000000000001" --data-urlencode "nonce=$N" | sort | uniq -c | tee -a "$EVFILE"
note "ingressos de pb: $(get pb /my-tickets | tid ticket-code | wc -l)"

note "## 3. chave de parceiro"
pk() { curl -s --path-as-is -o v.txt -w '%{http_code}' "$@"; echo " $(head -c 90 v.txt)"; }
for k in "" " " "catraca-parceiro-demo-202" "catraca-parceiro-demo-2026x" "CATRACA-PARCEIRO-DEMO-2026" "$KEY, $KEY"; do note "X-Api-Key=[$k] GET events -> $(pk -H "X-Api-Key: $k" $API/api/partner/events)"; done
note "chave na query -> $(pk "$API/api/partner/events?api_key=$KEY&X-Api-Key=$KEY")"
note "cabeçalho duplicado (errada+certa) -> $(pk -H 'X-Api-Key: errada' -H "X-Api-Key: $KEY" $API/api/partner/events)"
note "cookie de organizador sem chave -> $(pk -b org-a.jar $API/api/partner/events)"
for p in "/api/%70artner/events" "/%61pi/partner/events" "/api/partner%2Fevents" "/api//partner/events" "/API/partner/events" "/api/partner/events/" "/api/partner/../partner/events" "/api/partner/nada"; do note "sem chave $p -> $(pk "$API$p")"; note "  com chave errada $p -> $(pk -H 'X-Api-Key: errada' "$API$p")"; done
note "forma absoluta sem chave -> $(pk --request-target "http://x.example/api/partner/events" $API/)"
note "sem chave + corpo JSON inválido -> $(pk -X POST -H 'Content-Type: application/json' -d '{' $API/api/partner/events/$E/purchases)"
note "sem chave + evento de 300 chars -> $(pk -X POST $API/api/partner/events/$(printf 'a%.0s' $(seq 300))/purchases)"
note "com chave: rascunho aparece na listagem? $(apiev | grep -c RASCUNHO); compra em rascunho -> $(apibuy $D a@example.com $(card 0001) | tr '\n' ' ')"

note "## 4. superfície de teste no perfil padrão"
curl -s -i $WEB/rota-inexistente | grep -iv '^date:' > ref404.txt
n=0; d=0
for p in clock audit/event/$E tickets "tickets?eventId=$E" tickets/$ST accounts/counts accounts/session events/on-sale events/$E "gateway/results?ids=x" gateway/authorizations/x; do
  for h in "X-Nada: 1" "X-Test-Token: catraca-test-token"; do
    curl -s -i -H "$h" "$WEB/internal/$p" | grep -iv '^date:' > v.txt; n=$((n+1)); cmp -s v.txt ref404.txt || { d=$((d+1)); note "difere: GET /internal/$p ($h)"; }
  done
done
for p in clock tickets/purchase events accounts/register gateway/authorize; do
  curl -s -i -X POST -H "Origin: $WEB" -H "X-Test-Token: catraca-test-token" -H 'Content-Type: application/json' -d '{}' "$WEB/internal/$p" | grep -iv '^date:' > v.txt; n=$((n+1)); cmp -s v.txt ref404.txt || { d=$((d+1)); note "difere: POST /internal/$p"; }
done
note "$n requisições a /internal/*; diferentes da 404 de rota desconhecida: $d"
note "POST sem Origin /internal/clock -> $(curl -s -o /dev/null -w '%{http_code}' -X POST $WEB/internal/clock)"

note "## 5. Origin, cookie e redirecionamento"
for o in none "http://evil.example" "null" "http://localhost:18300.evil.example" "http://localhost:1" "https://localhost:18300"; do
  if [ $o = none ]; then H=(); else H=(-H "Origin: $o"); fi
  note "Origin=$o POST cancel (cookie do dono, rascunho $D) -> $(curl -s -o /dev/null -w '%{http_code}' -b org-a.jar -X POST "${H[@]}" $WEB/manage/events/$D/cancel); POST publish no evento já publicado $E -> $(curl -s -o /dev/null -w '%{http_code}' -b org-a.jar -X POST "${H[@]}" $WEB/manage/events/$E/publish); POST /logout -> $(curl -s -o /dev/null -w '%{http_code}' -X POST "${H[@]}" $WEB/logout)"
done
note "estado de $D após os envios: $(get org-a /manage/events/$D | tid event-state)"
note "sem Origin, Referer alheio -> $(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'Referer: http://evil.example/x' $WEB/logout); sem Origin, Referer do site -> $(curl -s -o /dev/null -w '%{http_code}' -X POST -H "Referer: $WEB/x" $WEB/logout)"
curl -s -i -X POST $WEB/login -H "Origin: $WEB" --data-urlencode "email=$P_EMAIL" --data-urlencode "password=$P_PASS" | grep -i '^set-cookie' | sed 's/sid=[^;]*/sid=<omitido>/' | tee -a "$EVFILE"
for nx in "//evil.example" "https://evil.example" "/\\evil.example" "/%2F%2Fevil.example" "javascript:alert(1)" "/%09/evil.example" " //evil.example" "/my-tickets"; do
  note "next=[$nx] -> $(curl -s -o /dev/null -w '%{http_code} location=%header{location}' -X POST $WEB/login -H "Origin: $WEB" --data-urlencode "email=$P_EMAIL" --data-urlencode "password=$P_PASS" --data-urlencode "next=$nx")"
done
cp part.jar old.jar; TOKEN=$(awk '$6=="sid"{print $7}' old.jar)
note "logout: $(post part /logout); token antigo em /my-tickets -> $(curl -s -o /dev/null -w '%{http_code}' -H "Cookie: sid=$TOKEN" $WEB/my-tickets)"
note "cookie forjado -> $(curl -s -o /dev/null -w '%{http_code}' -H "Cookie: sid=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" $WEB/manage)"
note "login erro senha x e-mail inexistente (md5 do corpo sem o e-mail):"
for em in "$P_EMAIL" "ninguem@example.com"; do curl -s -w '\n%{http_code}' -X POST $WEB/login -H "Origin: $WEB" --data-urlencode "email=$em" --data-urlencode "password=errada-123456" | sed "s/$em/X/g" | md5sum | tee -a "$EVFILE"; done
note "cadastro com role=organizer: $(post esc /signup --data-urlencode name=Esc --data-urlencode "email=esc$(date +%s)@example.com" --data-urlencode password=senha-forte-123 --data-urlencode role=organizer); /manage -> $(curl -s -o /dev/null -w '%{http_code}' -b esc.jar $WEB/manage)"
note "mesmo cadastro como JSON com role: $(curl -s -c esc2.jar -o /dev/null -w '%{http_code}' -X POST $WEB/signup -H "Origin: $WEB" -H 'Content-Type: application/json' -d "{\"name\":\"J\",\"email\":\"escj$(date +%s)@example.com\",\"password\":\"senha-forte-123\",\"role\":\"organizer\"}"); /manage -> $(curl -s -o /dev/null -w '%{http_code}' -b esc2.jar $WEB/manage)"
note "cabeçalhos de segurança da vitrine: $(curl -s -i $WEB/ | grep -i -e '^x-frame' -e '^content-security' -e '^x-content-type' -e '^referrer-policy' | tr -d '\r' | tr '\n' ' ')[fim]"

note "## 6. injeção e XSS"
X='<script>alert(1)</script>"'"'"'><img src=x onerror=y>'
XE=$(mkevent org-a "$X" "$X" "$(future 30)" 3 "10,00"); post org-a /manage/events/$XE/publish >/dev/null
rm -f part.jar; login part "$P_EMAIL" "$P_PASS" >/dev/null
N=$(get part /events/$XE | grep -o 'name="nonce" value="[^"]*"' | cut -d'"' -f4); post part /events/$XE/purchase --data-urlencode cardNumber=$(card 0001) --data-urlencode nonce=$N >/dev/null
for pg in "anon /" "anon /events/$XE" "org-a /manage" "org-a /manage/events/$XE" "part /my-tickets"; do set -- $pg; get $1 $2 > v.txt; note "$1 $2: cru=$(grep -c -e '<script>alert' -e '<img src=x' v.txt) escapado=$(grep -c '&lt;script&gt;alert' v.txt)"; done
postb org-a /manage/events/new --data-urlencode "name=$X" --data-urlencode "location=" --data-urlencode "startsAt=$X" --data-urlencode "capacity=$X" --data-urlencode "price=$X" > v.txt; note "422 com valores maliciosos: cru=$(grep -c -e '<script>alert' -e '<img src=x' v.txt)"
postb anon /signup --data-urlencode "name=$X" --data-urlencode "email=$X" --data-urlencode "password=1" --data-urlencode "next=$X" > v.txt; note "422 cadastro: cru=$(grep -c -e '<script>alert' -e '<img src=x' v.txt)"
curl -s "$WEB/login?next=$(node -e 'console.log(encodeURIComponent("/\"><script>alert(1)</script>"))')" > v.txt; note "GET login?next malicioso: cru=$(grep -c '<script>alert' v.txt)"
for s in "' OR 1=1--" "x@x.com' OR '1'='1" "'; DROP TABLE users;--"; do note "login SQLi [$s] -> $(post anon /login --data-urlencode "email=$s" --data-urlencode "password=$s")"; note "  ticket SQLi -> $(apitk "$(node -e 'console.log(encodeURIComponent(process.argv[1]))' "$s")" | tr '\n' ' ')"; done
curl -s -b org-a.jar -X POST $WEB/manage/events/$XE/checkin -H "Origin: $WEB" --data-urlencode "code=' OR 1=1--" -w '\nHTTP %{http_code}' > v.txt; note "check-in SQLi -> $(tail -1 v.txt) $(tid checkin-message < v.txt)"
note "tabela users intacta: $(cd "$REPO" && docker compose -p catraca-uat exec -T db psql -U catraca -d catraca -At -c 'select count(*) from users')"
note "carga fim: $(uptime)"
