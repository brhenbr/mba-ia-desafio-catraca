# F10: Edição de evento (interface): contrato de verificação

Dono: engenheiro (escreve); avaliador (executa). Autossuficiente: usa só o [PRD](../../../produto/prd.md) (seção 7, F10-A01 a A07 e F02-A03; seção 8, XC-F10-F02, XC-F10-F03 e XC-F10-F05), o [contratos.md](../../../arquitetura/software/contratos.md) (§2, §5, §10, §13, §14 e §15), o [README](../../../../README.md), o `AGENTS.md` e o código do commit.

## 0. Comportamento sob avaliação
Além do que está em contratos.md §10 (seção `eventedit`, `GET` e `POST /manage/events/:eventId/eventedit`, sem regra própria), §13 (campos, 303, 422, valores do formulário), §14 (`edit-form`, `section`) e §15 (textos):

| # | Comportamento |
|---|---|
| B1 | A seção `eventedit` (`order` 30) existe em rascunho e publicado, com `edit-form` preenchido com os valores atuais e o texto "Vagas ocupadas: N. A lotação não pode ficar abaixo desse número.". Em cancelado não há a seção nem `edit-form` |
| B2 | O preço vem sem separador de milhar (`1000000,00`); reenviar o formulário como veio é aceito |
| B3 | Campo omitido mantém o valor; campo enviado vazio é inválido. Só os cinco campos de §13 são lidos (`ownerId`, `state`, `id` e outros são ignorados). Envio sem campo é uma edição vazia (303, se o estado atual for válido) |
| B4 | No 422 o formulário reexibe o enviado (e o valor atual do que não foi enviado). Nada é salvo, nem os campos válidos do mesmo envio |
| B5 | O estado final é validado inteiro por F02: com a data do evento já passada, qualquer edição pede data futura |
| B6 | Em cancelado: `POST`, com dados válidos ou não, dá 422 com `form-error` "Evento cancelado: edição indisponível", no topo da página, sem `edit-form`; `GET .../eventedit` dá 200 com o mesmo texto fora de `form-error` |
| B7 | O `N` da mensagem de lotação é a contagem de ocupadas lida logo depois da recusa |
| B8 | `57014` ou `55P03` na operação de edição: 503 com "A alteração não foi salva", sem nova tentativa. Falhas em outra etapa não usam essa página |

## 1. Pré-requisitos de ambiente
- Docker (Compose v2, daemon ativo), Git, `curl` e `bash` (Linux, macOS ou WSL); Node não é necessário no host. Comandos a partir da raiz, em clone limpo no commit da passagem.
- Havendo outros ambientes na máquina, exporte antes `CATRACA_PROJECT`, `CATRACA_PORT`, `CATRACA_GATE_PROJECT` e `CATRACA_GATE_PORT` com valores próprios, passe sempre `-p` ao `docker compose` e rode os gates como `flock /tmp/catraca-gates.lock ./catraca gates`.
- **Relógio.** Os prazos do banco usam o relógio de parede. Antes de começar, rode o bloco abaixo (precisa de `python3`; dura 70 s); saída vazia é o esperado. Com saltos, um 503 ou um prazo de trava vencido muito antes de 5 s não vale: repita o item. Ninguém altera o relógio do ambiente.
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
- Os blocos `sh` das seções 2 e 3 formam **uma sessão contínua de bash**. As telas de login podem não existir no commit avaliado: a sessão vem de `POST /internal/accounts/login` (perfil de teste), e os formulários são enviados como o navegador os envia (urlencoded, cookie e `Origin`).
- Nenhum item depende de o gateway responder numa janela: os pendentes ficam presos por 60 s e, quando preciso, são vencidos por SQL no banco de teste.

