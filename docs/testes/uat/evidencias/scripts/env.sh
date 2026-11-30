# source this: environment and helper functions copied from fluxo-avaliador.md
export CATRACA_PROJECT=catraca-uat CATRACA_PORT=18300 CATRACA_GATE_PROJECT=catraca-uat-gate CATRACA_GATE_PORT=18310
export REPO=/home/bruno/avaliacao/uat-343f346
export RUN=/home/bruno/avaliacao/uat-tools/run
export EVD="$REPO/docs/testes/uat/evidencias"
mkdir -p "$RUN" "$EVD"
export WEB=http://localhost:18300 API=http://localhost:18300
export KEY='catraca-parceiro-demo-2026'
export A_EMAIL='organizador.a@catraca.test' A_PASS='organizadorA-2026' B_EMAIL='organizador.b@catraca.test' B_PASS='organizadorB-2026' P_EMAIL='participante@catraca.test' P_PASS='participante-2026'
cd "$RUN"
now()   { node -e 'console.log(new Date().toISOString())'; }
ev()    { { echo "## $(now) \$ $*"; "$@" 2>&1; echo; } | tee -a "${EVFILE:-$RUN/evidencia.txt}"; }
note()  { echo "$*" | tee -a "${EVFILE:-$RUN/evidencia.txt}"; }
jget()  { node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);const v=eval(process.argv[1]);console.log(typeof v==="object"?JSON.stringify(v):v)})' "$1"; }
tid()   { node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const r=new RegExp("data-testid=\""+process.argv[1]+"\"[^>]*>([\\s\\S]*?)</","g");let m;while((m=r.exec(s)))console.log(m[1].replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim())})' "$1"; }
txt()   { sed -e 's/<script[^>]*>.*<\/script>//g' -e 's/<[^>]*>/ /g' | tr -s ' \n\t' ' '; echo; }
login() { curl -s -c "$1.jar" -b "$1.jar" -o /dev/null -w "$1: %{http_code} -> %{redirect_url}\n" -X POST "$WEB/login" -H "Origin: $WEB" --data-urlencode "email=$2" --data-urlencode "password=$3"; }
get()   { curl -s -b "$1.jar" "$WEB$2"; }
post()  { j="$1"; p="$2"; shift 2; curl -s -b "$j.jar" -c "$j.jar" -o /dev/null -w '%{http_code} -> %{redirect_url}\n' -X POST "$WEB$p" -H "Origin: $WEB" "$@"; }
postb() { j="$1"; p="$2"; shift 2; curl -s -b "$j.jar" -c "$j.jar" -w '\nHTTP %{http_code}\n' -X POST "$WEB$p" -H "Origin: $WEB" "$@"; }
newevent() { post "$1" /manage/events/new --data-urlencode "name=$2" --data-urlencode "location=$3" --data-urlencode "startsAt=$4" --data-urlencode "capacity=$5" --data-urlencode "price=$6"; }
mkevent() { newevent "$@" | sed -n 's#.*/manage/events/\(evt_[A-Za-z0-9]*\).*#\1#p'; }
card()  { echo "400000000000$1"; }   # roteiro corrected: 12-digit prefix + 4-digit suffix = 16
apibuy(){ curl -s -w '\nHTTP %{http_code} time_total=%{time_total}s\n' -X POST "$API/api/partner/events/$1/purchases" -H "X-Api-Key: $KEY" -H "Content-Type: application/json" -d "{\"buyerEmail\":\"$2\",\"cardNumber\":\"$3\"}"; }
apiev() { curl -s -H "X-Api-Key: $KEY" "$API/api/partner/events"; }
apitk() { curl -s -w '\nHTTP %{http_code}\n' -H "X-Api-Key: $KEY" "$API/api/partner/tickets/$1"; }
future(){ node -e 'const d=new Date();d.setDate(d.getDate()+'"$1"');d.setHours(21,0,0,0);const p=n=>String(n).padStart(2,"0");console.log(`${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T21:00`)'; }
jf()    { sed -n "s/.*\"$1\":\"\([^\"]*\)\".*/\1/p" "$2" | head -1; }
mono()  { node -e 'console.log(Number(process.hrtime.bigint()/1000000n))'; }
save()  { echo "$1='$2'" >> "$RUN/vars.sh"; }
[ -f "$RUN/vars.sh" ] && . "$RUN/vars.sh"
export -f now jget tid txt login get post postb newevent mkevent card apibuy apiev apitk future
