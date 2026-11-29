# F06: Vitrine e Meus ingressos: contrato de verificação

Dono: engenheiro (escreve); avaliador (executa). Origem dos critérios: [PRD](../../../produto/prd.md) seção 7 (F06-A01 a A09) e seção 8 (XC com F06). Spec: [spec.md](spec.md). Rotas, formulários, marcadores e textos: [contratos.md §6 e §13 a §15](../../../arquitetura/software/contratos.md).

## 1. Pré-requisitos de ambiente
- Docker (Compose v2, daemon ativo), Git e `curl`; Node não é necessário no host. Comandos a partir da raiz do repositório, no commit informado na passagem.
- Subir em **perfil de teste, sem `--delay`** (o gateway usa os atrasos reais): `./catraca reset && ./catraca up --test` (porta padrão `18080`; com outra, defina `CATRACA_PORT` e `WEB`; com outro projeto, `CATRACA_PROJECT`). O perfil de teste só serve de oráculo (`/internal`); as telas são exercidas como o navegador as envia (urlencoded, cookie e `Origin`).
- Há prazos reais (confirmação em até 5 s; cartão lento pendente por 32 a 38 s). Se um item de prazo falhar, confira se o relógio do host saltou na janela ([ADR 0013](../../../arquitetura/adr/0013-relogio-de-parede.md), [registro](../../../governanca/registros/2026-11-29-relogio-do-host.md)); só com salto confirmado a medição é descartada e repetida, e o relatório registra o horário.
- Os blocos `sh` da seção 2 formam **uma sessão contínua de shell** (as variáveis passam de um bloco ao seguinte). Cada bloco imprime `--- Vxx`; o resultado esperado está logo abaixo dele.

```sh
WEB=${WEB:-http://localhost:18080}; T='X-Test-Token: catraca-test-token'; RUN=$(date +%s)
# 1o argumento: cookie ("" = visitante)
page()  { curl -s -H "Cookie: $1" "$WEB$2"; }
see()   { curl -s -o /dev/null -w '%{http_code} -> %{redirect_url}\n' -H "Cookie: $1" "$WEB$2"; }
send()  { c=$1; u=$2; shift 2; curl -s -o /dev/null -w '%{http_code} -> %{redirect_url}\n' -X POST -H "Cookie: $c" -H "Origin: $WEB" "$@" "$WEB$u"; }
sendb() { c=$1; u=$2; shift 2; curl -s -w '\nHTTP %{http_code}\n' -X POST -H "Cookie: $c" -H "Origin: $WEB" "$@" "$WEB$u"; }
full()  { curl -s -i -H "Cookie: $1" "$WEB$2" | tr -d '\r' | grep -vi '^date:'; }
sidof() { tr -d '\r' | sed -n 's/^set-cookie: \(sid=[^;]*\).*/\1/Ip'; }
signin(){ curl -s -D - -o /dev/null -X POST -H "Origin: $WEB" --data-urlencode "email=$1" --data-urlencode "password=$2" "$WEB/login" | sidof; }
signup(){ curl -s -D - -o /dev/null -X POST -H "Origin: $WEB" --data-urlencode "name=Pessoa $1" --data-urlencode "email=$1-$RUN@example.com" --data-urlencode password=senha-boa-123 "$WEB/signup" | sidof; }
tid()   { grep -o "data-testid=\"$1\"[^>]*>[^<]*" | sed 's/.*>//'; }
has()   { grep -c "data-testid=\"$1\""; }
nonce() { grep -o '<input[^>]*name="nonce"[^>]*>' | grep -o 'value="[^"]*"' | cut -d'"' -f2; }
card()  { echo "400000000000$1"; }
buy()   { c=$1; e=$2; k=$3; n=$(page "$c" /events/$e | nonce); send "$c" /events/$e/purchase --data-urlencode "cardNumber=$(card $k)" --data-urlencode "nonce=$n"; }
FUT=$(date -u -d '+30 days' +%Y-%m-%dT21:00 2>/dev/null || date -u -v+30d +%Y-%m-%dT21:00)
mk()    { send "$A" /manage/events/new --data-urlencode "name=$1" --data-urlencode "location=${4:-Porao}" --data-urlencode "startsAt=$FUT" --data-urlencode "capacity=$2" --data-urlencode "price=$3" | grep -o 'evt_[a-z0-9]\{10\}'; }
pub()   { send "$A" /manage/events/$1/publish; }
count() { curl -s -H "$T" "$WEB/internal/audit/event/$1"; echo; }          # contagem direta por SQL
f03buy(){ curl -s -H "$T" -H 'Content-Type: application/json' -d "{\"channel\":\"partner\",\"buyerEmail\":\"$3\",\"eventId\":\"$1\",\"cardNumber\":\"$(card $2)\"}" "$WEB/internal/tickets/purchase"; echo; }
card_of() { grep -o "data-event-id=\"$1\"" | wc -l; }                      # cartões do evento na vitrine
li()    { sed -n "/data-event-id=\"$1\"/,/<\/li>/p"; }                     # trecho do cartão
A=$(signin organizador.a@catraca.test organizadorA-2026)
echo "${A:+A ok}"
```
Esperado: `A ok`.

