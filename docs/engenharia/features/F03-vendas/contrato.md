# F03: Vendas e ingressos: contrato de verificação

Dono: engenheiro (escreve); avaliador (executa). Origem dos critérios: [PRD](../../../produto/prd.md) seção 7 (F03-A01 a A25) e seção 8 (XC com F03). Spec: [spec.md](spec.md). Operações e rotas: [contratos.md §4 e §12](../../../arquitetura/software/contratos.md). Corridas: [integridade-concorrencia.md](../../../arquitetura/dados/integridade-concorrencia.md).

## 1. Pré-requisitos de ambiente
- Docker (Compose v2, daemon ativo), Git, `curl` e `bash`; Node não é necessário no host. Comandos a partir da raiz, em clone limpo no commit da passagem.
- Havendo outros ambientes na máquina, exporte antes `CATRACA_PROJECT`, `CATRACA_PORT`, `CATRACA_GATE_PROJECT` e `CATRACA_GATE_PORT` próprios.
- **Relógio.** Rode a checagem de relógio da seção 1 do [contrato de F04](../F04-gateway/contrato.md). Linhas na saída indicam saltos: medições de prazo (V11 a V14) atravessadas por salto não valem e são repetidas (ADR 0013). Ninguém altera o relógio do ambiente avaliado.
- F03 não tem tela: tudo passa por `/internal` no perfil de teste (`./catraca up --test`).
- Os blocos `sh` formam **uma sessão contínua de shell**. Comece pela preparação.

```sh
./catraca reset && ./catraca up --test --delay DEFAULT=60000      # V01 a V10: pendentes ficam pendentes
```
```sh
P="${CATRACA_PROJECT:-catraca}"; API="http://localhost:${CATRACA_PORT:-18080}"
T='X-Test-Token: catraca-test-token'; J='Content-Type: application/json'
dc()   { docker compose -p "$P" "$@"; }
sql()  { dc exec -T db psql -U catraca -d catraca -X -q -t -A -c "$1"; }
api()  { curl -s -w ' [%{http_code}]\n' -H "$T" -H "$J" "$@"; }
field() { sed -n "s/.*\"$1\":\"\([^\"]*\)\".*/\1/p"; }
cred() { sed -n "s/.*\"$1\": *\"\([^\"]*\)\".*/\1/p" config/demo-credentials.json | sed -n "${2:-1}p"; }
# o dono do evento precisa ser um organizador real, senão a auditoria A9 acusa
ORG=$(api -X POST $API/internal/accounts/login -d "{\"email\":\"organizador.a@catraca.test\",\"password\":\"organizadorA-2026\"}" | field userId)
PART=$(api -X POST $API/internal/accounts/login -d "{\"email\":\"participante@catraca.test\",\"password\":\"participante-2026\"}" | field userId)
echo "$ORG $PART"                                  # dois ids usr_...
mkev() { # mkev <lotação> [preço]: cria e publica; imprime o id
  local id; id=$(api -X POST $API/internal/events -d "{\"actorId\":\"$ORG\",\"name\":\"Show\",\"venue\":\"Bar\",\"startsAt\":\"2030-06-01T20:00\",\"capacity\":$1,\"price\":\"${2:-100.00}\"}" | field id)
  api -X POST $API/internal/events/$id/publish -d "{\"actorId\":\"$ORG\"}" >/dev/null; echo "$id"; }
cancel() { api -X POST $API/internal/events/$1/cancel -d "{\"actorId\":\"$ORG\"}"; }
edit()   { api -X PATCH $API/internal/events/$1 -d "{\"actorId\":\"$ORG\",$2}"; }
buy()    { api -X POST $API/internal/tickets/purchase -d "{\"channel\":\"partner\",\"buyerEmail\":\"c${3:-1}@example.com\",\"eventId\":\"$1\",\"cardNumber\":\"400000000000${2:-0001}\"}"; }
tid()    { field ticketId; }
get()    { api $API/internal/tickets/$1; }
checkin(){ api -X POST $API/internal/tickets/$2/check-in -d "{\"eventId\":\"$1\"}"; }
summ()   { api "$API/internal/tickets/summary?eventId=$1"; }
seats()  { api "$API/internal/tickets/seats?eventIds=$1"; }
audit()  { api $API/internal/audit/event/$1; }
# vence a autorização de um ingresso: o laço o resolve em até 250 ms (ADR 0013 item 5)
due()    { sql "UPDATE gateway_authorizations SET due_at='-infinity' WHERE id=(SELECT authorization_id FROM tickets WHERE id='$1')"; sleep 1; }
```

