# F09: Painel: contrato de verificação

Dono: engenheiro (escreve); avaliador (executa). Autossuficiente: usa só o [PRD](../../../produto/prd.md) (seção 7, F09-A01 a A08; seção 8, XC-F09-F02, XC-F09-F03 e XC-F09-F05), o [contratos.md](../../../arquitetura/software/contratos.md) (§4, §5, §9, §12 e §14), o [README](../../../../README.md), o `AGENTS.md` e o código do commit.

## 0. Comportamento sob avaliação
Além do que está em contratos.md §9 (operação `getDashboard`, mapeamento dos seis números, seção `dashboard`) e §14 (os seis marcadores `dashboard-*`):

| # | Comportamento |
|---|---|
| B1 | A seção `dashboard` (`order` 10, a primeira da página) está disponível em rascunho, publicado e cancelado. Não tem formulário |
| B2 | Cada marcador aparece uma só vez na página e o elemento contém só o valor: inteiro sem separador de milhar; receita como `R$ 1.234,56`, com espaço comum |
| B3 | `GET /manage/events/:eventId/dashboard` responde 200 com a página de gestão, sob a mesma guarda. Não há POST: a rota inexistente responde 404 |
| B4 | A leitura do evento e a contagem dos ingressos usam um mesmo instantâneo do banco: mudança comitada entre as duas (cancelamento, por exemplo) não aparece pela metade. Isto é mais estrito que a ressalva de contratos §9 sobre edição de lotação entre as leituras |
| B5 | O cabeçalho da página (estado, lotação, preço) é de F05, lido antes e fora desse instantâneo |

