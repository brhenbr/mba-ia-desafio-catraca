# F07: API de parceiros: contrato de verificação

Dono: engenheiro (escreve); avaliador (executa). Origem dos critérios: [PRD](../../../produto/prd.md) seção 7 (F07-A01 a A11) e seção 8 (XC-F07-F00, XC-F07-F02, XC-F07-F03). Rotas, formatos, precedência e erros: [contratos.md §7](../../../arquitetura/software/contratos.md). Decisões que o contrato fixo não cobre: [spec.md](spec.md) §3 e §4.

## 1. Pré-requisitos de ambiente
- Docker (Compose v2, daemon ativo), Git, `curl` e `bash`; Node não é necessário no host. Comandos a partir da raiz, em clone limpo no commit da passagem.
- Havendo outros ambientes na máquina, exporte antes `CATRACA_PROJECT`, `CATRACA_PORT`, `CATRACA_GATE_PROJECT` e `CATRACA_GATE_PORT` próprios, e rode os gates sob `flock /tmp/catraca-gates.lock`.
- **Relógio.** Rode a checagem de relógio da seção 1 do [contrato de F04](../F04-gateway/contrato.md). Com saltos, vale a regra do [ADR 0013](../../../arquitetura/adr/0013-relogio-de-parede.md): resultado atravessado por salto é conferido pelo horário e repetido. Ninguém altera o relógio do ambiente avaliado.
- Os blocos `sh` formam **uma sessão contínua de shell**.
- Eventos são criados por `/internal` (perfil de teste), porque o login pela tela é de F06. As rotas `/api/partner` são as do produto, iguais nos dois perfis.

## 2. Itens verificáveis por comando

### V01: modo padrão e chave (XC-F07-F00, F07-A05)
```sh
./catraca reset && ./catraca up
API="http://localhost:${CATRACA_PORT:-18080}"
KEY=$(sed -n 's/.*"partnerApiKey": *"\([^"]*\)".*/\1/p' config/demo-credentials.json)
grep -c "$KEY" README.md
req() { curl -s -w ' [%{http_code}]\n' "$@"; }
req -H "X-Api-Key: $KEY" $API/api/partner/events
for k in "" errada "${KEY}x"; do
  req -H "X-Api-Key: $k" $API/api/partner/events
  req -H "X-Api-Key: $k" $API/api/partner/tickets/tkt_naoexiste0
  req -H "X-Api-Key: $k" -H 'Content-Type: application/json' -d '{quebrado' $API/api/partner/events/evt_naoexiste0/purchases
done
req $API/api/partner/events; req $API/api/partner/tickets/x; req -X POST $API/api/partner/events/x/purchases
req $API/api/partner/tickets/$(printf 'a%.0s' $(seq 300))
```
Esperado: `grep` maior que 0; a listagem com a chave do README é `[] [200]`; todas as demais linhas, sem exceção, `{"error":"unauthorized"} [401]` (também com corpo ilegível e com id de 300 caracteres).

### V02: a chave não é contornada por outra grafia do caminho (F07-A05, spec 3.1)
```sh
for p in /api/%70artner/events /%61pi/partner/events /api/%70artner/tickets/tkt_naoexiste0; do req "$API$p"; done
req --request-target "$API/api/partner/events" "$API/"
req -X POST -H "Origin: $API" -H 'Content-Type: application/json' -d '{"buyerEmail":"a@example.com","cardNumber":"4000000000000001"}' $API/api/%70artner/events/evt_naoexiste0/purchases
```
Esperado: cinco vezes `{"error":"unauthorized"} [401]`. Qualquer `200`, `202` ou `404 event_not_available` reprova.