## 2. Preparação
```sh
./catraca reset && ./catraca up --test --delay 0001=300 --delay 0002=60000 --delay 0003=60000
WEB="http://localhost:${CATRACA_PORT:-18080}"; P="${CATRACA_PROJECT:-catraca}"
T='X-Test-Token: catraca-test-token'; J='Content-Type: application/json'
KEY=$(sed -n 's/.*"partnerApiKey": *"\([^"]*\)".*/\1/p' config/demo-credentials.json)
OUT=$(mktemp)
dc()     { docker compose -p "$P" "$@"; }
sql()    { dc exec -T db psql -U catraca -d catraca -X -q -t -A -c "$1" </dev/null; }
field()  { sed -n "s/.*\"$1\":\"\([^\"]*\)\".*/\1/p"; }
int()    { curl -s -H "$T" -H "$J" "$@"; }
signin() { curl -s -D - -o /dev/null -H "$T" -H "$J" -d "{\"email\":\"$1\",\"password\":\"$2\"}" "$WEB/internal/accounts/login" | tr -d '\r' | sed -n 's/^set-cookie: \(sid=[^;]*\).*/\1/Ip'; }
A=$(signin organizador.a@catraca.test organizadorA-2026)
B=$(signin organizador.b@catraca.test organizadorB-2026)
PART=$(signin participante@catraca.test participante-2026)
ORG=$(int -X POST $WEB/internal/accounts/login -d '{"email":"organizador.a@catraca.test","password":"organizadorA-2026"}' | field userId)
# draft <lotação> [preço]; mkev publica
draft()  { int -X POST $WEB/internal/events -d "{\"actorId\":\"$ORG\",\"name\":\"Edicao $RANDOM\",\"venue\":\"Bar\",\"startsAt\":\"2030-06-01T20:00\",\"capacity\":$1,\"price\":\"${2-100.00}\"}" | field id; }
mkev()   { local id; id=$(draft "$@"); int -X POST $WEB/internal/events/$id/publish -d "{\"actorId\":\"$ORG\"}" >/dev/null; echo $id; }
cancel() { int -o /dev/null -w 'cancelar: %{http_code}\n' -X POST $WEB/internal/events/$1/cancel -d "{\"actorId\":\"$ORG\"}"; }
waitst() { for i in $(seq 100); do [ "$(sql "SELECT status FROM tickets WHERE id='$1'")" = $2 ] && return 0; sleep 0.2; done; echo "ingresso $1 não chegou a $2"; return 1; }
buy()    { curl -s -H "X-Api-Key: $KEY" -H "$J" -d "{\"buyerEmail\":\"edicao@example.com\",\"cardNumber\":\"400000000000$2\"}" $WEB/api/partner/events/$1/purchases; }
# ticket <evento> <final do cartão> <status esperado>: define TID. Chame sem $( ).
ticket() { TID=$(buy $1 $2 | field ticketId); waitst $TID $3; }
due()    { sql "UPDATE gateway_authorizations SET due_at='-infinity' WHERE id=(SELECT authorization_id FROM tickets WHERE id='$1')"; }
linha()  { sql "SELECT name, venue, to_char(starts_at AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI'), capacity, price_cents, state FROM events WHERE id='$1'"; }
foto()   { sql "SELECT md5(e::text) FROM events e WHERE id='$1'"; }
ocup()   { sql "SELECT capacity, (SELECT count(*) FROM tickets t WHERE t.event_id=e.id AND t.status IN ('pending','confirmed')) FROM events e WHERE id='$1'"; }
vagas()  { curl -s -H "X-Api-Key: $KEY" $WEB/api/partner/events | grep -o "\"id\":\"$1\"[^}]*" | grep -o '"availableSeats":[0-9]*'; }
tid()    { grep -o "data-testid=\"$1\"[^>]*>[^<]*" | sed 's/.*>//' | paste -sd'|' -; }
secs()   { grep -o 'data-section-id="[^"]*"' | cut -d'"' -f2 | tr '\n' ' '; }
vals()   { sed -n '/data-testid="edit-form"/,/<\/form>/p' $OUT | grep -o 'name="[^"]*" value="[^"]*"' | sed 's/name="\([^"]*\)" value="\([^"]*\)"/\1=\2/' | paste -sd';' -; }
formn()  { grep -c 'data-testid="edit-form"' $OUT; }
page()   { local s; s=$(curl -s -o $OUT -w '%{http_code}' -H "Cookie: $2" "$WEB$1"); echo "$s erro=[$(tid form-error < $OUT)] form=$(formn)"; }
# edit <evento> <cookie> [campo=valor]...
edit()   { local ev=$1 who=$2 s f; shift 2; local d=(); for f in "$@"; do d+=(--data-urlencode "$f"); done
  s=$(curl -s -o $OUT -w '%{http_code} loc=%{redirect_url}' -X POST -H "Cookie: $who" -H "Origin: $WEB" "${d[@]}" "$WEB/manage/events/$ev/eventedit")
  echo "$s erro=[$(tid form-error < $OUT)] form=$(formn)"; }
echo "${A:+A} ${B:+B} ${PART:+P} ${ORG:+ORG}"
```
Esperado: `A B P ORG`.