## 1. Pré-requisitos de ambiente
- Docker (Compose v2, daemon ativo), Git, `curl` e `bash` (Linux, macOS ou WSL); Node não é necessário no host. Comandos a partir da raiz, em clone limpo no commit da passagem.
- Havendo outros ambientes na máquina, exporte antes `CATRACA_PROJECT`, `CATRACA_PORT`, `CATRACA_GATE_PROJECT` e `CATRACA_GATE_PORT` com valores próprios, passe sempre `-p` ao `docker compose` e rode os gates como `flock /tmp/catraca-gates.lock ./catraca gates`.
- **Relógio.** Os prazos do banco e do gateway usam o relógio de parede. Antes de começar, rode o bloco abaixo (precisa de `python3`; dura 70 s); saída vazia é o esperado. Com saltos, um 503, uma trava vencida muito antes de 5 s ou um prazo do gateway fora da faixa não valem: repita o item. Ninguém altera o relógio do ambiente.
```sh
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
- Os blocos `sh` das seções 2 e 3 formam **uma sessão contínua de bash**, na ordem. As telas de login podem não existir no commit avaliado: a sessão vem de `POST /internal/accounts/login` (perfil de teste), enviada nas telas como cookie.

## 2. Preparação
```sh
./catraca reset && ./catraca up --test --delay 0001=300 --delay 0002=300 --delay 0003=60000
WEB="http://localhost:${CATRACA_PORT:-18080}"; P="${CATRACA_PROJECT:-catraca}"
T='X-Test-Token: catraca-test-token'; J='Content-Type: application/json'
KEY=$(sed -n 's/.*"partnerApiKey": *"\([^"]*\)".*/\1/p' config/demo-credentials.json)
OUT=$(mktemp)
dc()     { docker compose -p "$P" "$@"; }
sql()    { dc exec -T db psql -U catraca -d catraca -X -q -t -A -c "$1" </dev/null; }
field()  { sed -n "s/.*\"$1\":\"\([^\"]*\)\".*/\1/p"; }
int()    { curl -s -H "$T" -H "$J" "$@"; }
login()  { curl -s -D - -H "$T" -H "$J" -d "{\"email\":\"$1\",\"password\":\"$2\"}" "$WEB/internal/accounts/login" | tr -d '\r'; }
sid()    { sed -n 's/^set-cookie: \(sid=[^;]*\).*/\1/Ip'; }
RA=$(login organizador.a@catraca.test organizadorA-2026); A=$(echo "$RA" | sid); ORG=$(echo "$RA" | field userId)
B=$(login organizador.b@catraca.test organizadorB-2026 | sid)
RP=$(login participante@catraca.test participante-2026); PART=$(echo "$RP" | sid); PUID=$(echo "$RP" | field userId)
# draft <lotação>; mkev <lotação>: rascunho e publicado, preço 100,00
draft()  { int -X POST $WEB/internal/events -d "{\"actorId\":\"$ORG\",\"name\":\"Painel $RANDOM\",\"venue\":\"Bar\",\"startsAt\":\"2030-06-01T20:00\",\"capacity\":$1,\"price\":\"100.00\"}" | field id; }
mkev()   { local id; id=$(draft $1); int -X POST $WEB/internal/events/$id/publish -d "{\"actorId\":\"$ORG\"}" >/dev/null; echo $id; }
edit()   { int -o /dev/null -w 'editar: %{http_code}\n' -X PATCH $WEB/internal/events/$1 -d "{\"actorId\":\"$ORG\",$2}"; }
cancel() { int -o /dev/null -w 'cancelar: %{http_code}\n' -X POST $WEB/internal/events/$1/cancel -d "{\"actorId\":\"$ORG\"}"; }
# keep <ingresso>: segura o pendente (a autorização nunca vence), para nada depender de quanto o roteiro demora
keep()   { sql "UPDATE gateway_authorizations SET due_at='infinity' WHERE id=(SELECT authorization_id FROM tickets WHERE id='$1')"; }
waitst() { [ -n "$1" ] || { echo 'compra sem ticketId'; return 1; }; for i in $(seq 100); do [ "$(sql "SELECT status FROM tickets WHERE id='$1'")" = $2 ] && return 0; sleep 0.2; done; echo "ingresso $1 não chegou a $2"; return 1; }
# api <evento> <final> <status>: compra pela API de parceiros; web <...>: compra pela vitrine (conta). Definem TID. Chame sem $( ).
api()    { TID=$(curl -s -H "X-Api-Key: $KEY" -H "$J" -d "{\"buyerEmail\":\"painel@example.com\",\"cardNumber\":\"400000000000$2\"}" $WEB/api/partner/events/$1/purchases | field ticketId); waitst $TID $3; }
web()    { TID=$(int -X POST $WEB/internal/tickets/purchase -d "{\"channel\":\"storefront\",\"participantId\":\"$PUID\",\"eventId\":\"$1\",\"cardNumber\":\"400000000000$2\"}" | field ticketId); waitst $TID $3; }
door()   { int -o /dev/null -w 'check-in: %{http_code}\n' -X POST $WEB/internal/tickets/$2/check-in -d "{\"eventId\":\"$1\"}"; }
tid()    { grep -o "data-testid=\"$1\"[^>]*>[^<]*" | sed 's/.*>//' | paste -sd'|' -; }
secs()   { grep -o 'data-section-id="[^"]*"' | cut -d'"' -f2 | tr '\n' ' '; }
nums()   { local k; for k in confirmed pending checkins seats revenue refunded; do printf '%s=[%s] ' $k "$(tid dashboard-$k < $1)"; done; echo; }
# panel <evento> [caminho extra]: status e os seis números da página do dono
panel()  { printf '%s ' "$(curl -s -o $OUT -w '%{http_code}' -H "Cookie: $A" "$WEB/manage/events/$1$2")"; nums $OUT; }
echo "${A:+A} ${B:+B} ${PART:+P} ${ORG:+ORG} ${PUID:+PUID}"
```
Esperado: `A B P ORG PUID`.

## 3. Itens verificáveis por comando
Nas saídas de `panel`, a ordem é Confirmados, Pendentes, Check-ins, Vagas disponíveis, Receita, Estornados. Abaixo os valores aparecem abreviados como `c/p/ci/v/receita/e`.

### V01: cenário do passo 9, seção na página (A01, XC-F09-F02, XC-F09-F05, B1, B2)
```sh
E1=$(mkev 3); panel $E1
api $E1 0001 confirmed; T1=$TID; api $E1 0001 confirmed; T2=$TID
edit $E1 '"price":"150.00"'; api $E1 0001 confirmed; T3=$TID
panel $E1; secs < $OUT; echo
for k in confirmed pending checkins seats revenue refunded; do grep -o "data-testid=\"dashboard-$k\"" $OUT | wc -l; done | tr '\n' ' '; echo
grep -c '/dashboard"' $OUT
```
Esperado: `200` com `0/0/0/3/R$ 0,00/0`; `editar: 200`; `200` com `3/0/0/0/R$ 350,00/0`; as seções começam por `dashboard`; `1 1 1 1 1 1`; `0` (nenhum formulário aponta para o painel).

### V02: check-in não tira de Confirmados; endereço da seção (A02, B3)
```sh
door $E1 $T1; panel $E1; panel $E1 /dashboard
curl -s -o /dev/null -w '%{http_code}\n' -X POST -H "Cookie: $A" -H "Origin: $WEB" $WEB/manage/events/$E1/dashboard
```
Esperado: `check-in: 200`; duas vezes `200` com `3/0/1/0/R$ 350,00/0`; `404`.

### V03: todos os status, dois canais, receita pelo valor pago (A03, A06, A07, XC-F09-F03)
```sh
E2=$(mkev 6)
api $E2 0001 confirmed; U1=$TID
edit $E2 '"price":"150.00"'; web $E2 0001 confirmed; U2=$TID
edit $E2 '"price":"999.99"'
api $E2 0003 pending; U3=$TID; keep $U3; api $E2 0002 declined; U4=$TID
door $E2 $U2; panel $E2
# oráculos: ingresso a ingresso, contagem direta, auditoria do núcleo e summary de F03
for t in $U1 $U2 $U3 $U4; do int $WEB/internal/tickets/$t | sed -n 's/.*"status":"\([a-z]*\)".*"checkedIn":\([a-z]*\).*"paidCents":\([0-9]*\).*"channel":"\([a-z]*\)".*/\1 \2 \3 \4/p'; echo; done
sql "SELECT status, channel, count(*), count(*) FILTER (WHERE checked_in), sum(paid_cents) FROM tickets WHERE event_id='$E2' GROUP BY 1,2 ORDER BY 1,2"
int $WEB/internal/audit/event/$E2; echo; int "$WEB/internal/tickets/summary?eventId=$E2"; echo
```
Esperado: `200` com `2/1/1/3/R$ 250,00/0`; ingresso a ingresso `confirmed false 10000 partner`, `confirmed true 15000 storefront`, `pending false 99999 partner`, `declined false 99999 partner`; o SQL, a auditoria e o `summary` concordam (2 confirmados, 1 pendente, 1 recusado, 1 check-in, 25000 pagos, 3 ocupadas; lotação 6, logo 3 vagas).

### V04: recarregar reflete a mudança (A07, A03, XC-F09-F02)
```sh
web $E2 0003 pending; U5=$TID; keep $U5; panel $E2
api $E2 0002 declined; panel $E2
edit $E2 '"capacity":10'; panel $E2
```
Esperado: `200` com `2/2/1/2/R$ 250,00/0`; o mesmo depois do recusado (a vaga é liberada); `editar: 200` e `200` com `2/2/1/6/R$ 250,00/0`.

### V05: evento cancelado (A03, A04, A05, XC-F09-F02)
```sh
E3=$(mkev 5); api $E3 0001 confirmed; V1=$TID; panel $E3; cancel $E3; panel $E3
E4=$(mkev 5); api $E4 0001 confirmed; V2=$TID; door $E4 $V2; panel $E4; cancel $E4; panel $E4
sql "SELECT status, checked_in FROM tickets WHERE id='$V2'"
cancel $E2; panel $E2; secs < $OUT; echo
sql "SELECT status, count(*) FROM tickets WHERE event_id='$E2' GROUP BY 1 ORDER BY 1"
```
Esperado: `1/0/0/4/R$ 100,00/0`; `cancelar: 200`; `0/0/0/0/R$ 0,00/1`. Em E4: `check-in: 200`, `1/0/1/4/R$ 100,00/0`, `cancelar: 200`, `0/0/0/0/R$ 0,00/1`, `refunded|t`. Em E2: `cancelar: 200`, `0/0/0/0/R$ 0,00/2`, com `dashboard` nas seções; `cancelled|2`, `declined|2`, `refunded|2`.

### V06: rascunho (B1, XC-F09-F02)
```sh
D=$(draft 7); panel $D; secs < $OUT; echo; edit $D '"capacity":9'; panel $D
```
Esperado: `0/0/0/7/R$ 0,00/0`, seções começando por `dashboard`; `editar: 200`; `0/0/0/9/R$ 0,00/0`.

### V07: guarda (A08, XC-F09-F02, XC-F09-F05, R13)
```sh
NAME=$(int $WEB/internal/events/$E1 | field name)
full() { curl -s -i -H "Cookie: $1" "$WEB$2" | tr -d '\r' | grep -vi '^date:'; }
for who in "$B" "$PART"; do REF=$(full "$who" /rota-que-nao-existe); echo "$REF" | head -1
  for u in /manage/events/$E1 /manage/events/$E1/dashboard /manage/events/evt_zzzzzzzzzz /manage/events/evt_zzzzzzzzzz/dashboard; do
    [ "$(full "$who" $u)" = "$REF" ] && echo 404-IGUAL || echo "DIFERENTE $u"; done
  full "$who" /manage/events/$E1 | grep -c -e dashboard- -e 'R\$' -e "$NAME"