### Preparação das demais verificações
```sh
./catraca up --test --delay DEFAULT=60000                   # pendentes ficam pendentes até `due`
P="${CATRACA_PROJECT:-catraca}"; T='X-Test-Token: catraca-test-token'; J='Content-Type: application/json'
dc()    { docker compose -p "$P" "$@"; }
sql()   { dc exec -T db psql -U catraca -d catraca -X -q -t -A -c "$1"; }
int()   { curl -s -H "$T" -H "$J" "$@"; }
field() { sed -n "s/.*\"$1\":\"\([^\"]*\)\".*/\1/p"; }
ORG=$(int -X POST $API/internal/accounts/login -d '{"email":"organizador.a@catraca.test","password":"organizadorA-2026"}' | field userId); echo "$ORG"
draft() { int -X POST $API/internal/events -d "{\"actorId\":\"$ORG\",\"name\":\"Show\",\"venue\":\"Bar\",\"startsAt\":\"2030-06-01T20:00\",\"capacity\":$1,\"price\":\"${2:-100.00}\"}" | field id; }
pub()   { int -X POST $API/internal/events/$1/publish -d "{\"actorId\":\"$ORG\"}" >/dev/null; }
mkev()  { local id; id=$(draft "$@"); pub $id; echo $id; }
cancel(){ int -w ' [%{http_code}]\n' -X POST $API/internal/events/$1/cancel -d "{\"actorId\":\"$ORG\"}"; }
list()  { req -H "X-Api-Key: $KEY" $API/api/partner/events; }
item()  { list | grep -o "{[^{}]*\"id\":\"$1\"[^{}]*}" || echo "fora da lista"; }
post()  { req -H "X-Api-Key: $KEY" -H "$J" -d "$2" $API/api/partner/events/$1/purchases; }
body()  { echo "{\"buyerEmail\":\"${2:-parceiro@example.com}\",\"cardNumber\":\"400000000000${1:-0001}\"}"; }
buy()   { post $1 "$(body ${2:-0001} ${3:-})"; }
tk()    { req -H "X-Api-Key: $KEY" $API/api/partner/tickets/$1; }
due()   { sql "UPDATE gateway_authorizations SET due_at='-infinity' WHERE id=(SELECT authorization_id FROM tickets WHERE id='$1')"; sleep 1; }
```

### V03: listagem, preço e cancelamento (F07-A01, A07; XC-F07-F02)
```sh
E=$(draft 4 25.50); item $E; pub $E; item $E
int -X PATCH $API/internal/events/$E -d "{\"actorId\":\"$ORG\",\"price\":\"150.00\"}" >/dev/null; item $E
cancel $E >/dev/null; item $E; buy $E
```
Esperado: rascunho `fora da lista`; publicado, um objeto com **exatamente** as chaves `id`, `name`, `startsAt` (`2030-06-01T20:00:00-03:00`), `priceCents` (`2550`) e `availableSeats` (`4`); depois da edição, `priceCents` `15000`; cancelado, `fora da lista` e `{"error":"event_not_available"} [404]`.

### V04: compra, consulta e vagas (F07-A01 a A04; XC-F07-F03)
```sh
E=$(mkev 2); R=$(buy $E 0001); echo "$R"; item $E; A=$(echo "$R" | field ticketId); tk $A
B=$(buy $E 0002 | field ticketId); item $E
due $A; due $B; tk $A; tk $B; item $E
int -X POST $API/internal/tickets/$A/check-in -d "{\"eventId\":\"$E\"}" >/dev/null; tk $A
cancel $E >/dev/null; tk $A
tk tkt_naoexiste0; tk $(printf 'a%.0s' $(seq 300))
V=$(int -X POST $API/internal/tickets/purchase -d "{\"channel\":\"storefront\",\"participantId\":\"$(int -X POST $API/internal/accounts/login -d '{"email":"participante@catraca.test","password":"participante-2026"}' | field userId)\",\"eventId\":\"$(mkev 1)\",\"cardNumber\":\"4000000000000001\"}" | field ticketId); tk $V
curl -s -o /dev/null -w '%{http_code} %{time_total}s\n' -H "X-Api-Key: $KEY" -H "$J" -d "$(body 0003)" $API/api/partner/events/$(mkev 1)/purchases
```
Esperado: compra `[202]` com exatamente `ticketId`, `code` (8 caracteres `[A-Z0-9]`) e `"status":"pending"`, sem cartão nem e-mail; `availableSeats` 1 logo depois e 0 após a segunda; consulta `[200]` com exatamente `ticketId`, `code`, `eventId`, `status`, `checkedIn` (`pending`, `false`); depois do vencimento, A `confirmed` e B `declined`, com `availableSeats` 1; após o check-in, `checkedIn:true`; após cancelar, `refunded` e `checkedIn:true`; os dois ids desconhecidos `{"error":"ticket_not_found"} [404]`; o ingresso da vitrine consultado com `[200]`; última linha `202` em menos de 1 s.