## 2. Itens verificáveis por comando

### Vitrine e página do evento
| Item | Critérios |
|---|---|
| V01 | F06-A01, XC-F06-F02 |
| V02 | F06-A01 (fora de venda não tem página), contratos §13 |

```sh
echo "--- V01 só o publicado aparece; publicar, mudar o preço e cancelar valem na carga seguinte"
ED=$(mk "Rascunho-$RUN" 3 100,00); EP=$(mk "Publicado-$RUN" 3 100,00); EC=$(mk "Cancelado-$RUN" 3 100,00)
pub $EP; pub $EC; send "$A" /manage/events/$EC/cancel
see "" /
for e in $ED $EP $EC; do page "" / | card_of $e; done
page "" / | grep -cE "Rascunho-$RUN|Cancelado-$RUN"
page "" / | li $EP | grep -oE "Publicado-$RUN|R\\$ 100,00"
pub $ED; page "" / | card_of $ED
OWNER=$(curl -s -H "$T" -H "Cookie: $A" $WEB/internal/accounts/session | sed 's/.*"id":"\([^"]*\)".*/\1/')
curl -s -o /dev/null -w '%{http_code}\n' -X PATCH -H "$T" -H 'Content-Type: application/json' -d "{\"actorId\":\"$OWNER\",\"price\":\"150,00\"}" $WEB/internal/events/$ED
page "" / | li $ED | grep -oE "R\\$ 150,00"; page "" /events/$ED | grep -oE "R\\$ 150,00"
send "$A" /manage/events/$ED/cancel; page "" / | card_of $ED; page "" / | grep -c "Rascunho-$RUN"
```
Esperado, em ordem: dois `303` de publicação e um `303` de cancelamento; `200 -> `; `0`, `1`, `0`; `0`; `Publicado-<RUN>` e `R$ 100,00`; `303` e `1`; `200`; `R$ 150,00` duas vezes; `303`, `0`, `0`.

```sh
echo "--- V02 evento cancelado, rascunho, inexistente e id malformado: igual à rota desconhecida"
E0=$(mk "Draft-V02-$RUN" 1 10,00); P=$(signin participante@catraca.test participante-2026)
for c in "" "$P" "$A"; do
  REF=$(full "$c" /rota-que-nao-existe)
  for id in $E0 $EC evt_zzzzzzzzzz 'a%00b'; do [ "$(full "$c" /events/$id)" = "$REF" ] && echo IGUAL || echo "DIFERENTE $id"; done
done
see "" /events/$E0; page "" /events/$E0 | grep -c "Draft-V02"
page "" /events/$EP | has purchase-form; page "" /events/$EP | nonce | wc -l
page "$P" /events/$EP | has purchase-form; page "$P" /events/$EP | nonce | wc -l
page "$A" /events/$EP | has purchase-form; page "$A" /events/$EP | has organizer-notice
```
Esperado: 12 linhas `IGUAL`; `404 -> ` e `0`; visitante `1` e `0` (sem nonce); participante `1` e `1`; organizador `0` e `1`.