## 2. Itens verificáveis por comando

### V01: compra, consulta e entradas (F03-A01 parcial, A10, A11, A16, XC-F03-F02.1 e .2)
```sh
E=$(mkev 2); buy $E 0003; T1=$(buy $E 0003 2 | tid); get $T1; buy $E 0001 3
D=$(api -X POST $API/internal/events -d "{\"actorId\":\"$ORG\",\"name\":\"R\",\"venue\":\"B\",\"startsAt\":\"2030-06-01T20:00\",\"capacity\":2,\"price\":\"1.00\"}" | field id)
buy $D; buy evt_naoexiste0
for c in 400000000000001 40000000000000011 400000000000000a ""; do api -X POST $API/internal/tickets/purchase -d "{\"channel\":\"partner\",\"buyerEmail\":\"a@x.com\",\"eventId\":\"$E\",\"cardNumber\":\"$c\"}"; done
api -X POST $API/internal/tickets/purchase -d "{\"channel\":\"storefront\",\"participantId\":\"$PART\",\"eventId\":\"$E\",\"cardNumber\":\"123\"}"
get tkt_naoexiste0; audit $E
```
Esperado: dois `202` com `ticketId`, `code` (8 caracteres `[A-Z0-9]`) e `"status":"pending"`; `get` com `id`, `code`, `eventId`, `status`, `checkedIn:false`, `paidCents:10000`, `createdAt`, `statusChangedAt:null`, `authorizationId`; terceira compra `409 sold_out`; rascunho e inexistente `404 event_not_available`; os cinco cartões `422 invalid_card` (mesmo com o evento lotado); `404 ticket_not_found`; auditoria com `pending:2`, `occupied:2`.

### V02: vagas, aprovação e recusa (F03-A03, A04, A05, A06, A24, XC-F03-F04.2 por vencimento forçado)
```sh
E=$(mkev 2); A=$(buy $E 0001 | tid); due $A; B=$(buy $E 0002 2 | tid); seats $E
buy $E 0001 3; due $B; get $A; get $B; seats $E
buy $E 0001 4; seats $E
X=$(mkev 7); cancel $(mkev 3) >/dev/null; seats "$E,$X"
```
Esperado: `occupied:2, available:0`; `sold_out`; A `confirmed` e B `declined` (com `statusChangedAt`); `occupied:1, available:1`; nova compra `202` e a leitura imediata `occupied:2, available:0`; no lote, E `0` e X `occupied:0, available:7`.

### V03: preço e lotação de F02; valor pago congelado (F03-A09, XC-F03-F02.1, base de XC-F10-F03)
```sh
E=$(mkev 2 100.00); A=$(buy $E 0001 | tid); due $A; B=$(buy $E 0001 2 | tid); due $B
edit $E '"price":"150.00","capacity":3'; C=$(buy $E 0001 3 | tid); due $C
summ $E; edit $E '"capacity":1'; get $A
```
Esperado: `confirmedPaidCents:35000`, `occupied:3`; reduzir para 1 dá `409 capacity_below_occupied`; A continua com `paidCents:10000`.

### V04: check-in de uso único (F03-A17, A18)
```sh
E=$(mkev 5); R=$(buy $E 0001); A=$(echo "$R" | tid); CODE=$(echo "$R" | field code)
checkin $E $A; due $A; checkin $E $A; checkin $E $A; get $A
checkin $(mkev 1) $A
api "$API/internal/tickets/by-code?eventId=$E&code=$CODE"; api "$API/internal/tickets/by-code?eventId=$(mkev 1)&code=$CODE"
B=$(buy $E 0001 2 | tid); due $B
for i in $(seq 10); do checkin $E $B & done; wait
```
Esperado: `409 not_confirmed`; `200 {"ticketId":...,"checkedIn":true}`; `409 already_used`; `checkedIn:true`; em outro evento `404 ticket_not_found`; por código, o ingresso no evento certo e `404 ticket_not_found` no outro; das 10 simultâneas, **exatamente um** `200` e nove `409 already_used`.