## 3. Itens verificáveis por comando
`loc` é o destino do 303, `erro` o texto dos `form-error` e `form` a quantidade de `edit-form`.

### V01: a seção, os valores atuais e o reenvio (XC-F10-F05, B1, B2)
```sh
D=$(draft 7 1000000.00); page /manage/events/$D "$A"; secs < $OUT; echo; vals
E1=$(mkev 5); page /manage/events/$E1 "$A"; secs < $OUT; echo; vals
grep -c "method=\"post\" action=\"/manage/events/$E1/eventedit\"" $OUT; grep -o 'Vagas ocupadas: [0-9]*' $OUT
page /manage/events/$E1/eventedit "$A"
N=$(sql "SELECT name FROM events WHERE id='$D'"); L1=$(linha $D)
edit $D "$A" "name=$N" "location=Bar" "startsAt=2030-06-01T20:00" "capacity=7" "price=1000000,00"; [ "$(linha $D)" = "$L1" ] && echo IGUAL
```
Esperado: nos dois, `200 erro=[] form=1`, com `eventedit` nas seções (antes de `example`); valores do rascunho `name=Edicao <n>;location=Bar;startsAt=2030-06-01T20:00;capacity=7;price=1000000,00`; os de E1 com `capacity=5` e `price=100,00`; `1` e `Vagas ocupadas: 0`; `200 erro=[] form=1`; `303 loc=<WEB>/manage/events/<D> erro=[] form=0` e `IGUAL`.

### V02: lotação contra ocupadas, pela tela e pela operação (A01, A02)
```sh
E2=$(mkev 5); ticket $E2 0001 confirmed; ticket $E2 0003 pending
F=$(foto $E2); edit $E2 "$A" "name=Nao salva" capacity=1; vals; grep -o 'Vagas ocupadas: [0-9]*' $OUT
int -w ' %{http_code}\n' -X PATCH $WEB/internal/events/$E2 -d "{\"actorId\":\"$ORG\",\"capacity\":1}"
[ "$(foto $E2)" = "$F" ] && echo SEM-MUDANCA; ocup $E2
edit $E2 "$A" capacity=5; edit $E2 "$A" capacity=2; ocup $E2
edit $E2 "$A" capacity=3; ocup $E2; vagas $E2
```
Esperado: `422 loc= erro=[A lotação não pode ser menor que as vagas ocupadas (2)] form=1`; valores com `name=Nao salva` e `capacity=1`; `Vagas ocupadas: 2`; `{"error":"capacity_below_occupied"} 409`; `SEM-MUDANCA`; `5|2`; duas vezes `303` para E2; `2|2`; `303`; `3|2`; `"availableSeats":1`.

### V03: a recusa do gateway libera a vaga (A03)
```sh
E3=$(mkev 3); ticket $E3 0001 confirmed; ticket $E3 0002 pending; T3=$TID
edit $E3 "$A" capacity=1; due $T3; waitst $T3 declined; edit $E3 "$A" capacity=1; ocup $E3
```
Esperado: `422` com `(2)`; `303` para E3; `1|1`.

### V04: data de ontem e demais erros de R01 (A04, B3, B4)
```sh
E4=$(mkev 5); F=$(foto $E4); Y=$(date -u -d '-3 hours -1 day' +%Y-%m-%dT%H:%M)
edit $E4 "$A" "name=Outro" "startsAt=$Y" "price=1,00"; vals
for f in name= location= startsAt= capacity=0 capacity=2,5 capacity= price=0 price=1.000,00 price=; do echo "$f"; edit $E4 "$A" "$f"; done
edit $E4 "$A" name= location= startsAt= capacity=0 price=0
[ "$(foto $E4)" = "$F" ] && echo SEM-MUDANCA
```
(Em macOS, `Y` é `$(date -u -v-3H -v-1d +%Y-%m-%dT%H:%M)`.) Esperado: todas as linhas `422 ... form=1`. Para a data de ontem, `A data deve ser futura`, com `name=Outro;location=Bar;startsAt=<Y>;capacity=5;price=1,00`. No laço, na ordem: `Informe o nome`, `Informe o local`, `A data deve ser futura`, três vezes `Lotação deve ser um inteiro de 1 ou mais`, três vezes `Preço inválido (até 2 casas, maior que zero)`; com tudo inválido, `Informe o nome`; `SEM-MUDANCA`.

