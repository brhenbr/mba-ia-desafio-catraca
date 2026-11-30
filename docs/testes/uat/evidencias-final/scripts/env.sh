# source this. Loads the helper block of fluxo-avaliador.md exactly as written,
# replacing only addresses, credential placeholders (values read from the README) and the work dir.
export CATRACA_PROJECT=catraca-uat CATRACA_PORT=18300 CATRACA_GATE_PROJECT=catraca-uat-gate CATRACA_GATE_PORT=18310
export REPO=/home/bruno/avaliacao/uat2-1e6907f
export TOOLS=/home/bruno/avaliacao/uat2-tools
export RUN="$TOOLS/run"
export EVD="$REPO/docs/testes/uat/evidencias-final"
mkdir -p "$RUN" "$EVD"

rd() { grep -F "| $1 |" "$REPO/README.md" | head -1 | awk -F'|' -v c="$2" '{gsub(/[ `]/,"",$c); print $c}'; }
README_KEY=$(sed -n 's/^Chave de parceiro .*: `\([^`]*\)`.*/\1/p' "$REPO/README.md")
CREDS="export KEY='$README_KEY'
export A_EMAIL='$(rd 'Organizador A' 4)' A_PASS='$(rd 'Organizador A' 5)' B_EMAIL='$(rd 'Organizador B' 4)' B_PASS='$(rd 'Organizador B' 5)' P_EMAIL='$(rd 'Participante' 4)' P_PASS='$(rd 'Participante' 5)'"

awk '/^### Funções auxiliares/{f=1} f&&/^```bash/{g=1;next} g&&/^```/{exit} g' "$REPO/docs/testes/fluxo-avaliador.md" \
 | grep -v -e '^export WEB=http' -e "^export KEY='<" -e "^export A_EMAIL='<" -e '^mkdir -p ~/catraca-eval' > "$RUN/helpers.sh"
export WEB=http://localhost:18300 API=http://localhost:18300
eval "$CREDS"
cd "$RUN" || exit 1
. "$RUN/helpers.sh"
export A_EMAIL A_PASS B_EMAIL B_PASS P_EMAIL P_PASS

# same as the script's ev, writing to $EVFILE and showing the partner key as $KEY
ev()   { { echo "## $(now) \$ $*"; "$@" 2>&1; echo; } | sed "s/$KEY/\$KEY/g" | tee -a "$EVFILE"; }
note() { echo "$*" | sed "s/$KEY/\$KEY/g" | tee -a "$EVFILE"; }
mono() { node -e 'console.log(Number(process.hrtime.bigint()/1000000n))'; }
catraca() { "$REPO/catraca" "$@"; }
mkevent() { newevent "$@" | tee -a "$EVFILE" | sed -n 's#.*/manage/events/\(evt_[A-Za-z0-9]*\).*#\1#p'; }
jf()   { sed -n "s/.*\"$1\":\"\([^\"]*\)\".*/\1/p" "$2" | head -1; }
timed(){ curl -s -w '\nHTTP %{http_code} time_total=%{time_total}s\n' -X POST "$API/api/partner/events/$1/purchases" -H "X-Api-Key: $KEY" -H "Content-Type: application/json" -d "{\"buyerEmail\":\"$2\",\"cardNumber\":\"$3\"}"; }
panel(){ for t in confirmed pending checkins seats revenue refunded; do printf 'dashboard-%s: ' "$t"; get org-a "/manage/events/$1" | tid "dashboard-$t"; done; }
save() { echo "export $1='$2'" >> "$RUN/vars.sh"; }
[ -f "$RUN/vars.sh" ] && . "$RUN/vars.sh"
export -f catraca timed panel