### V05: contagens em uma leitura (F03-A20, base de F09)
```sh
E=$(mkev 10 10.00); A=$(buy $E 0001 | tid); due $A; checkin $E $A >/dev/null; B=$(buy $E 0001 2 | tid); due $B
C=$(buy $E 0002 3 | tid); due $C; buy $E 0003 4 >/dev/null; summ $E; audit $E
cancel $E >/dev/null; summ $E; audit $E
```
Esperado: antes, `pending:1, confirmed:2, declined:1`, `checkedInConfirmed:1`, `confirmedPaidCents:2000`, `occupied:3`, e a auditoria (SQL direto) com os mesmos números; depois, `declined:1, cancelled:1, refunded:2`, o resto zero.

### V06: conta e canal (F03-A23, XC-F03-F01)
```sh
M="ana$(date +%s)@example.com"
ANA=$(api -X POST $API/internal/accounts/register -d "{\"name\":\"Ana\",\"email\":\"$M\",\"password\":\"senha-de-ana-1\"}" | field userId)
E=$(mkev 10)
sf() { api -X POST $API/internal/tickets/purchase -d "{\"channel\":\"storefront\",\"participantId\":\"$1\",\"eventId\":\"$E\",\"cardNumber\":\"4000000000000001\"}" | tid; }
A=$(sf $ANA); B=$(sf $PART)
api -X POST $API/internal/tickets/purchase -d "{\"channel\":\"partner\",\"buyerEmail\":\"$M\",\"eventId\":\"$E\",\"cardNumber\":\"4000000000000001\"}"
sql "SELECT id, channel, participant_id FROM tickets WHERE event_id='$E' ORDER BY created_at"
```
Esperado: A com `participant_id` = `$ANA`; B com `$PART`; a compra de parceiro com o mesmo e-mail com `participant_id` vazio. A listagem por participante é operação de domínio (sem rota `/internal`): provada em V20 (`F03-A23 e XC-F03-F01`).

### V07: lotação sob compras simultâneas (F03-A07, A01; R07)
```sh
for round in $(seq 20); do
  E=$(mkev 5)
  seq 30 | xargs -P 30 -I{} curl -s -o /dev/null -w "%{http_code} %{time_total}\n" -X POST $API/internal/tickets/purchase \
    -H "$T" -H "$J" -d "{\"channel\":\"partner\",\"buyerEmail\":\"carga{}@example.com\",\"eventId\":\"$E\",\"cardNumber\":\"4000000000000003\"}" > /tmp/f03-burst.$$
  echo "rodada $round $(cut -d' ' -f1 /tmp/f03-burst.$$ | sort | uniq -c | tr '\n' ' ') max=$(cut -d' ' -f2 /tmp/f03-burst.$$ | sort -n | tail -1)s ocupadas=$(sql "SELECT count(*) FROM tickets WHERE event_id='$E' AND status IN ('pending','confirmed')") codigos=$(sql "SELECT count(DISTINCT code) FROM tickets WHERE event_id='$E'")"
done; rm -f /tmp/f03-burst.$$
```
Esperado, nas 20 rodadas: `5 202` e `25 409`, `ocupadas=5`, `codigos=5`, tempo máximo abaixo de 1 s.

### V08: invariante durante a rajada com recusas (F03-A08)
```sh
./catraca up --test --delay 0002=1000 >/dev/null
E=$(mkev 5)
# \watch é comando do psql: entra pela entrada padrão (com -c ele não executa)
echo "SELECT count(*) FROM tickets WHERE event_id='$E' AND status IN ('pending','confirmed') \watch interval=0.1 count=80" | dc exec -T db psql -U catraca -d catraca -X -q -t -A > /tmp/f03-samples.$$ &
for wave in $(seq 12); do seq 50 | xargs -P 25 -I{} curl -s -o /dev/null -X POST $API/internal/tickets/purchase -H "$T" -H "$J" -d "{\"channel\":\"partner\",\"buyerEmail\":\"w{}@example.com\",\"eventId\":\"$E\",\"cardNumber\":\"4000000000000002\"}"; sleep 0.4; done
wait; echo "amostras=$(grep -Ec '^[0-9]+$' /tmp/f03-samples.$$) maximo=$(grep -E '^[0-9]+$' /tmp/f03-samples.$$ | sort -n | tail -1)"; rm -f /tmp/f03-samples.$$
sleep 3; audit $E
```
Esperado: ao menos 50 amostras (cada uma é uma única instrução), `maximo` igual a 5 (nunca maior); no fim `occupied` 0 e `declined` maior que 5 (houve vagas liberadas e revendidas). O `\watch ... count=` exige o `psql` 17 do container.