### V05: preço pela tela chega a F02; envio parcial e campos alheios (XC-F10-F02, B3)
```sh
E5=$(mkev 5); linha $E5
edit $E5 "$A" price=150,00; int $WEB/internal/events/$E5; echo; linha $E5; vagas $E5
curl -s -H "X-Api-Key: $KEY" $WEB/api/partner/events | grep -o "\"id\":\"$E5\"[^}]*" | grep -o '"priceCents":[0-9]*'
edit $E5 "$A" ownerId=intruso owner_id=intruso state=cancelled id=evt_zzzzzzzzzz; linha $E5; sql "SELECT owner_id='$ORG' FROM events WHERE id='$E5'"
edit $E5 "$A" "name=Nome novo" "location=Praça" "startsAt=2031-01-02T21:30" capacity=8 price=99.9; linha $E5
```
Esperado: a primeira `linha` termina em `Bar|2030-06-01 23:00|5|10000|published`; `303`; JSON com `"priceCents":15000`; a mesma linha com `15000`; `"availableSeats":5`; `"priceCents":15000`; `303`, linha inalterada e `t`; `303` e `Nome novo|Praça|2031-01-03 00:30|8|9990|published` (a coluna de data é UTC).

### V06: preço novo só nas próximas compras (XC-F10-F03)
```sh
E6=$(mkev 3); ticket $E6 0001 confirmed; ticket $E6 0001 confirmed
edit $E6 "$A" price=150,00 capacity=3; ticket $E6 0001 confirmed
sql "SELECT sum(paid_cents) FROM tickets WHERE event_id='$E6' AND status='confirmed'"
int "$WEB/internal/tickets/summary?eventId=$E6"; echo
edit $E6 "$A" capacity=1; ocup $E6
```
Esperado: `303`; `35000`; resumo com `"confirmedPaidCents":35000`; `422` com `(3)`; `3|3`.

### V07: evento cancelado (A05, XC-F10-F02, B1, B6)
```sh
E7=$(mkev 5); cancel $E7; F=$(foto $E7)
page /manage/events/$E7 "$A"; secs < $OUT; echo
page /manage/events/$E7/eventedit "$A"; grep -c 'Evento cancelado: edição indisponível' $OUT
edit $E7 "$A" name=Alterado; secs < $OUT; echo
edit $E7 "$A" name= capacity=0; edit $E7 "$A"
int -w ' %{http_code}\n' -X PATCH $WEB/internal/events/$E7 -d "{\"actorId\":\"$ORG\",\"name\":\"Alterado\"}"
[ "$(foto $E7)" = "$F" ] && echo SEM-MUDANCA
```
Esperado: `200 erro=[] form=0` sem `eventedit` nas seções; `200 erro=[] form=0` e `1`; três vezes `422 loc= erro=[Evento cancelado: edição indisponível] form=0`, sem `eventedit` nas seções; `{"error":"event_cancelled"} 409`; `SEM-MUDANCA`.

### V08: guarda e dono (A07, XC-F10-F05, R13)
```sh
E8=$(mkev 5); F=$(foto $E8)
full() { curl -s -i -X $1 -H "Cookie: $2" -H "Origin: $WEB" --data-urlencode 'name=Invadido' --data-urlencode 'capacity=9' "$WEB$3" | tr -d '\r' | grep -vi '^date:'; }
REF=$(full POST "$B" /rota-que-nao-existe); echo "$REF" | head -1
for who in "$B" "$PART"; do for u in /manage/events/$E8/eventedit /manage/events/evt_zzzzzzzzzz/eventedit; do
  [ "$(full POST "$who" $u)" = "$REF" ] && echo "POST 404-IGUAL" || echo "POST DIFERENTE $u"; done
  for u in /manage/events/$E8 /manage/events/$E8/eventedit; do curl -s -o $OUT -w '%{http_code}' -H "Cookie: $who" $WEB$u; echo " menções=$(grep -c 'edit-form\|eventedit' $OUT)"; done
done
curl -s -o /dev/null -w '%{http_code} -> %{redirect_url}\n' -X POST -H "Origin: $WEB" --data-urlencode 'capacity=9' $WEB/manage/events/$E8/eventedit
curl -s -o /dev/null -w '%{http_code}\n' -X POST -H "Cookie: $A" --data-urlencode 'capacity=9' $WEB/manage/events/$E8/eventedit
curl -s -o /dev/null -w '%{http_code}\n' -X POST -H "Cookie: $A" -H 'Origin: http://evil.example' --data-urlencode 'capacity=9' $WEB/manage/events/$E8/eventedit
BID=$(int -X POST $WEB/internal/accounts/login -d '{"email":"organizador.b@catraca.test","password":"organizadorB-2026"}' | field userId)
int -w ' %{http_code}\n' -X PATCH $WEB/internal/events/$E8 -d "{\"actorId\":\"$BID\",\"capacity\":9}"
[ "$(foto $E8)" = "$F" ] && echo SEM-MUDANCA
```
Esperado: `HTTP/1.1 404 Not Found`; para B e para o participante: duas linhas `POST 404-IGUAL` e duas `404 menções=0`; visitante `303 -> .../login?next=%2Fmanage%2Fevents%2F<E8>`; `403` duas vezes; `{"error":"not_found"} 404`; `SEM-MUDANCA`.

