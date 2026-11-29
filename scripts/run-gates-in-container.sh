#!/bin/sh
# Roda dentro do container "tests": tipos, unidade e integração, e imprime o total de testes.
# Código 0 só se tudo passar e o total for maior que zero (F00-A06).
set -eu

level="${CATRACA_GATE_LEVEL:-fast}"
out=/tmp/vitest-result.json
rm -f "$out"

echo "== tsc --noEmit"
if ! npx tsc --noEmit; then
  echo "FALHA: erro de tipos (tsc --noEmit)"
  exit 1
fi

echo "== vitest (nível: $level)"
rc=0
npx vitest run --reporter=verbose --reporter=json --outputFile.json="$out" || rc=$?

total=0; passed=0; failed=0
if [ -f "$out" ]; then
  eval "$(node -e "
    const r = JSON.parse(require('node:fs').readFileSync('$out', 'utf8'));
    console.log('total=' + r.numTotalTests + ' passed=' + r.numPassedTests + ' failed=' + r.numFailedTests);
  ")"
fi

echo "TESTES EXECUTADOS: $total (passaram: $passed, falharam: $failed, nível: $level)"
if [ "$rc" -ne 0 ]; then
  echo "FALHA: vitest terminou com código $rc"
  exit 1
fi
if [ "$total" -le 0 ]; then
  echo "FALHA: nenhum teste executado"
  exit 1
fi
echo "GATES NO CONTAINER: OK"