### V09: cancelamento, compra e check-in simultâneos (F03-A12, A15, A25; XC-F03-F02.3)
```sh
./catraca up --test --delay DEFAULT=60000 >/dev/null
for round in $(seq 20); do
  E=$(mkev 10); A=$(buy $E 0001 | tid); due $A
  for i in $(seq 8); do buy $E 0003 $i >/dev/null & done; cancel $E > /tmp/f03-cx.$$ & checkin $E $A > /tmp/f03-ci.$$ & wait
  echo "rodada $round cancel=$(grep -o '\[[0-9]*\]' /tmp/f03-cx.$$) evento=$(sql "SELECT state FROM events WHERE id='$E'") abertos=$(sql "SELECT count(*) FROM tickets WHERE event_id='$E' AND status IN ('pending','confirmed')") usado=$(sql "SELECT status||' '||checked_in FROM tickets WHERE id='$A'") resposta=$(cat /tmp/f03-ci.$$)"
done; rm -f /tmp/f03-ci.$$ /tmp/f03-cx.$$
```
Esperado em toda rodada com `cancel=[200]`: `evento=cancelled` e `abertos=0`; ou `usado=refunded true` com resposta `200 checkedIn:true`, ou `usado=refunded false` com `409 not_confirmed`. O efeito já está visível quando o `cancel` responde (muito abaixo de 10 s).

**Com o relógio do host saltando (ADR 0013),** uma rodada pode dar `cancel=[503]` (`busy`). Só vale como efeito do ambiente se o cancelamento tiver falhado **por inteiro**: `evento=published`, `abertos` igual às compras aceitas mais o confirmado (9) e, no log do banco (`dc logs db`), `canceling statement due to statement timeout` no instante de um salto, muito antes dos 10 s do prazo. Essa rodada é descartada. `cancel=[503]` com qualquer ingresso `cancelled` ou `refunded`, ou `cancel=[200]` com `abertos` diferente de 0, reprova.

### V10: cartão não fica em lugar nenhum (F03-A22)
```sh
E=$(mkev 5); buy $E 0001; api -X POST $API/internal/tickets/purchase -d '{"cardNumber":"4000000000000001"'
dc exec -T db pg_dump -U catraca -d catraca | grep -c 4000000000000001
dc logs app db | grep -c 400000000000
./catraca audit
```
Esperado: `0`, `0` e a auditoria com A1 a A9 `ok` e `AUDITORIA OK` (código 0). Se o banco tiver autorizações criadas por `/internal/gateway/authorize` (itens de F04), A4 acusa por desenho: rode depois de `./catraca reset`.

### Prazos em tempo real (modo de atraso real)
Suba **sem** `--delay`. V11 a V13 valem em janelas sem salto de relógio. `await` mede com o relógio de parede (`date`): neste tipo de host, uma janela que atravessa um par de saltos soma até cerca de 3 s à medida (2,5 s reais lidos como 5,2 s na evidência). Medida acima do limite numa janela com salto não vale e é repetida; use a checagem de relógio em paralelo para saber.
```sh
./catraca up --test >/dev/null
st()   { get $1 | field status; }
await() { local s=$(date +%s%N); until [ "$(st $1)" = "$2" ]; do sleep 0.2; [ $(( ($(date +%s%N)-s)/1000000 )) -gt 46000 ] && break; done; echo "$1 $(st $1) $(( ($(date +%s%N)-s)/1000000 ))ms"; }
```
| Item | Comando | Esperado | Critérios |
|---|---|---|---|
| V11 | `E=$(mkev 1); A=$(buy $E 0001 \| tid); await $A confirmed; L=$(mkev 1); B=$(buy $L 0002 \| tid); buy $L; await $B declined; seats $L` | `confirmed` e `declined` em até 5000 ms; `sold_out` enquanto pendente; depois `available:1` | XC-F03-F04.1 e .2, F03-A04, A05 |
| V12 | `E=$(mkev 5); C=$(buy $E 0001 \| tid); T0=$(date +%s); P3=$(buy $E 0003 \| tid); P4=$(buy $E 0004 \| tid); await $C confirmed; cancel $E; st $C; st $P3; st $P4; seats $E; sleep $((46-($(date +%s)-T0))); st $C; st $P3; st $P4; audit $E` | logo após cancelar: `refunded`, `cancelled`, `cancelled`, `available:0`; aos 46 s, iguais; `occupied:0` | F03-A12, A13, XC-F03-F04.3 |
| V13 | `E=$(mkev 5); S=$(buy $E 0004 \| tid); T0=$(date +%s); F=$(buy $E 0001 \| tid); sleep 10; ./catraca restart; sleep $((29-($(date +%s)-T0))); st $S; st $F; sleep $((45-($(date +%s)-T0))); st $S` | aos 29 s `pending` e F `confirmed`; aos 45 s `declined` | F03-A19, C13 |
| V14 | `./catraca up` (modo padrão); `curl -s -o /dev/null -w '%{http_code}\n' -H "$T" "$API/internal/tickets?eventId=x"` | `404`, mesmo corpo de uma rota desconhecida | ADR 0005 item 7 |