### Conta e compra
| Item | Critérios |
|---|---|
| V03 | F06-A02 |
| V04 | F06-A03, F06-A04, XC-F06-F01 |
| V05 | F06-A08 |
| V06 | F06-A06 |
| V07 | F06-A07, XC-F06-F01 |

```sh
echo "--- V03 visitante tenta comprar: vai entrar e volta ao evento (por login e por cadastro)"
send "" /events/$EP/purchase --data-urlencode "cardNumber=$(card 0001)"
page "" "/login?next=%2Fevents%2F$EP" | grep -oE "name=\"next\" value=\"[^\"]*\"|href=\"/signup\?next=[^\"]*\""
send "" /login --data-urlencode email=participante@catraca.test --data-urlencode password=participante-2026 --data-urlencode next=/events/$EP
send "" /signup --data-urlencode name=Volta --data-urlencode email=volta-$RUN@example.com --data-urlencode password=senha-boa-123 --data-urlencode next=/events/$EP
count $EP
```
Esperado: `303 -> .../login?next=%2Fevents%2F<EP>`; o campo oculto `next` com `/events/<EP>` e o link de cadastro com o mesmo `next`; dois `303 -> .../events/<EP>`; `count` com `"occupied":0`.

```sh
echo "--- V04 conta nova pela tela, compra com 0001: pendente e, em até 5 s, confirmado, com código"
E4=$(mk "Compra-$RUN" 10 100,00); pub $E4
P1=$(signup p1); echo "${P1:+P1 ok}"; page "$P1" /my-tickets | has ticket
date -u +%T.%3N; buy "$P1" $E4 0001
page "$P1" /my-tickets | tid ticket-event; page "$P1" /my-tickets | tid ticket-status; C1=$(page "$P1" /my-tickets | tid ticket-code); echo "$C1" | grep -cE '^[A-Z0-9]{8}$'
sleep 5; date -u +%T.%3N; page "$P1" /my-tickets | tid ticket-status
page "$P1" /my-tickets | grep -c 'data-ticket-id="tkt_'; page "$P1" /my-tickets | grep -c 4000000000000001
```
Esperado: `303` (publicar); `P1 ok`; `0`; `303 -> .../my-tickets`; `Compra-<RUN>`; `pendente`; `1`; depois de 5 s, `confirmado`; `1`; `0`.

```sh
echo "--- V05 cartão que recusa (0002): em até 5 s, recusado"
P8=$(signup p8); buy "$P8" $E4 0002; page "$P8" /my-tickets | tid ticket-status; sleep 5; page "$P8" /my-tickets | tid ticket-status
```
Esperado: `303 -> .../my-tickets`, `pendente`, `recusado`.

```sh
echo "--- V06 cartão inválido: 422 com mensagem e nenhum ingresso"
P6=$(signup p6); B=$(count $E4)
for k in 400000000000001 40000000000000011 400000000000000a ''; do
  N=$(page "$P6" /events/$E4 | nonce)
  sendb "$P6" /events/$E4/purchase --data-urlencode "cardNumber=$k" --data-urlencode "nonce=$N" > v06.txt
  ECO=0; [ -n "$k" ] && ECO=$(grep -c "$k" v06.txt)
  echo "$(tail -1 v06.txt) $(tid form-error < v06.txt) eco=$ECO"
done
[ "$(count $E4)" = "$B" ] && echo CONTAGEM IGUAL; page "$P6" /my-tickets | grep -c data-ticket-id
```
Esperado: 4 linhas `HTTP 422 Cartão inválido: informe 16 dígitos eco=0`; `CONTAGEM IGUAL`; `0`.

