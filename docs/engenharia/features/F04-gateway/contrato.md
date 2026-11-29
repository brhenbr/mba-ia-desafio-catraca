# F04: Gateway simulado: contrato de verificação

Dono: engenheiro (escreve); avaliador (executa). Origem dos critérios: [PRD](../../../produto/prd.md) (F04-A01 a A09; XC-F04-F00; XC-F03-F04.1 a .3). Spec: [spec.md](spec.md). Rotas: [contratos.md](../../../arquitetura/software/contratos.md) §3 e §12.

## 1. Pré-requisitos
- Docker (Compose v2) e Git; `curl` e `bash` no host; Linux, macOS ou WSL. Clone limpo no commit da passagem; comandos a partir da raiz.
- Relógio estável: o gateway usa o relógio do banco (ADR 0004) e os itens de tempo medem pelo relógio de parede. Antes de medir, rode o bloco abaixo (precisa de `python3`; dura 70 s). Saída vazia é o esperado. Linhas na saída indicam que o relógio da máquina (VM do WSL2 ou do Docker) está sendo corrigido aos saltos: uma medição atravessada por um salto não vale; ressincronize (`wsl --shutdown` ou reinício do Docker) ou repita a medição.
```bash
python3 - <<'EOF'
import time
start = time.monotonic()
base = time.time() - start
while time.monotonic() < start + 70:
    now = time.monotonic()
    jump = time.time() - now - base
    if abs(jump) > 0.5:
        print(round(now - start, 1), round(jump, 1))
        base += jump
    time.sleep(0.001)
EOF
```
- Isolamento: se houver outros ambientes na máquina, exporte antes `CATRACA_PROJECT`, `CATRACA_PORT`, `CATRACA_GATE_PROJECT` e `CATRACA_GATE_PORT` com valores próprios e passe sempre `-p` ao `docker compose`. Sem elas valem `catraca`, `18080`, `catraca-gate` e `18181`.

Preparação do shell (usada por todos os itens):
```bash
export P="${CATRACA_PROJECT:-catraca}"
export API="http://localhost:${CATRACA_PORT:-18080}"
export T=catraca-test-token
dc() { docker compose -p "$P" "$@"; }
authz() { curl -s -X POST "$API/internal/gateway/authorize" -H "X-Test-Token: $T" -H 'content-type: application/json' -d "{\"cardNumber\":\"$1\"}"; }
newid() { authz "$1" | sed -n 's/.*"authorizationId":"\([^"]*\)".*/\1/p'; }
result() { curl -s "$API/internal/gateway/results?ids=$1" -H "X-Test-Token: $T"; }
info() { curl -s "$API/internal/gateway/authorizations/$1" -H "X-Test-Token: $T"; }
# measure <cartão>: imprime cartão, resposta e o tempo, em ms, da resposta do authorize até o resultado aparecer
measure() { local id t0; id=$(newid "$1"); t0=$(date +%s%N); until result "$id" | grep -q "$id"; do sleep 0.05; done; echo "$1 $(result "$id") $(( ($(date +%s%N) - t0) / 1000000 ))ms"; }
```
O tempo de `measure` inclui o intervalo de sondagem (50 ms mais a chamada `curl`): aceite até 250 ms acima do limite superior. O limite inferior não tem tolerância.

## 2. Itens verificáveis por comando

### Faixas reais (perfil de teste sem `--delay`)
Subir: `./catraca reset && ./catraca up --test`.

| Item | Comando | Resultado esperado | Critérios |
|---|---|---|---|
| V01 | `measure 4000000000000001` (repetir 3 vezes) | `"approved"`; de 2000 a 4000 ms | F04-A01 |
| V02 | `measure 4000000000000002` (3 vezes) | `"declined"`; de 2000 a 4000 ms | F04-A02 |
| V03 | `measure 4000000000000003` | `"approved"`; de 32000 a 38000 ms | F04-A03 |
| V04 | `measure 4000000000000004` | `"declined"`; de 32000 a 38000 ms | F04-A04 |
| V05 | `for c in 4000000000000000 4000000000000005 4000000000009999; do measure $c; done` | todos `"declined"`; de 2000 a 4000 ms | F04-A05 |
| V06 | `for i in $(seq 30); do measure 40000000000000$(printf '%02d' $(( (i % 5) + 1 ))) & done; wait` | 30 linhas; cada uma dentro da faixa do seu final (01, 02 e 05: 2 a 4 s, com até 500 ms de tolerância pela carga das 30 sondagens; 03 e 04: 32 a 38 s); o total não passa de cerca de 39 s (sem fila); `approved` só em 01 e 03 | F04-A07 |
| V07 | `id=$(newid 4000000000000001); info $id` | `{"outcome":"approved","dueAt":...,"createdAt":...}`; `dueAt - createdAt` entre 2,0 e 4,0 s (para 0003: 32 a 38 s) | F04-A01 a A05 |