### Testes automatizados (`./catraca gates` e `./catraca gates --full`, executados pelo avaliador)
Procure o arquivo na saída verbose. Rodadas: 3 de compra e 10 de coincidência no rápido; 20 e 50 no completo; soak de 30 s e 120 s. Os testes de tempo real (modo padrão) só rodam no completo. Cada arquivo de F03 usa um banco próprio, e as auditorias A1 a A9 rodam sobre ele.

| Item | Arquivo | O que prova | Critérios |
|---|---|---|---|
| V15 | `./catraca gates` e `./catraca gates --full` | código 0; tetos de 5 e 25 min | F00-A06 |
| V16 | `src/modules/tickets/domain/rules.test.ts` | cartão, canal e comprador, fórmula de vagas, nova tentativa só em `57014`/`55P03` | A11, R05, ADR 0013 |
| V17 | `tests/integration/f03-concurrency.test.ts` e `f03-latency.test.ts` (grupo isolado) | rajadas 30 x lotação 5 repetidas em eventos novos (e lotação 1, 50 compradores, eventos em paralelo); resposta < 1 s (em `f03-latency`); amostrador de leitura única e razão das vagas por gatilho; trava retida (compra, compra no meio, cancelamento, laço, check-in, edição); compra x cancelamento; aprovação e recusa x cancelamento com o caminho de cada ingresso conferido; dois laços sobre 200; check-in simultâneo e x cancelamento; edição de lotação e de preço x compra; `55P03` real repetido uma vez; zero deadlock no banco | A01, A07, A08, A09, A12 a A15, A17, A21, A25; C1 a C7, C11, C12; XC-F03-F02.3 |
| V18 | `tests/integration/f03-mutation.test.ts` | **teste do teste** e repasse de `overrides`: sem `FOR UPDATE`, a rajada estoura (A1), a trava retida deixa vender 2 em lotação 1, a redução termina com 5 em 4, e sobra pendente em evento cancelado (A2); tratador injetado que falha desfaz o cancelamento já aplicado pelo tratador de F03; `buildApp` seguinte não herda; `57014` repetido uma vez | ADR 0005 item 11, contratos §12, §5.4 |
| V19 | `tests/integration/f03-codes.test.ts` | colisão forçada (entre eventos e simultânea), 5 colisões desfazem tudo; mutação sem `UNIQUE (code)` é detectada | A02, C9 |
| V20 | `tests/integration/f03-domain.test.ts` | critérios pela `api.ts`; matriz de transições (5 estados x 4 operações); resposta repetida e contraditória; cursor com mais de um lote; erro em um lote não para os seguintes; listagem por participante | A02 a A06, A09 a A11, A16 a A18, A20, A21, A23, A24; XC-F03-F01, F02.1, F02.2 |
| V21 | `tests/integration/f03-soak.test.ts` | soak misto com auditoria a cada segundo, zero erro e zero deadlock | C14 |
| V22 | `tests/integration/f03-internal.test.ts` | rotas, códigos, token, 404 no modo padrão, sem eco | contratos §4, ADR 0005 |
| V23 | `tests/integration/f03-privacy-static.test.ts` | processo real com log em debug: banco, logs e respostas sem o número; colunas de texto aprovadas; verificação estática do SQL (com autoteste) | A22; I3, I4, I5, I8 |
| V24 | `tests/integration/f03-timing.test.ts` | rápido: resposta tardia real, reinício e vencimento com o app desligado. Completo: 5, 10, 30 e 45 s no modo padrão, com a validade de relógio do ADR 0013 | A12, A13, A19; XC-F03-F04.1 a .3 |