### V09: redução e compra simultâneas, ordem forçada e 50 rodadas (A06)
A barreira é uma sessão `psql` que retém a linha do evento. O segundo lado só parte depois de o banco mostrar o primeiro parado na trava, e a fila da trava respeita a ordem de chegada. O prazo de trava do produto é 5 s: se a máquina demorar mais que isso entre os passos (503), repita com um evento novo.
```sh
waiters() { for i in $(seq 60); do [ "$(sql "SELECT count(*) FROM pg_stat_activity WHERE datname='catraca' AND wait_event_type='Lock'")" -ge $1 ] && return 0; done; echo "não vi $1 sessão(ões) paradas"; return 1; }
hold() { FIFO=$(mktemp -u); mkfifo $FIFO; dc exec -T db psql -U catraca -d catraca -X -q < $FIFO > /dev/null & HOLDER=$!; exec 9> $FIFO
  echo "BEGIN; SELECT id FROM events WHERE id='$1' FOR UPDATE;" >&9
  for i in $(seq 60); do [ "$(sql "SELECT count(*) FROM pg_stat_activity WHERE datname='catraca' AND state='idle in transaction' AND query LIKE '%FOR UPDATE%' AND query LIKE '%$1%'")" = 1 ] && return 0; done; echo "a barreira não subiu"; return 1; }
release() { echo "ROLLBACK;" >&9; exec 9>&-; wait $HOLDER; rm -f $FIFO; }
reduz() { curl -s -o $2 -w '%{http_code}' -X POST -H "Cookie: $A" -H "Origin: $WEB" --data-urlencode capacity=4 "$WEB/manage/events/$1/eventedit" > $2.s; }
compra() { curl -s -o $2 -w '%{http_code}' -H "X-Api-Key: $KEY" -H "$J" -d '{"buyerEmail":"edicao@example.com","cardNumber":"4000000000000003"}' $WEB/api/partner/events/$1/purchases > $2.s; }
cheio() { local e i; e=$(mkev 5); for i in 1 2 3 4; do buy $e 0003 > /dev/null; done; echo $e; }
desfecho() { echo "edição=$(cat $1.s) [$(tid form-error < $1)] compra=$(cat $2.s) $(grep -o sold_out $2) lotação|ocupadas=$(ocup $3)"; }
for first in reduz compra; do
  second=compra; [ $first = compra ] && second=reduz
  E=$(cheio); R=$(mktemp); C=$(mktemp); declare -A O=([reduz]=$R [compra]=$C); hold $E
  $first $E ${O[$first]} 9>&- & P1=$!; waiters 1
  $second $E ${O[$second]} 9>&- & P2=$!; waiters 2
  release; wait $P1 $P2; echo "primeiro=$first"; desfecho $R $C $E
done
IDS=; : > /tmp/f10-rodadas.$$
for round in $(seq 50); do
  E=$(cheio); IDS="$IDS${IDS:+,}'$E'"; R=$(mktemp); C=$(mktemp)
  if [ $((round % 2)) = 0 ]; then reduz $E $R & compra $E $C & else compra $E $C & reduz $E $R & fi; wait
  desfecho $R $C $E >> /tmp/f10-rodadas.$$; rm -f $R $R.s $C $C.s
done
sort /tmp/f10-rodadas.$$ | uniq -c; rm -f /tmp/f10-rodadas.$$
sql "SELECT count(*) FROM events e WHERE e.id IN ($IDS) AND (SELECT count(*) FROM tickets t WHERE t.event_id=e.id AND t.status IN ('pending','confirmed')) > e.capacity"
```
Esperado: `primeiro=reduz`: `edição=303 [] compra=409 sold_out lotação|ocupadas=4|4`; `primeiro=compra`: `edição=422 [A lotação não pode ser menor que as vagas ocupadas (5)] compra=202  lotação|ocupadas=5|5`. Nas 50 rodadas, **só** essas duas linhas (a proporção entre elas é livre e as contagens somam 50) e `0` violações. A amostragem **durante** a corrida está no teste automatizado (V13).