### Atraso fixado e modo padrão
| Item | Comando | Resultado esperado | Critérios |
|---|---|---|---|
| V08 | `./catraca up --test --delay 0001=300 --delay 0003=1500 --delay DEFAULT=800`; `measure` de cartões terminados em 0001, 0003, 0002 e 0005 | tempos próximos de 300, 1500, 800 e 800 ms (até 250 ms acima; `dueAt - createdAt` igual ao valor, com 5 ms de folga); resultados `approved`, `approved`, `declined`, `declined` | F04-A06 (parte fixa), XC-F04-F00 |
| V09 | `./catraca up` (modo padrão); `dc exec -T -e GATEWAY_DELAY_MS_0001=100 -e GATEWAY_DELAY_MS_DEFAULT=100 app node src/modules/gateway/probe.ts 0001`; o mesmo com `0005`; e com `-e GATEWAY_DELAY_MS_0003=100` e final `0003` | saída `profile=default`; `delayMs` entre 2000 e 4000 (0001 e 0005) e entre 32000 e 38000 (0003), nunca 100; `outcome` conforme o final. A sonda não deixa linha (`dc exec -T db psql -U catraca -d catraca -Atc 'select count(*) from gateway_authorizations'` não muda) | F04-A06 (parte padrão), XC-F04-F00 |
| V10 | ainda no modo padrão: `curl -s -o /dev/null -w '%{http_code}\n' -X POST $API/internal/gateway/authorize -H "X-Test-Token: $T"` e `.../internal/gateway/results?ids=x` | `404` e `404` | ADR 0005 item 7 |
| V11 | `./catraca up --test --delay 0001=300`; `dc exec -T app node src/modules/gateway/probe.ts 0001` | `profile=test`, `delayMs=300` (contraprova do V09: a sonda enxerga a variável quando o perfil permite) | F04-A06 |

### Reinício e privacidade
| Item | Comando | Resultado esperado | Critérios |
|---|---|---|---|
| V12 | `./catraca up --test`; `id=$(newid 4999123456780003); info $id; sleep 5; ./catraca restart; info $id; result $id`; esperar passar o `dueAt`; `result $id` | `info` idêntico antes e depois do reinício (mesmo `outcome`, `dueAt`, `createdAt`); `results` vazio antes do `dueAt`; `"approved"` logo após o `dueAt` (até 1 s), sem novo sorteio | F04-A08 |
| V13 | depois do V12: `dc exec -T db pg_dump -U catraca -d catraca \| grep -c 4999123456780003`; `dc logs app \| grep -c 4999123456780003`; `dc exec -T db psql -U catraca -d catraca -c '\d gateway_authorizations'` | `0` e `0` (também para `499912345678`); colunas só `id`, `outcome`, `last4`, `due_at`, `created_at` | F04-A08 |
| V14 | `authz 123` e `authz 400000000000000a`; `curl -s -i "$API/internal/gateway/authorizations/gwa_0000000000" -H "X-Test-Token: $T"`; `curl -s -o /dev/null -w '%{http_code}' "$API/internal/gateway/results?ids=x"` sem token | 422 `{"error":"invalid_card"}` sem ecoar o valor e sem linha nova; 404 `not_found`; 401 | contratos §3 |

### Rede e gates
| Item | Comando | Resultado esperado | Critérios |
|---|---|---|---|
| V15 | `dc --profile tests run --rm --build tests`, procurando `F04-A09` | passam: (a) `authorize` com transação falsa, sem nenhuma conexão de socket, consulta DNS ou `fetch`; (b) varredura de que os fontes do módulo não importam bibliotecas de rede | F04-A09; gate |
| V16 | `./catraca gates; echo $?` | código 0; total maior que o da base (118); teto de 5 min | F00-A06; gate |
| V17 | `./catraca gates --full; echo $?`, procurando `F04` | código 0; inclui as medições em tempo real (20 rápidas em rajada, 10 lentas, 30 simultâneas, retomada e XC-F04-F00); teto de 25 min | F04-A01 a A07; ADR 0007 |

O gate rápido não espera 2 a 4 s nem 32 a 38 s: cobre as faixas pelo teste de unidade do sorteador (`F04 sorteador`, 1000 sorteios por final) e usa atrasos fixados de 100 a 300 ms. Os testes em tempo real aparecem como pulados no rápido.

## 3. Cobertura dos critérios
| Critério | Itens |
|---|---|
| F04-A01 | V01, V07, V17 |
| F04-A02 | V02, V17 |
| F04-A03 | V03, V07, V17 |
| F04-A04 | V04, V17 |
| F04-A05 | V05, V17 |
| F04-A06 | V08, V09, V11 |
| F04-A07 | V06, V17 |
| F04-A08 | V12, V13 |
| F04-A09 | V15 |

## 4. Cross-feature
| XC | Parte verificável em F04 | Itens | Parte que depende de F03 (verificada no contrato de F03; não conta para F04) |
|---|---|---|---|
| XC-F04-F00 | modo padrão sem configuração: 0001 em 2 a 4 s; perfil de teste com atraso fixado: no atraso definido | V08, V09, V11 (e V01 para o tempo observado) | nenhuma |
| XC-F03-F04.1 | 0001: `approved` disponível em até 4,0 s | V01 | ingresso `confirmed` em até 5 s |
| XC-F03-F04.2 | 0002: `declined` disponível em até 4,0 s | V02 | ingresso `declined` em até 5 s e vaga liberada em evento lotado |
| XC-F03-F04.3 | 0003: nada disponível antes de 32 s; resultado até 38 s (logo, antes de 45 s) | V03, V12 | ingresso continua `cancelled` aos 45 s após cancelar o evento |

Também dependem de F03: o laço de resolução de 250 ms, a retomada do ingresso pendente após reinício (F03-A19), a resposta duplicada (F03-A21) e a ausência do número completo nas rotas de compra (F03-A22).

## 5. Passo documental
Conferir spec, plano, este contrato, [evidencia-implementador.md](evidencia-implementador.md) (não substitui a avaliação) e o registro `docs/governanca/registros/2026-11-28-f04-implementacao.md`. `AGENTS.md` e `README.md` não são alterados nesta branch (pedidos listados no registro).

## 6. Fora deste contrato
Ingressos, vagas, laço de resolução, telas e API de parceiros. Autorizações criadas por `/internal` aparecem como órfãs em `./catraca audit` (A4), por desenho.