```sh
echo "--- V07 cada um vê só os seus; compra de parceiro com o mesmo e-mail não aparece; vínculo vem da sessão"
P2=$(signup p2); page "$P2" /my-tickets | grep -c data-ticket-id
buy "$P2" $E4 0001; f03buy $E4 0001 p2-$RUN@example.com
page "$P2" /my-tickets | grep -c data-ticket-id; page "$P2" /my-tickets | grep -c "$C1"
page "$P1" /my-tickets | grep -c data-ticket-id; page "$P1" /my-tickets | tid ticket-code
ID1=$(curl -s -H "$T" -H "Cookie: $P1" $WEB/internal/accounts/session | sed 's/.*"id":"\([^"]*\)".*/\1/')
page "$P2" "/my-tickets?participantId=$ID1" | grep -c "$C1"
see "" /my-tickets; see "$A" /my-tickets
```
Esperado: `0`; `303`; um recibo `pending` do canal de parceiro; `1`; `0`; `1` e `$C1`; `0`; `303 -> .../login?next=%2Fmy-tickets`; `403 -> `.

### Esgotado e reenvio
| Item | Critérios |
|---|---|
| V08 | F06-A05, XC-F06-F03 (leva cerca de 50 s) |
| V09 | F06-A09 |
| V10 | F06-A09 (nonce desconhecido e reinício), contratos §6 |

```sh
echo "--- V08 lotação 2 com 1 confirmado e 1 pendente (criados por F03): esgotado; recusado o pendente, reabre"
E8=$(mk "Esgota-$RUN" 2 100,00); pub $E8; P3=$(signup p3)
STALE=$(page "$P3" /events/$E8 | nonce)                       # formulário aberto antes de esgotar
f03buy $E8 0001 a-$RUN@example.com; f03buy $E8 0004 b-$RUN@example.com; date -u +%T.%3N
sleep 6; count $E8
page "$P3" /events/$E8 | tid sold-out; page "$P3" /events/$E8 | has purchase-form
page "" /events/$E8 | tid sold-out; page "" / | li $E8 | tid sold-out
sendb "$P3" /events/$E8/purchase --data-urlencode "cardNumber=$(card 0001)" --data-urlencode "nonce=$STALE" > v08.txt
tail -1 v08.txt; tid form-error < v08.txt; count $E8
sleep 40; date -u +%T.%3N; count $E8
page "$P3" /events/$E8 | has sold-out; page "$P3" /events/$E8 | has purchase-form; page "" / | li $E8 | has sold-out
buy "$P3" $E8 0001; page "$P3" /my-tickets | tid ticket-status
```
Esperado: `303` (publicar); dois recibos `pending`; contagem com 1 `confirmed`, 1 `pending` e `"occupied":2`; `Ingressos esgotados`; `0`; `Ingressos esgotados` duas vezes (visitante e vitrine); `HTTP 422`, `Ingressos esgotados`, mesma contagem; depois de 40 s, 1 `declined` e `"occupied":1`; `0`, `1`, `0`; `303 -> .../my-tickets` e `pendente`.

```sh
echo "--- V09 o mesmo envio repetido, em sequência e 10 ao mesmo tempo: um ingresso por formulário"
E9=$(mk "Reenvio-$RUN" 30 10,00); pub $E9; P4=$(signup p4)
N=$(page "$P4" /events/$E9 | nonce)
send "$P4" /events/$E9/purchase --data-urlencode "cardNumber=$(card 0001)" --data-urlencode "nonce=$N"
sendb "$P4" /events/$E9/purchase --data-urlencode "cardNumber=$(card 0001)" --data-urlencode "nonce=$N" > v09.txt
tail -1 v09.txt; tid form-error < v09.txt; grep -c 'href="/my-tickets">Ir para' v09.txt
count $E9
for i in 1 2 3 4 5; do
  N=$(page "$P4" /events/$E9 | nonce)
  seq 10 | xargs -P 10 -I{} curl -s -o /dev/null -w '%{http_code}\n' -X POST -H "Cookie: $P4" -H "Origin: $WEB" --data-urlencode "cardNumber=$(card 0001)" --data-urlencode "nonce=$N" $WEB/events/$E9/purchase | sort | uniq -c | tr '\n' ' '; echo
done
count $E9; page "$P4" /my-tickets | grep -c data-ticket-id
```
Esperado: `303` (publicar); `303 -> .../my-tickets`; `HTTP 422`, `Compra já enviada; veja Meus ingressos`, `1`; `"occupied":1`; 5 linhas `1 303   9 422`; `"occupied":6` e `6`.

