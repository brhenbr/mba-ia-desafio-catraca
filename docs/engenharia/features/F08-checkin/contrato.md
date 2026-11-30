# F08: Check-in: contrato de verificação

Dono: engenheiro (escreve); avaliador (executa). Autossuficiente: usa só o [PRD](../../../produto/prd.md) (seção 7, F08-A01 a A10; seção 8, XC-F08-F03, XC-F08-F05 e XC-F08-F02), o [contratos.md](../../../arquitetura/software/contratos.md) (§5, §8, §13, §14 e §15), o [README](../../../../README.md), o `AGENTS.md` e o código do commit.

## 0. Comportamento sob avaliação
Além do que está em contratos.md §8 (operação `checkIn`, ordem das regras, as cinco mensagens, rota `POST /manage/events/:eventId/checkin` com o campo `code`, 200 com a mensagem em `checkin-message`, 422 com `form-error` "Informe o código" para código vazio, marcador `checkin-form`):

| # | Comportamento |
|---|---|
| B1 | A seção `checkin` (`order` 20) está sempre disponível, em rascunho, publicado e cancelado. Em rascunho há formulário e qualquer código é inválido para o evento |
| B2 | O código é aparado e convertido para maiúsculas. Não é repetido na página de resposta. Só com espaços conta como vazio |
| B3 | Cada página tem **no máximo um** `checkin-message`. Na resposta a um envio, é o resultado. Em evento cancelado sem resultado (carga da página, ou 422 de código vazio), é "Evento cancelado" no lugar do campo |
| B4 | Em evento cancelado não há `checkin-form`. Se o resultado de um envio for outro (código inválido), o `checkin-message` é o resultado e o lugar do campo traz o texto "Check-in encerrado." |
| B5 | Código vazio dá 422 também em evento cancelado, sem executar o check-in |
| B6 | `GET /manage/events/:eventId/checkin` responde 200 com a página de gestão (o endereço que fica no navegador após o envio), sob a mesma guarda |
| B7 | `57014` ou `55P03` na operação de check-in: 503 com "A entrada não foi registrada", sem nova tentativa e sem marca. Falhas depois da marcação não usam essa página |
| B8 | Um ingresso já utilizado, informado enquanto o cancelamento do evento ainda não foi comitado, responde "Ingresso já utilizado" (a resposta é anterior ao cancelamento); depois do commit, "Evento cancelado" |

