. /home/bruno/avaliacao/uat2-tools/env.sh
# usage: gate.sh <label> [--full]
label=$1; shift
cd "$REPO" || exit 1
log="$RUN/gate-$label.log"
exec 9>/tmp/catraca-gates.lock
w=$(mono); flock 9; wait_ms=$(( $(mono)-w ))
before=$(uptime); mem=$(free -m | sed -n 2p); others=$(docker ps --format '{{.Names}}' | tr '\n' ' ')
start_iso=$(now); s=$(mono)
./catraca gates "$@" > "$log" 2>&1; rc=$?
el=$(( $(mono)-s ))
{
echo "## execução '$label': ./catraca gates $* (com flock /tmp/catraca-gates.lock; espera pela trava ${wait_ms} ms)"
echo "início $start_iso; fim $(now); código $rc; duração monotônica externa ${el} ms"
echo "carga antes: $before"
echo "carga depois: $(uptime)"
echo "memória antes (MiB): $mem"
echo "containers no ar antes: $others"
grep -E 'TESTES EXECUTADOS|GATES NO CONTAINER|CICLO DE VIDA|gates \((fast|full)\) aprovados|^catraca: |Test Files|^ +Tests +|^ +Duration|FAIL |✗|×' "$log" | tail -60
echo
} | sed "s/$KEY/\$KEY/g" | tee -a "$EVD/passo-17-gates.txt"