```sh
echo "--- V10 nonce ausente, inventado, de outra pessoa; formulário aberto antes de um reinício"
P5=$(signup p5); OTHER=$(page "$P4" /events/$E9 | nonce); OLD=$(page "$P5" /events/$E9 | nonce)
for n in '' inventado "$OTHER"; do sendb "$P5" /events/$E9/purchase --data-urlencode "cardNumber=$(card 0001)" --data-urlencode "nonce=$n" > v10.txt; echo "$(tail -1 v10.txt) $(tid form-error < v10.txt)"; done
./catraca restart > v10.log 2>&1; echo "restart $?"
sendb "$P5" /events/$E9/purchase --data-urlencode "cardNumber=$(card 0001)" --data-urlencode "nonce=$OLD" > v10.txt; echo "$(tail -1 v10.txt) $(tid form-error < v10.txt)"
count $E9
sendb "$P5" /events/$E0/purchase --data-urlencode "cardNumber=$(card 0001)" > v10.txt; echo "$(tail -1 v10.txt) $(tid form-error < v10.txt)"; grep -c Draft-V02 v10.txt
```
Esperado: 3 linhas `HTTP 422 Recarregue a página`; `restart 0`; `HTTP 422 Recarregue a página`; `"occupied":6`; `HTTP 422 Evento indisponível` e `0`.

### Sessão, segurança e privacidade
| Item | Critérios |
|---|---|
| V11 | F01 pela tela (cadastro, login, logout), ADR 0006 (Origin, `next`) |
| V12 | estratégia de testes §7 (XSS), F06-A04 |
| V13 | F03-A22 pelo canal da vitrine (cartão fora dos logs) |

```sh
echo "--- V11 erros de formulário, next sem redirecionamento aberto, logout e Origin"
for d in "name=|email=x-$RUN@example.com|password=senha-boa-123" "name=N|email=ruim|password=senha-boa-123" "name=N|email=x-$RUN@example.com|password=curta" "name=N|email=PARTICIPANTE@catraca.test|password=senha-boa-123"; do
  IFS='|' read -r f1 f2 f3 <<EOF
$d
EOF
  sendb "" /signup --data-urlencode "$f1" --data-urlencode "$f2" --data-urlencode "$f3" > v11.txt; echo "$(tail -1 v11.txt) $(tid form-error < v11.txt)"
done
sendb "" /login --data-urlencode email=participante@catraca.test --data-urlencode password=errada-123 > v11.txt; echo "$(tail -1 v11.txt) $(tid form-error < v11.txt)"
sendb "" /login --data-urlencode email=ninguem@example.com --data-urlencode password=errada-123 > v11.txt; echo "$(tail -1 v11.txt) $(tid form-error < v11.txt)"
for n in '//evil.example' 'https://evil.example' '/\evil.example' "$(printf '/\t/evil.example')"; do send "" /login --data-urlencode email=participante@catraca.test --data-urlencode password=participante-2026 --data-urlencode "next=$n"; done
send "" /login --data-urlencode email=organizador.b@catraca.test --data-urlencode password=organizadorB-2026
S=$(signup sair); see "$S" /my-tickets; send "$S" /logout; see "$S" /my-tickets
curl -s -D - -o /dev/null -X POST -H "Origin: $WEB" $WEB/logout | grep -i '^set-cookie' | tr -d '\r'
for u in /signup /login /logout /events/$E9/purchase; do curl -s -o /dev/null -w '%{http_code} ' -X POST -H "Cookie: $P4" -H 'Origin: http://evil.example' $WEB$u; curl -s -o /dev/null -w '%{http_code}\n' -X POST -H "Cookie: $P4" $WEB$u; done
see "$P4" /my-tickets; count $E9
```
Esperado: `HTTP 422` com, em ordem, `Informe o nome`, `E-mail inválido`, `A senha deve ter de 8 a 128 caracteres`, `E-mail já cadastrado`; duas vezes `HTTP 422 E-mail ou senha incorretos`; quatro `303 -> <WEB>/` (nunca `evil.example`); `303 -> <WEB>/manage`; `200`, `303 -> <WEB>/`, `303 -> .../login?next=%2Fmy-tickets`; `set-cookie: sid=; Max-Age=0; ...`; quatro linhas `403 403`; `200 -> ` e `"occupied":6`.

