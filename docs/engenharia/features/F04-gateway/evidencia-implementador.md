# F04: evidência do implementador

Saídas de execuções do engenheiro (WSL Ubuntu 24.04, projetos `catraca-f04` e `catraca-f04-gate`, portas 18104 e 18114). **Não substitui a avaliação.** Os trechos são resumos, sem as cores do terminal.

**Situação:** no commit `69f3300` (mesmo código do merge `036d206`), três gates rápidos seguidos e o gate completo passaram, em primeiro plano e sob a trava única do host (`flock /tmp/catraca-gates.lock`). As falhas anteriores estão nas seções 3 a 5.

## 1. Gates finais (commit `69f3300`)

Gate rápido, três vezes:
```text
# 1 (trava obtida 06:02:39Z)
 Test Files  26 passed | 1 skipped (27)
TESTES EXECUTADOS: 257 (passaram: 253, falharam: 0, nível: fast)
GATES NO CONTAINER: OK
CICLO DE VIDA: OK
== gates (fast) aprovados em 133s (teto: 300s)
exit=0
# 2 (trava obtida 06:06:49Z)
TESTES EXECUTADOS: 257 (passaram: 253, falharam: 0, nível: fast)
CICLO DE VIDA: OK
== gates (fast) aprovados em 128s (teto: 300s)
exit=0
# 3 (trava obtida 06:10:44Z)
TESTES EXECUTADOS: 257 (passaram: 253, falharam: 0, nível: fast)
CICLO DE VIDA: OK
== gates (fast) aprovados em 124s (teto: 300s)
exit=0
```

Gate completo (`--full`, trava obtida 06:15:35Z):
```text
F04 tempo real: 20 autorizações, 2191 a 3953 ms, total 4720 ms
F04 tempo real: 10 autorizações, 32406 a 37351 ms, total 36553 ms
F04 tempo real: 30 autorizações, 2457 a 37749 ms, total 37248 ms
XC-F04-F00 modo padrão: 0001 em 3751 ms
 Test Files  27 passed (27)
TESTES EXECUTADOS: 257 (passaram: 257, falharam: 0, nível: full)
GATES NO CONTAINER: OK
CICLO DE VIDA: OK
== gates (full) aprovados em 275s (teto: 1500s)
exit=0
```

Antes dessas rodadas, uma amostragem de 65 s ainda mostrou o recuo de cerca de 27 s por 200 ms a cada 30 s (registro, risco 1): passar não prova que o relógio está estável.

## 2. Sequência interrompida, logo após o merge (commit `036d206`)

Rodada 1, aprovada:
```text
 Test Files  26 passed | 1 skipped (27)
TESTES EXECUTADOS: 257 (passaram: 253, falharam: 0, nível: fast)
GATES NO CONTAINER: OK
== gates (fast): ciclo de vida do ambiente (projeto compose isolado)
CICLO DE VIDA: OK
== gates (fast) aprovados em 202s (teto: 300s)
exit=0
```

Rodada 2, reprovada:
```text
AssertionError: expected 27367.72705078125 to be less than 5000
 Test Files  1 failed | 25 passed | 1 skipped (27)
TESTES EXECUTADOS: 257 (passaram: 252, falharam: 1, nível: fast)
FALHA: vitest terminou com código 1
catraca: FALHA: gates reprovados na suíte do container (código 1)
exit=1
```
O limite de 5000 ms é o do atraso observado após o `due_at` no teste de reinício (`tests/integration/f04-gateway.test.ts`). Leitura do implementador, por inferência: o excesso tem o tamanho do recuo de cerca de 27 s medido no relógio desta máquina (registro, risco 2), compatível com uma autorização criada durante o recuo. Não houve reprodução isolada.

Rodada 3, incompleta:
```text
 Test Files  26 passed | 1 skipped (27)
TESTES EXECUTADOS: 257 (passaram: 253, falharam: 0, nível: fast)
GATES NO CONTAINER: OK
== gates (fast): ciclo de vida do ambiente (projeto compose isolado)
(interrompida durante uma subida do app)
```

## 3. Antes do merge
Três rodadas do gate rápido no commit `e5ebbcb` reprovaram, com 175 testes, 169 aprovados, 2 falhas e 4 pulados em cada uma:
- `f00-parallel-modules`, nas três: o teste exigia `src/modules/` sem módulos reais. A correção que vale é a que veio da `main` (`9a9d684`).
- Uma segunda falha em cada rodada: `1137 < 1000` (limite apertado), `57 = 55` (contagem da tabela inteira com arquivos em paralelo) e uma diferença de 27 s entre `Date.now()` e o `due_at`. Corrigidas em `26bb3d8`.

## 4. Ensaios de tempo real durante o desenvolvimento
Executado com `CATRACA_GATE_LEVEL=full` e filtro `f04-realtime`, já com a folga de 250 ms, antes dos commits `26bb3d8` e `036d206`. Esses commits não mudam o código do módulo nem esse arquivo de teste.
```text
F04 tempo real: 20 autorizações, 2239 a 3893 ms, total 4711 ms
F04 tempo real: 10 autorizações, 32369 a 37613 ms, total 34195 ms
F04 tempo real: 30 autorizações, 2303 a 37031 ms, total 36659 ms
XC-F04-F00 modo padrão: 0001 em 3631 ms
      Tests  4 passed (4)
```
Execuções anteriores desse arquivo falharam e levaram a duas correções:
- Medição por `performance.now()`: finais lentos em cerca de 31,0 a 31,6 s, porque o relógio monotônico da VM corre mais lento que o relógio de parede.
- Folga de 50 ms: `final 0005: 1960 ms`, abaixo do mínimo, na rajada de 30.

## 5. Não executado
- Os itens por comando do [contrato](contrato.md) (V01 a V14), inclusive as funções de shell da preparação.