Ingresso `cancelled` ou `refunded` em evento **não** cancelado não é produzido pelo produto (auditoria A5); a parte correspondente de F08-A03 é verificada em V11 forçando o estado no banco de teste.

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
signin() { curl -s -D - -o /dev/null -H "$T" -H "$J" -d "{\"email\":\"$1\",\"password\":\"$2\"}" "$WEB/internal/accounts/login" | tr -d '\r' | sed -n 's/^set-cookie: \(sid=[^;]*\).*/\1/Ip'; }
A=$(signin organizador.a@catraca.test organizadorA-2026)
B=$(signin organizador.b@catraca.test organizadorB-2026)
PART=$(signin participante@catraca.test participante-2026)
ORG=$(int -X POST $WEB/internal/accounts/login -d '{"email":"organizador.a@catraca.test","password":"organizadorA-2026"}' | field userId)
draft()  { int -X POST $WEB/internal/events -d "{\"actorId\":\"$ORG\",\"name\":\"Porta $RANDOM\",\"venue\":\"Bar\",\"startsAt\":\"2030-06-01T20:00\",\"capacity\":10,\"price\":\"100.00\"}" | field id; }
mkev()   { local id; id=$(draft); int -X POST $WEB/internal/events/$id/publish -d "{\"actorId\":\"$ORG\"}" >/dev/null; echo $id; }
cancel() { int -o /dev/null -w 'cancelar: %{http_code}\n' -X POST $WEB/internal/events/$1/cancel -d "{\"actorId\":\"$ORG\"}"; }
waitst() { for i in $(seq 100); do [ "$(sql "SELECT status FROM tickets WHERE id='$1'")" = $2 ] && return 0; sleep 0.2; done; echo "ingresso $1 não chegou a $2"; return 1; }
# ticket <evento> <final do cartão> <status esperado>: define TID e CODE. Chame sem $( ).
ticket() { local r; r=$(curl -s -H "X-Api-Key: $KEY" -H "$J" -d "{\"buyerEmail\":\"porta@example.com\",\"cardNumber\":\"400000000000$2\"}" $WEB/api/partner/events/$1/purchases); TID=$(echo "$r" | field ticketId); CODE=$(echo "$r" | field code); waitst $TID $3; }
apitk()  { curl -s -H "X-Api-Key: $KEY" $WEB/api/partner/tickets/$1; echo; }
marca()  { sql "SELECT status, checked_in, coalesce(checked_in_at::text,'-') FROM tickets WHERE id='$1'"; }
tid()    { grep -o "data-testid=\"$1\"[^>]*>[^<]*" | sed 's/.*>//' | paste -sd'|' -; }
secs()   { grep -o 'data-section-id="[^"]*"' | cut -d'"' -f2 | tr '\n' ' '; }
show()   { echo "$1 msg=[$(tid checkin-message < $OUT)] erro=[$(tid form-error < $OUT)] campo=$(grep -c 'data-testid="checkin-form"' $OUT)"; }
page()   { local s; s=$(curl -s -o $OUT -w '%{http_code}' -H "Cookie: $2" "$WEB$1"); show $s; }
# door <evento> <código> [cookie]; imprime status, mensagens e quantidade de checkin-form
door()   { local s; s=$(curl -s -o $OUT -w '%{http_code}' -X POST -H "Cookie: ${3-$A}" -H "Origin: $WEB" --data-urlencode "code=$2" "$WEB/manage/events/$1/checkin"); show $s; }
echo "${A:+A} ${B:+B} ${PART:+P} ${ORG:+ORG}"
```
Esperado: `A B P ORG`.

## 3. Itens verificáveis por comando
Nas saídas, `msg` é o texto dos `checkin-message`, `erro` o dos `form-error` e `campo` a quantidade de `checkin-form`.

### V01: seção e as mensagens (XC-F08-F05, XC-F08-F03, A01, A03, A04, A05)
```sh
E1=$(mkev)
page /manage/events/$E1 "$A"; secs < $OUT; echo; grep -o 'action="/manage/events/[^"]*/checkin"' $OUT; grep -c 'name="code"' $OUT
ticket $E1 0001 confirmed; C1=$CODE; T1=$TID
ticket $E1 0003 pending;   C2=$CODE; T2=$TID
ticket $E1 0002 declined;  C3=$CODE; T3=$TID
sql "UPDATE gateway_authorizations SET due_at='infinity' WHERE id=(SELECT authorization_id FROM tickets WHERE id='$T2')"
apitk $T1
door $E1 $C1; grep -c "$C1" $OUT; apitk $T1; M1=$(marca $T1); echo "$M1"
door $E1 $C1; [ "$(marca $T1)" = "$M1" ] && echo MARCA-IGUAL
door $E1 $C2; door $E1 $C3; marca $T2; marca $T3
door $E1 ZZZZZZZZ; door $E1 "${C1}9"; door $E1 "' OR 1=1 --"
page /manage/events/$E1/checkin "$A"; secs < $OUT; echo
```
Esperado, em ordem: `200 msg=[] erro=[] campo=1`, seções com `checkin` (antes de `example`), o `action` de E1 e `1`; `apitk` com `confirmed` e `checkedIn:false`; `200 msg=[Entrada liberada] erro=[] campo=1`, `0`, `checkedIn:true`, `confirmed|t|<instante>`; `200 msg=[Ingresso já utilizado]` e `MARCA-IGUAL`; duas vezes `200 msg=[Ingresso não confirmado]`, `pending|f|-` e `declined|f|-`; três vezes `200 msg=[Ingresso inválido para este evento]`; `200 msg=[] erro=[] campo=1` com `checkin`.

### V02: ingresso de outro evento, inclusive cancelado (A06)
```sh
E2=$(mkev); ticket $E2 0001 confirmed; C4=$CODE; T4=$TID
door $E1 $C4; cancel $E2; door $E1 $C4; marca $T4
E5=$(mkev); cancel $E5; door $E5 $C4
D=$(draft); door $D $C4; page /manage/events/$D "$A"
```
Esperado: `200 msg=[Ingresso inválido para este evento] erro=[] campo=1`; `cancelar: 200`; a mesma linha de novo; `refunded|f|-`; `cancelar: 200`; em E5 (cancelado) `200 msg=[Ingresso inválido para este evento] erro=[] campo=0`; no rascunho, a mesma mensagem com `campo=1`; a página do rascunho, `200 msg=[] erro=[] campo=1`.

### V03: evento cancelado (A02, A07, A10, XC-F08-F02)
```sh
E3=$(mkev); ticket $E3 0001 confirmed; C5=$CODE; T5=$TID; ticket $E3 0001 confirmed; C6=$CODE; T6=$TID; ticket $E3 0003 pending; C7=$CODE; T7=$TID
door $E3 $C5; M5=$(marca $T5); cancel $E3
page /manage/events/$E3 "$A"; secs < $OUT; echo; grep -c 'Check-in encerrado' $OUT
door $E3 $C6; door $E3 $C5; door $E3 $C7; door $E3 ZZZZZZZZ; grep -c 'Check-in encerrado' $OUT
echo "$M5"; marca $T5; marca $T6; marca $T7; apitk $T5; apitk $T6
```
Esperado: `200 msg=[Entrada liberada] erro=[] campo=1`; `cancelar: 200`; `200 msg=[Evento cancelado] erro=[] campo=0` com `checkin` nas seções e `0`; três vezes `200 msg=[Evento cancelado] erro=[] campo=0`; `200 msg=[Ingresso inválido para este evento] erro=[] campo=0` e `1`; `confirmed|t|X`, depois `refunded|t|X` com o **mesmo** instante `X`; `refunded|f|-`; `cancelled|f|-`; T5 `refunded` com `checkedIn:true`; T6 `refunded` com `checkedIn:false`.

### V04: guarda (A09, XC-F08-F05, R13)
```sh
E4=$(mkev); ticket $E4 0001 confirmed; C8=$CODE; T8=$TID
full() { curl -s -i -X $1 -H "Cookie: $2" -H "Origin: $WEB" --data-urlencode "code=$C8" "$WEB$3" | tr -d '\r' | grep -vi '^date:'; }
REF=$(full POST "$B" /rota-que-nao-existe); echo "$REF" | head -1
for who in "$B" "$PART"; do for u in /manage/events/$E4/checkin /manage/events/evt_zzzzzzzzzz/checkin; do
  [ "$(full POST "$who" $u)" = "$REF" ] && echo "POST 404-IGUAL" || echo "POST DIFERENTE $u"; done
  curl -s -H "Cookie: $who" $WEB/manage/events/$E4 | grep -c 'checkin'