### V10: cancelamento entre a guarda e a edição (A05, R11)
O cancelamento real começa primeiro e para na linha retida, sem comitar; a guarda da edição ainda lê o evento publicado, e a edição para atrás dele.
```sh
E=$(mkev 5); R=$(mktemp); hold $E
cancel $E 9>&- > $R.c & P1=$!; waiters 1
edit $E "$A" "name=Tarde demais" > $R 9>&- & P2=$!; waiters 2
release; wait $P1 $P2; cat $R.c $R; linha $E; rm -f $R $R.c
```
Esperado: `cancelar: 200`; `422 loc= erro=[Evento cancelado: edição indisponível] form=0`; a linha com o nome `Edicao <n>`, lotação 5 e `cancelled`.

### V11: prazo de trava vencido (B8)
A linha fica retida até a resposta chegar (cerca de 5 s).
```sh
E=$(mkev 5); F=$(foto $E); hold $E
curl -s -o $OUT -w '%{http_code}\n' -X POST -H "Cookie: $A" -H "Origin: $WEB" --data-urlencode capacity=9 $WEB/manage/events/$E/eventedit
grep -c 'A alteração não foi salva' $OUT; release; [ "$(foto $E)" = "$F" ] && echo SEM-MUDANCA; edit $E "$A" capacity=9
```
Esperado: `503`; `1`; `SEM-MUDANCA`; `303`.

### V12: modo padrão
A troca de perfil preserva os dados e as sessões.
```sh
E=$(mkev 2); ./catraca up
page /manage/events/$E "$A"; edit $E "$A" capacity=3 price=150,00; vagas $E
curl -s -o /dev/null -w '%{http_code}\n' -H "$T" $WEB/internal/events/$E
```
Esperado: `200 erro=[] form=1`; `303`; `"availableSeats":3`; `404`.

### V13: integridade
```sh
./catraca audit; echo $?
rm -f $OUT
```
Esperado: `AUDITORIA OK` e `0`.

## 4. Gates e testes automatizados
Rode `./catraca gates` e `./catraca gates --full` e procure os arquivos na saída verbose.

| Item | Arquivo | O que prova | Critérios |
|---|---|---|---|
| V14 | os dois comandos | código 0, total de testes maior que 0, tetos de 5 e 25 min | F00-A06 |
| V15 | `tests/integration/f10-edit.test.ts` | aplicação inteira, banco próprio: seção e valores; guarda e operação com outro ator; R01 pela tela; envio parcial e campos alheios; R03 com ingressos reais; recusa do gateway; valor pago; cancelado, inclusive entre a guarda e a edição por barreira; redução e compra nas duas ordens por barreira, e rodadas livres com amostragem do invariante (10 no rápido, 50 no completo) | A01 a A07, os três XC |
| V16 | `src/modules/eventedit/eventedit.test.ts` | conversão do formulário; 303, 503, 500, 404 e 422 da rota; cancelamento comitado depois da recusa | B2, B3, B4, B6, B8 |

## 5. Cobertura
| Critério | Itens |
|---|---|
| F10-A01 | V02, V15 |
| F10-A02 | V02, V15 |
| F10-A03 | V03, V15 |
| F10-A04 | V04, V15 |
| F10-A05 | V07, V10, V15, V16 |
| F10-A06 | V09, V15 |
| F10-A07 | V08, V15 |
| XC-F10-F02 | V05, V07, V15 |
| XC-F10-F03 | V06, V15 |
| XC-F10-F05 | V01, V08, V15 |

## 6. Escopo da branch
`git diff --stat origin/main...HEAD` lista só `src/modules/eventedit/`, `tests/integration/f10-edit.test.ts`, `tests/support/f10-edit.ts` (novo), `docs/engenharia/features/F10-edicao/`, o registro `docs/governanca/registros/2026-11-29-f10-implementacao.md` e **uma** asserção de `tests/integration/f08-checkin.test.ts`, que exigia a lista exata de seções e passou a conferir só a presença e a ordem de `checkin` e `example`.

## 7. Fora deste contrato
Telas de cadastro e login (F06), painel (F09, inclusive os números do passo 9 na tela), vitrine, e as regras de venda, cancelamento, edição e da guarda em si, que são de F02, F03 e F05 (aqui o encontro delas com a tela).