done
for u in /manage/events/$E1 /manage/events/$E1/dashboard; do curl -s -o $OUT -w '%{http_code} -> %{redirect_url}\n' "$WEB$u"; grep -c 'dashboard-' $OUT; done
```
Esperado: para B e para o participante: `HTTP/1.1 404 Not Found`, quatro `404-IGUAL` e `0`; para o visitante, nos dois endereços, `303 -> .../login?next=<caminho pedido, codificado>` e `0`.

### V08: um só instantâneo (A07, B4)
Uma sessão `psql` trava a tabela `tickets`. A página é pedida: a guarda e o painel leem o evento (publicado) e o painel para na contagem dos ingressos. A mesma sessão cancela o evento por SQL (o efeito de ADR 0003, numa só transação) e comita. O prazo de trava do produto é 5 s: se a máquina demorar mais que isso entre os passos, a página responde erro; repita o bloco (cada vez usa um evento novo). Não use o cancelamento do produto aqui, porque ele esperaria a trava.
```sh
E=$(mkev 5); api $E 0001 confirmed; api $E 0003 pending; keep $TID
FIFO=$(mktemp -u); mkfifo $FIFO; dc exec -T db psql -U catraca -d catraca -X -q -v ON_ERROR_STOP=1 < $FIFO >/dev/null & HOLDER=$!; exec 9> $FIFO
echo "BEGIN; LOCK TABLE tickets IN ACCESS EXCLUSIVE MODE;" >&9
for i in $(seq 60); do [ "$(sql "SELECT count(*) FROM pg_locks l JOIN pg_class c ON c.oid=l.relation WHERE c.relname='tickets' AND l.mode='AccessExclusiveLock' AND l.granted")" = 1 ] && break; done
RACE=$(mktemp); curl -s -o $RACE -w '%{http_code}\n' -H "Cookie: $A" $WEB/manage/events/$E 9>&- > $RACE.c & REQ=$!
for i in $(seq 40); do [ "$(sql "SELECT count(*) FROM pg_stat_activity WHERE datname='catraca' AND wait_event_type='Lock' AND query LIKE '%FILTER (WHERE status = %'")" = 1 ] && echo PAINEL-PARADO && break; done
echo "UPDATE events SET state='cancelled', cancelled_at=now() WHERE id='$E'; UPDATE tickets SET status=CASE status WHEN 'confirmed' THEN 'refunded' ELSE 'cancelled' END, status_changed_at=now() WHERE event_id='$E' AND status IN ('confirmed','pending'); COMMIT;" >&9
exec 9>&-; wait $HOLDER $REQ; rm -f $FIFO
cat $RACE.c; nums $RACE; panel $E; rm -f $RACE $RACE.c
```
Esperado: `PAINEL-PARADO`; `200`; os números de **antes** do cancelamento, `1/1/0/3/R$ 100,00/0` (um painel misto daria `0/0/0/5/R$ 0,00/1`); na carga seguinte `200` com `0/0/0/0/R$ 0,00/1`.

### V09: modo padrão, tempos reais (XC-F09-F03)
As sessões abertas antes continuam no banco; a troca de perfil preserva os dados.
```sh
E=$(mkev 4); ./catraca up
TID=$(curl -s -H "X-Api-Key: $KEY" -H "$J" -d '{"buyerEmail":"painel@example.com","cardNumber":"4000000000000001"}' $WEB/api/partner/events/$E/purchases | field ticketId)
panel $E; waitst $TID confirmed; panel $E
curl -s -o /dev/null -w '%{http_code}\n' -H "$T" "$WEB/internal/tickets/summary?eventId=$E"
```
Esperado: `0/1/0/3/R$ 0,00/0` (antes da resposta do gateway, que leva de 2 a 4 s); depois `1/0/0/3/R$ 100,00/0`; `404`.

### V10: integridade
O V08 cancela por SQL com o mesmo efeito do produto, então a auditoria continua valendo.
```sh
./catraca audit; echo $?
rm -f $OUT
```
Esperado: `AUDITORIA OK` e `0`.

## 4. Gates e testes automatizados
Rode `./catraca gates` e `./catraca gates --full` (V11) e procure os arquivos na saída verbose. A F09 acrescenta uma seção à página de gestão da aplicação inteira.

| Item | Arquivo | O que prova | Critérios |
|---|---|---|---|
| V11 | os dois comandos | código 0, total de testes maior que 0, tetos de 5 e 25 min | F00-A06 |
| V12 | `tests/integration/f09-dashboard.test.ts` | aplicação inteira, banco próprio: passo 9; check-in; todos os status e os dois canais antes e depois do cancelamento, contra SQL direto e ingresso a ingresso; rascunho; guarda e chamada direta a `getDashboard`; cancelamento comitado entre as duas leituras, por barreira | A01 a A08, XC-F09-F03, XC-F09-F05, XC-F09-F02 (menos a alteração de lotação, ver seção 5), B1, B3, B4 |
| V13 | `src/modules/dashboard/dashboard.test.ts` | mapeamento com valores distintos, uma só chamada de `summary` depois do dono, vagas pela fórmula de F03, marcadores e formato da receita | A01, A04, A07, A08, B2 |

## 5. Cobertura
| Critério | Itens |
|---|---|
| F09-A01 | V01, V12, V13 |
| F09-A02 | V02, V12 |
| F09-A03 | V03, V04, V05, V12 |
| F09-A04 | V05, V12, V13 |
| F09-A05 | V05, V12 |
| F09-A06 | V03, V12 |
| F09-A07 | V03, V04, V08, V12, V13 |
| F09-A08 | V07, V12, V13 |
| XC-F09-F02 | V01, V04, V05, V06, V07, V12 |
| XC-F09-F03 | V03, V05, V09, V12 |
| XC-F09-F05 | V01, V07, V12 |

O XC-F09-F02 é aprovado quando as partes abaixo passam; a criação, a edição, a publicação e o cancelamento são sempre os de F02, por `/internal/events` (funções `draft`, `mkev`, `edit` e `cancel` da seção 2).

| Parte do XC-F09-F02 | Onde se observa |
|---|---|
| Rascunho: lotação de F02, antes e depois de alterada | V06 (7, depois 9 vagas) |
| Publicado: lotação menos ocupadas | V01 (primeiro `panel`: 3 vagas, sem ocupadas); V12 (passo 9 e todos os status) |
| Publicado: alteração de lotação vale na carga seguinte | V04 (de 6 para 10 com 4 ocupadas: de 2 para 6 vagas). O V12 não altera a lotação |
| Cancelado: 0 vagas com lotação maior que as ocupadas | V05 (E3: de 4 vagas para 0, sem ocupadas e com lotação 5); V12 |
| Outro organizador: nenhum número | V07 (B recebe o 404 de rota desconhecida); V12 (chamada direta a `getDashboard` devolve `not_found`, sem depender da guarda de F05) |

## 6. Escopo da branch
`git diff --stat a62de7d^1 a62de7d` (o que o merge do PR #12 trouxe, comparável de qualquer commit posterior), para o que é da F09, além do relatório de avaliação commitado na branch: `src/modules/dashboard/`, `tests/integration/f09-dashboard.test.ts`, `docs/engenharia/features/F09-painel/` e o registro `docs/governanca/registros/2026-11-29-f09-implementacao.md`. Sem mudança em `src/core/` nem em outro módulo.

## 7. Fora deste contrato
Telas de login e vitrine (F06), a tela de check-in (F08; aqui a marcação vem de F03), a tela de edição (F10; aqui a edição vem de `/internal/events`), o fluxo completo na main e as regras de venda, cancelamento e guarda, que são de F02, F03 e F05 (aqui só o encontro com o painel).