done
for who in "$B" "$PART"; do curl -s -o /dev/null -w '%{http_code}\n' -H "Cookie: $who" $WEB/manage/events/$E4/checkin; done
curl -s -o /dev/null -w '%{http_code} -> %{redirect_url}\n' -X POST -H "Origin: $WEB" --data-urlencode "code=$C8" $WEB/manage/events/$E4/checkin
curl -s -o /dev/null -w '%{http_code}\n' -X POST -H "Cookie: $A" --data-urlencode "code=$C8" $WEB/manage/events/$E4/checkin
curl -s -o /dev/null -w '%{http_code}\n' -X POST -H "Cookie: $A" -H 'Origin: http://evil.example' --data-urlencode "code=$C8" $WEB/manage/events/$E4/checkin
marca $T8
```
Esperado: `HTTP/1.1 404 Not Found`; para B e para o participante: duas linhas `POST 404-IGUAL` e `0`; `404` duas vezes; visitante `303 -> .../login?next=%2Fmanage%2Fevents%2F<E4>`; `403` duas vezes; `confirmed|f|-`.

### V05: código vazio e normalização (contratos §13 e §15; B2, B5)
```sh
door $E4 ""; door $E4 "    "; marca $T8
door $E4 "  $(echo $C8 | tr 'A-Z' 'a-z')  "
door $E3 ""
```
Esperado: duas vezes `422 msg=[] erro=[Informe o código] campo=1`; `confirmed|f|-`; `200 msg=[Entrada liberada] erro=[] campo=1`; em E3 (cancelado) `422 msg=[Evento cancelado] erro=[Informe o código] campo=0`.

### V06: dois e dez envios simultâneos (A08)
A barreira é uma sessão `psql` que retém a linha do ingresso; os envios só são liberados depois de o banco mostrá-los parados na trava. O prazo de trava do produto é 5 s: se um envio responder 503 porque a máquina demorou mais que isso entre os passos, repita com um ingresso novo.
```sh
waiters() { for i in $(seq 60); do [ "$(sql "SELECT count(*) FROM pg_stat_activity WHERE datname='catraca' AND wait_event_type='Lock'")" -ge $1 ] && return 0; done; echo "não vi $1 sessão(ões) paradas"; return 1; }
hold() { FIFO=$(mktemp -u); mkfifo $FIFO; dc exec -T db psql -U catraca -d catraca -X -q < $FIFO > /dev/null & HOLDER=$!; exec 9> $FIFO
  echo "BEGIN; SELECT id FROM tickets WHERE id='$1' FOR UPDATE;" >&9
  for i in $(seq 60); do [ "$(sql "SELECT count(*) FROM pg_stat_activity WHERE datname='catraca' AND state='idle in transaction' AND query LIKE '%FOR UPDATE%' AND query LIKE '%$1%'")" = 1 ] && return 0; done; echo "a barreira não subiu"; return 1; }