### V05: corpo inválido (F07-A06)
```sh
E=$(mkev 5)
for b in '{"cardNumber":"4000000000000001"}' '{"buyerEmail":"a@example.com"}' '{"buyerEmail":"sem-arroba","cardNumber":"4000000000000001"}' '{"buyerEmail":"a@b","cardNumber":"4000000000000001"}' '{"buyerEmail":"a\u0000@example.com","cardNumber":"4000000000000001"}' '{"buyerEmail":"a@example.com","cardNumber":4000000000000001}' '{"buyerEmail":"a@example.com","cardNumber":"400000000000001"}' '{"buyerEmail":"a@example.com","cardNumber":"40000000000000011"}' '{"buyerEmail":"a@example.com","cardNumber":"400000000000000a"}' '{"buyerEmail":"a@example.com","cardNumber":""}' '{quebrado' '' 'null' '[]'; do post $E "$b"; done
post $E "{\"buyerEmail\":\"$(printf 'a%.0s' $(seq 250))@example.com\",\"cardNumber\":\"4000000000000001\"}"
req -H "X-Api-Key: $KEY" -d "$(body)" $API/api/partner/events/$E/purchases
req -X POST -H "X-Api-Key: $KEY" $API/api/partner/events/$E/purchases
sql "SELECT count(*) FROM tickets WHERE event_id='$E'"
```
Esperado: todas as respostas `{"error":"invalid_request"} [422]` (a penúltima vai como `x-www-form-urlencoded`; a última sem corpo); contagem `0`.

### V06: evento, vaga e precedência (F07-A07, A08, A09)
```sh
D=$(draft 1); C=$(mkev 1); cancel $C >/dev/null
for e in evt_naoexiste0 xyz $D $C $(printf 'a%.0s' $(seq 300)); do buy $e; done
F=$(mkev 1); buy $F 0003; buy $F
post evt_naoexiste0 '{}'; post $F '{}'; buy evt_naoexiste0; buy $F
post $F '{"buyerEmail":"a@example.com","cardNumber":"123"}'
req -H 'X-Api-Key: errada' -H "$J" -d '{}' $API/api/partner/events/evt_naoexiste0/purchases
cancel $F >/dev/null; buy $F
```
Esperado: as cinco primeiras `404 event_not_available`; em F, `202` e depois `409 {"error":"sold_out"}`; a seguir `422`, `422`, `404 event_not_available`, `409 sold_out`, `422`, `401 unauthorized`; o evento lotado e depois cancelado responde `404 event_not_available`.

### V07: compra da API não tem conta (F07-A10)
```sh
E=$(mkev 3); R=$(buy $E 0001 participante@catraca.test); echo "$R"
sql "SELECT channel, coalesce(participant_id,'(sem conta)'), buyer_email FROM tickets WHERE id='$(echo "$R" | field ticketId)'"
```
Esperado: `[202]`; `partner|(sem conta)|participante@catraca.test`. "Meus ingressos" é tela de F06; a listagem por participante é provada em V12 (`F07-A10`, pela operação `listByParticipant` que a tela usará).

### V08: 30 compras simultâneas, lotação 5 (F07-A11, R07)
```sh
burst() { seq 30 | xargs -P 30 -I{} curl -s -o /dev/null -w "%{http_code}\n" -X POST "$API/api/partner/events/$1/purchases" -H "X-Api-Key: $KEY" -H "$J" -d '{"buyerEmail":"carga{}@example.com","cardNumber":"4000000000000001"}' | sort | uniq -c | tr '\n' ' '; }
for round in $(seq 20); do E=$(mkev 5); echo "rodada $round $(date -u +%T) $(burst $E) ocupadas=$(sql "SELECT count(*) FROM tickets WHERE event_id='$E' AND status IN ('pending','confirmed')") codigos=$(sql "SELECT count(DISTINCT code) FROM tickets WHERE event_id='$E'") $(item $E | grep -o '"availableSeats":[0-9]*')"; done
```
Esperado, nas 20 rodadas (o PRD pede ao menos duas pelo `xargs`): `5 202` e `25 409`, nenhum outro código, `ocupadas=5`, `codigos=5`, `"availableSeats":0`.
Com o relógio saltando, uma rodada pode trazer `503`. Só é efeito do ambiente se `dc logs db` mostrar `canceling statement due to statement timeout` ou `lock timeout` no horário da rodada, muito antes do prazo, e se `ocupadas` for no máximo 5; a rodada é descartada e repetida. `ocupadas` acima de 5, ou `503` sem salto, reprova.