```sh
echo "--- V12 nome e local hostis saem escapados na vitrine, na página do evento e em Meus ingressos"
EX=$(mk '<script>alert("x")</script>' 3 10,00 '"><img src=x onerror=alert(1)>'); pub $EX; PX=$(signup px); buy "$PX" $EX 0001
for u in / /events/$EX /my-tickets; do echo "$(page "$PX" $u | grep -cE '<script|<img') $(page "$PX" $u | grep -c '&lt;script&gt;')"; done
```
Esperado: `303` (publicar), `303 -> .../my-tickets`; três linhas começando por `0` e com o segundo número maior que 0.

```sh
echo "--- V13 o número do cartão não aparece nos logs do app"
docker compose -p "${CATRACA_PROJECT:-catraca}" logs app > v13.log 2>&1
grep -c '/purchase' v13.log                                  # os envios estão nos logs
grep -cE '40000000000000(0[1-4])' v13.log
rm -f v06.txt v08.txt v09.txt v10.txt v10.log v11.txt v13.log
```
Esperado: um número maior que 0 (as compras foram registradas) e `0`.

### Testes automatizados do gate (`./catraca gates`)
Nomes de arquivo para procurar na saída verbose do vitest.
| Item | Arquivo | O que prova | Critérios |
|---|---|---|---|
| V14 | `src/modules/storefront/storefront.test.ts` | `next`; armazém de nonces (uso único, escopo, expiração em 10 min, teto, reinício); leitura de formulário; textos da §15; rótulos; escape | F06-A04, A09 |
| V15 | `tests/integration/f06-storefront.test.ts` | vitrine por estado, preço e cancelamento na carga seguinte; 404 idêntico fora de venda por papel; formulário por papel; esgotado e reabertura com ingressos de F03; escape | F06-A01, A05, XC-F06-F02, XC-F06-F03 |
| V16 | `tests/integration/f06-account.test.ts` | cadastro, login e logout pela tela; erros; papel ignorado; redirecionamento aberto; Origin; ida e volta com a gestão | F06-A02, ADR 0006 |
| V17 | `tests/integration/f06-purchase.test.ts` | volta ao evento; rótulos dos cinco status; cartão inválido e privacidade; isolamento entre contas; reenvio em sequência, simultâneo (3 ou 20 rodadas) e após reinício; rajada de 8 participantes em lotação 3; 503 com a linha do evento presa | F06-A02 a A09, XC-F06-F01 |
| V18 | `tests/integration/f06-realtime.test.ts` | atrasos reais: confirmado e recusado em "Meus ingressos" em até 5 s | F06-A03, A08 |

## 3. Cobertura dos critérios de F06
| Critério | Itens |
|---|---|
| F06-A01 | V01, V02, V15 |
| F06-A02 | V03, V16, V17 |
| F06-A03 | V04, V17, V18 |
| F06-A04 | V04, V12, V14, V17 (os cinco rótulos) |
| F06-A05 | V08, V15, V17 |
| F06-A06 | V06, V17 |
| F06-A07 | V07, V17 |
| F06-A08 | V05, V17, V18 |
| F06-A09 | V09, V10, V14, V17 |
| XC-F06-F01 | V04, V07, V17 |
| XC-F06-F02 | V01, V15 |
| XC-F06-F03 | V08, V15 |

## 4. Cross-feature
Todos os XC de F06 (F01, F02 e F03) são verificáveis neste commit. Os fluxos XC-FLX-01 e XC-FLX-02 dependem também de F07, F09 e F10 e ficam para o fluxo final; a parte da vitrine deles (evento cancelado some; esgotado aparece) está em V01 e V08. O XC-F05-F01, pendente na F05 quanto à tela `/login`, passa a ser exercível (V16).

## 5. Fora deste contrato
API de parceiros (F07), gestão (F05), regras de venda e do gateway (F03, F04). Aparência não é avaliada. O marcador `organizer-notice` é novo e só de F06.