## 3. Cobertura dos critérios de F03
| Critério | Itens |
|---|---|
| A01 | V01, V07, V17 |
| A02 | V19, V20 (a colisão só se força em teste) |
| A03 | V02, V20 |
| A04 | V02, V11, V20 |
| A05 | V02, V11, V20 |
| A06 | V02, V20 |
| A07 | V07, V17, V18 |
| A08 | V08, V17 |
| A09 | V03, V17 |
| A10 | V01, V20, V22 |
| A11 | V01, V16, V20 (nos canais reais: F06 e F07 chamam a mesma `purchase`) |
| A12 | V09, V12, V17, V24 |
| A13 | V12, V17, V24 |
| A14 | V17 (barreira só em teste) |
| A15 | V09, V17 |
| A16 | V01, V20, V22 |
| A17 | V04, V17 |
| A18 | V04, V20 |
| A19 | V13, V24 |
| A20 | V05, V20 |
| A21 | V17, V20 |
| A22 | V10, V23 |
| A23 | V06, V20 |
| A24 | V02, V20 |
| A25 | V09, V17 |

## 4. Cross-feature
### 4.1 Verificáveis agora (F03 é a consumidora ou a parte já existe)
| XC | Itens | Observação |
|---|---|---|
| XC-F03-F01 | V06, V20 | |
| XC-F03-F02.1 | V01, V03, V20 | |
| XC-F03-F02.2 | V01, V09, V20 | |
| XC-F03-F02.3 | V09, V12, V17, V18 | |
| XC-F03-F04.1 | V11, V24 | F04 ainda não aprovada: a aprovação de F03 vale para o commit avaliado, que a contém |
| XC-F03-F04.2 | V11, V24 | idem |
| XC-F03-F04.3 | V12, V24 | idem |

### 4.2 Dependem de F05 a F10: só a parte de F03 é verificável aqui e **não conta** o restante para aprovar F03
| XC ou critério | Parte de F03 (itens) | Pendente |
|---|---|---|
| XC-F05-F01, XC-F05-F02 | nenhuma (não passam por F03) | F05 |
| XC-F06-F01 | vínculo por conta e `listByParticipant` (V06, V20) | tela de F06 |
| XC-F06-F02 | nenhuma além de recusar compra de cancelado (V01) | F06 |
| XC-F06-F03, F06-A05, A09 | `seatsFor` e `sold_out` (V02) | F06 (inclusive o nonce de reenvio) |
| XC-F07-F00, XC-F07-F02 | recusa `event_not_available` (V01) | F07 |
| XC-F07-F03, F07-A11 | compra, vagas imediatas, consulta e rajada (V01, V02, V07) | rotas `/api/partner` de F07 |
| XC-F08-F03, F08-A07, A08, A10 | `findByCode`, `markCheckedIn` e motivos (V04, V09, V17) | mensagens e releitura do evento em F08 |
| XC-F08-F05, XC-F08-F02, XC-F09-F05, XC-F10-F05 | nenhuma | F05, F08 a F10 |
| XC-F09-F03, F09-A06 | `summary`, `seatsOf` e soma dos dois canais (V03, V05) | painel de F09 |
| XC-F10-F02 | nenhuma | F10 |
| XC-F10-F03, F10-A01, A02, A06 | leitor de ocupadas real e redução x compra (V03, V17, V18) | tela de F10 |
| XC-FLX-01, XC-FLX-02 | efeitos do cancelamento e lotação (V07, V09, V12) | fluxo final |

## 5. Passo documental
Conferir spec, plano, este contrato, [evidencia-implementador.md](evidencia-implementador.md) (não substitui a avaliação) e o registro `docs/governanca/registros/2026-11-29-f03-implementacao.md`. Fora da pasta do módulo e dos testes, a branch altera **só** `src/core/types.ts`, `src/core/app.ts`, `src/modules/events/index.ts` e `src/modules/events/domain/service.ts` (contratos §12), além da documentação de F03 e do que veio do merge de `feat/f04-gateway`.

## 6. Fora deste contrato
Telas, API de parceiros, mensagens de R10, painel e o gateway em si (F04).