### V09: cartão e e-mail fora de logs e respostas; auditoria (ADR 0006)
```sh
E=$(mkev 1); M=segredo-f07@example.com
{ buy $E 0001 $M; buy $E 0001 $M; buy evt_naoexiste0 0001 $M; post $E "{\"buyerEmail\":\"$M\",\"cardNumber\":\"40000000000000011\"}"; post $E "{\"buyerEmail\":\"$M\",\"cardNumber\":4000000000000001x}"; } > /tmp/f07-resp.$$
cat /tmp/f07-resp.$$; grep -c -e 400000000000 -e "$M" /tmp/f07-resp.$$; rm -f /tmp/f07-resp.$$
dc logs app db | grep -c -e 400000000000 -e "$M"
./catraca audit
```
Esperado: `202`, `409`, `404`, `422`, `422`; as duas contagens `0`; `AUDITORIA OK` (código 0).

### V10: F07 no modo padrão, tempos reais (F07-A02, A03; XC-F07-F03)
```sh
E=$(mkev 2); ./catraca up
A=$(buy $E 0001 | field ticketId); B=$(buy $E 0002 | field ticketId); item $E; sleep 5; tk $A; tk $B; item $E
curl -s -o /dev/null -w '%{http_code}\n' -H "$T" $API/internal/events/on-sale
```
Esperado: `availableSeats` 0 e, 5 s depois, A `confirmed`, B `declined` e `availableSeats` 1; `/internal` responde `404` no modo padrão. Medição atravessada por salto de relógio é repetida.

## 3. Gates e testes automatizados
Rode `./catraca gates` e `./catraca gates --full` e procure os arquivos na saída verbose. Cada arquivo de integração usa banco próprio e fala com a API por HTTP real. Rodadas: rajada 3 no rápido e 20 no completo; listagem durante cancelamento 5 e 20.

| Item | Arquivo | O que prova | Critérios |
|---|---|---|---|
| V11 | os dois comandos | código 0, total de testes maior que 0, tetos de 5 e 25 min | F00-A06 |
| V12 | `tests/integration/f07-contract.test.ts` | formatos exatos, 401 (inclusive ids enormes, caminho codificado e forma absoluta), tipos de conteúdo, campos a mais, precedência, vínculo com conta | A01 a A10 |
| V13 | `tests/integration/f07-burst.test.ts` | 30 compras HTTP com barreira, evento novo por rodada, amostragem do invariante, contagem direta, auditorias, zero deadlock | A11, A08 |
| V14 | `tests/integration/f07-xc.test.ts` | modo padrão com a chave da fonte única; publicar, preço e cancelamento; vaga e status pelo gateway; listagem durante cancelamento; `503 busy` com trava presa | XC-F07-F00, F02, F03; A01 |
| V15 | `tests/integration/f07-privacy.test.ts` | processo real com log em debug: logs e respostas sem cartão e sem e-mail | ADR 0006 |
| V16 | `src/modules/partner/domain/*.test.ts` | validação do corpo, formatos, mapa de erros, listagem | A01 a A09 |

## 4. Cobertura
| Critério | Itens |
|---|---|
| F07-A01 | V03, V04, V12, V14, V16 |
| F07-A02 | V04, V10, V12 |
| F07-A03 | V04, V10, V12 |
| F07-A04 | V04, V12 |
| F07-A05 | V01, V02, V06, V12 |
| F07-A06 | V05, V12, V16 |
| F07-A07 | V03, V06, V12 |
| F07-A08 | V06, V08, V12, V13 |
| F07-A09 | V06, V12 |
| F07-A10 | V07, V12 |
| F07-A11 | V08, V13 |
| XC-F07-F00 | V01, V14 |
| XC-F07-F02 | V03, V14 |
| XC-F07-F03 | V04, V10, V14 |

## 5. Passo documental
Conferir spec, plano, este contrato, [evidencia-implementador.md](evidencia-implementador.md) (não substitui a avaliação) e o registro `docs/governanca/registros/2026-11-29-f07-implementacao.md`. Em relação a `feat/f03-vendas` (`aa6c129`), a branch altera **só** `src/modules/partner/`, os testes `tests/integration/f07-*`, `tests/support/f07-partner.ts`, uma asserção de `tests/integration/f00-profile.test.ts` (spec D8) e a documentação de F07.

## 6. Fora deste contrato
Telas (F06, inclusive "Meus ingressos"), o fluxo final com vitrine e painel (XC-FLX-02), regras de venda e de evento (F02, F03) e a correção do guarda de chave em `src/core/` (registro, pendências). A base contém a F04, ainda não aprovada.