release() { echo "ROLLBACK;" >&9; exec 9>&-; wait $HOLDER; rm -f $FIFO; }
shot() { curl -s -X POST -H "Cookie: $A" -H "Origin: $WEB" --data-urlencode "code=$2" "$WEB/manage/events/$1/checkin" | tid checkin-message > $3; }
for n in 2 10; do
  E=$(mkev); ticket $E 0001 confirmed; hold $TID; D6=$(mktemp -d); PIDS=
  for i in $(seq $n); do shot $E $CODE $D6/$i 9>&- & PIDS="$PIDS $!"; done
  waiters $n; release; wait $PIDS
  echo "n=$n"; cat $D6/* | sort | uniq -c; marca $TID; rm -rf $D6
done
```
Esperado: para `n=2`, `1 Entrada liberada` e `1 Ingresso já utilizado`; para `n=10`, `1 Entrada liberada` e `9 Ingresso já utilizado`; nos dois, `confirmed|t|<instante>`.

### V07: cancelamento entre o início e o fim da checagem (A07)
O cancelamento real começa primeiro e para na linha retida (sem comitar); o check-in começa depois, ainda lê evento publicado e ingresso confirmado, e para na mesma linha. Ao liberar, o cancelamento comita antes da marcação.
```sh
E=$(mkev); ticket $E 0001 confirmed; R7=$(mktemp); hold $TID
cancel $E 9>&- > $R7.c & P1=$!; waiters 1
shot $E $CODE $R7 9>&- & P2=$!; waiters 2
release; wait $P1 $P2; cat $R7.c $R7; marca $TID; rm -f $R7 $R7.c
```
Esperado: `cancelar: 200`, `Evento cancelado`, `refunded|f|-`.

### V08: prazo de trava vencido não vira "entrada" nem erro enganoso (B7)
A linha fica retida até a resposta chegar (cerca de 5 s).
```sh
E=$(mkev); ticket $E 0001 confirmed; hold $TID
curl -s -o $OUT -w '%{http_code}\n' -X POST -H "Cookie: $A" -H "Origin: $WEB" --data-urlencode "code=$CODE" $WEB/manage/events/$E/checkin
grep -c 'A entrada não foi registrada' $OUT; release; marca $TID; door $E $CODE
```
Esperado: `503`; `1`; `confirmed|f|-`; `200 msg=[Entrada liberada] erro=[] campo=1`.

### V09: modo padrão, tempos reais (XC-F08-F03)
As sessões abertas antes continuam no banco; a troca de perfil preserva os dados.
```sh
E=$(mkev); ./catraca up
r=$(curl -s -H "X-Api-Key: $KEY" -H "$J" -d '{"buyerEmail":"porta@example.com","cardNumber":"4000000000000001"}' $WEB/api/partner/events/$E/purchases); TID=$(echo "$r" | field ticketId); CODE=$(echo "$r" | field code)
door $E $CODE; waitst $TID confirmed; door $E $CODE; apitk $TID
curl -s -o /dev/null -w '%{http_code}\n' -H "$T" $WEB/internal/events/on-sale
```
Esperado: `200 msg=[Ingresso não confirmado] erro=[] campo=1` (enviado antes da resposta do gateway, que leva de 2 a 4 s); `200 msg=[Entrada liberada] erro=[] campo=1`; `checkedIn:true`; `404`.

### V10: integridade
```sh
./catraca audit; echo $?
rm -f $OUT
```
Esperado: `AUDITORIA OK` e `0`.

## 4. Gates e testes automatizados
Rode `./catraca gates` e `./catraca gates --full` (V11) e procure os arquivos na saída verbose.

| Item | Arquivo | O que prova | Critérios |
|---|---|---|---|
| V11 | os dois comandos | código 0, total de testes maior que 0, tetos de 5 e 25 min | F00-A06 |
| V12 | `tests/integration/f08-checkin.test.ts` | aplicação inteira, banco próprio: as cinco mensagens e o banco; cancelado e estornado forçados em evento não cancelado; outro evento; evento cancelado; código vazio; guarda (outro organizador, participante, visitante, Origin, chamada direta a `checkIn`); 2 e 8 envios simultâneos e cancelamento retido sem commit, por barreira | A01 a A10, os três XC |
| V13 | `src/modules/checkin/checkin.test.ts` | ordem das regras com cada leitura e escrita, inclusive o cancelamento entre os passos; um só `checkin-message`; 503, 500, 404 e 422 da rota | A01 a A07, B3, B4, B7 |

## 5. Cobertura
| Critério | Itens |
|---|---|
| F08-A01 | V01, V12, V13 |
| F08-A02 | V03, V12, V13 |
| F08-A03 | V01, V12 (inclui cancelado e estornado forçados), V13 |
| F08-A04 | V01, V06, V12, V13 |
| F08-A05 | V01, V09, V12, V13 |
| F08-A06 | V02, V12, V13 |
| F08-A07 | V03, V07, V12, V13 |
| F08-A08 | V06, V12 |
| F08-A09 | V04, V12 |
| F08-A10 | V03, V12 |
| XC-F08-F03 | V01, V09, V12 |
| XC-F08-F05 | V01, V04, V12 |
| XC-F08-F02 | V03, V12 |

## 6. Escopo da branch
`git diff --stat origin/main...HEAD` lista só `src/modules/checkin/`, `tests/integration/f08-checkin.test.ts`, `docs/engenharia/features/F08-checkin/` e o registro `docs/governanca/registros/2026-11-29-f08-implementacao.md`.

## 7. Fora deste contrato
Telas de cadastro e login (F06), painel e o número de check-ins nele (F09, inclusive F09-A02 e A05), edição (F10), o passo 10 do fluxo completo na main, e as regras de venda, cancelamento e da guarda, que são de F02, F03 e F05 (aqui só o encontro com o check-in).
