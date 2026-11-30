# Fluxo do avaliador: roteiro executável

Dono: testador. Verifica, em clone limpo e no **modo padrão** (`./catraca up`, sem perfil de teste), os 18 passos que cobram a entrega. Os passos 1 a 18 **não usam** `/internal` nem `X-Test-Token`: essas rotas só existem no perfil de teste (ADR 0005, ADR 0007) e o passo 1 prova que no padrão respondem 404. O bloco "Complemento no perfil de teste" (depois do passo 18) usa `./catraca up --test` e serve às avaliações das waves 1 e 2; cada item nele diz que exige o perfil de teste. Critérios do PRD entre parênteses (ver [mapa de cobertura](../produto/prd.md), seção 10). Evidência e relatório: [estratégia](estrategia.md) seção 11 e [modelo](modelo-relatorio.md).

Se qualquer verificação dos passos 1 a 17 falhar, a entrega está incompleta, independentemente do que digam relatórios anteriores.

## 0. Preparação

### Ambiente
Linux ou macOS com Docker, Git e Node LTS (nada mais). Pasta vazia. Sem variável de ambiente do projeto definida (em especial, sem `CATRACA_PROFILE` e sem `GATEWAY_DELAY_MS_*`): o fluxo valida o modo padrão. `./catraca up --test` e `--delay` **não** entram nos passos 1 a 18. `up` e `up --test` compartilham o volume do banco, então o fluxo final começa por `./catraca reset` (ADR 0001).

### Valores do README
Copie do README: `$WEB`, `$API` (hoje a mesma origem, `http://localhost:18080`), `$KEY` (chave de parceiro), e-mail e senha do organizador A, do organizador B e do participante da seed.

### Funções auxiliares (colar no shell; usam só `curl` e `node`)
```bash
export WEB=http://localhost:18080 API=http://localhost:18080
export KEY='<chave do README>'
export A_EMAIL='<..>' A_PASS='<..>' B_EMAIL='<..>' B_PASS='<..>' P_EMAIL='<..>' P_PASS='<..>'
mkdir -p ~/catraca-eval && cd ~/catraca-eval && : > evidencia.txt
now()   { node -e 'console.log(new Date().toISOString())'; }
ev()    { { echo "## $(now) \$ $*"; "$@" 2>&1; echo; } | tee -a evidencia.txt; }   # registra comando e saída
# extrai campo JSON: jget '<expressão sobre j>'   (lê stdin)
jget()  { node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);const v=eval(process.argv[1]);console.log(typeof v==="object"?JSON.stringify(v):v)})' "$1"; }
tid()   { node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const r=new RegExp("data-testid=\""+process.argv[1]+"\"[^>]*>([\\s\\S]*?)</","g");let m;while((m=r.exec(s)))console.log(m[1].replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim())})' "$1"; }   # texto de cada elemento com data-testid="$1" (stdin = página)
txt()   { sed -e 's/<script[^>]*>.*<\/script>//g' -e 's/<[^>]*>/ /g' | tr -s ' \n\t' ' '; echo; }   # página -> texto
# sessão por pessoa: jar próprio. Toda requisição que muda dado leva Origin (proteção de CSRF).
login() { curl -s -c "$1.jar" -b "$1.jar" -o /dev/null -w '%{http_code} -> %{redirect_url}\n' -X POST "$WEB/login" -H "Origin: $WEB" --data-urlencode "email=$2" --data-urlencode "password=$3"; }
get()   { curl -s -b "$1.jar" "$WEB$2"; }
post()  { j="$1"; p="$2"; shift 2; curl -s -b "$j.jar" -c "$j.jar" -o /dev/null -w '%{http_code} -> %{redirect_url}\n' -X POST "$WEB$p" -H "Origin: $WEB" "$@"; }   # só status e destino (sucesso = 303)
postb() { j="$1"; p="$2"; shift 2; curl -s -b "$j.jar" -c "$j.jar" -w '\nHTTP %{http_code}\n' -X POST "$WEB$p" -H "Origin: $WEB" "$@"; }   # corpo + status (422 e check-in, que responde 200 com a página)
newevent() { post "$1" /manage/events/new --data-urlencode "name=$2" --data-urlencode "location=$3" --data-urlencode "startsAt=$4" --data-urlencode "capacity=$5" --data-urlencode "price=$6"; }   # imprime "303 -> .../manage/events/<id>"
card()  { echo "400000000000$1"; }                  # card 0001 -> 4000000000000001 (16 dígitos)
apibuy(){ curl -s -w '\nHTTP %{http_code}\n' -X POST "$API/api/partner/events/$1/purchases" -H "X-Api-Key: $KEY" -H "Content-Type: application/json" -d "{\"buyerEmail\":\"$2\",\"cardNumber\":\"$3\"}"; }
apiev() { curl -s -H "X-Api-Key: $KEY" "$API/api/partner/events"; }
apitk() { curl -s -w '\nHTTP %{http_code}\n' -H "X-Api-Key: $KEY" "$API/api/partner/tickets/$1"; }
future(){ node -e 'const d=new Date();d.setDate(d.getDate()+'"$1"');d.setHours(21,0,0,0);const p=n=>String(n).padStart(2,"0");console.log(`${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T21:00`)'; }
export -f now jget tid txt login get post postb newevent card apibuy apiev apitk future   # necessário: os `ev bash -c` usam as funções
export WEB API KEY
```
**Campos e respostas dos formulários** são fixos pelo [contrato](../arquitetura/software/contratos.md) seção 13 e pelo ADR 0005 item 12: `email`, `password`, `name`, `location` (local do evento; no domínio chama-se `venue` e a API de parceiros não o expõe), `startsAt` (`datetime-local`, `AAAA-MM-DDTHH:MM`), `capacity`, `price` (reais, texto, `100,00`), `cardNumber`, `code` e `nonce` (campo oculto da compra). Sucesso de POST de formulário é **303**; erro de validação é **422** com a mensagem em `data-testid="form-error"`; o check-in é a exceção e responde **200** com a página e a mensagem em `data-testid="checkin-message"`. Se um nome ou código divergir do contrato, é **defeito** (reprova o passo), não ajuste de roteiro. Para ler a página use `tid`, por exemplo `get org-a /manage/events/$E1 | tid dashboard-confirmed`. Marcadores (contrato seção 14): `form-error`, `checkin-message`, `dashboard-confirmed|pending|checkins|seats|revenue|refunded`, `ticket`, `ticket-status`, `ticket-code`, `ticket-event`, `sold-out`, `event-card`, `event-state`, `section`. Rotas: [contratos](../arquitetura/software/contratos.md) seções 5 a 10.

Convenção de tempo: `T0` é o instante em que a resposta de uma compra chega; `C0` o instante em que a resposta de cancelar chega. Guarde com `T6=$(now)`.

## Passo 1: subir do zero (F00-A01, XC-F01-F00)
```bash
git clone <URL do repositório> repo && cd repo
ev ./catraca reset                               # volume limpo (up e up --test compartilham o volume)
ev ./catraca up                                  # modo padrão; só retorna com o produto saudável; código 0
ev curl -s -o /dev/null -w '%{http_code}\n' "$WEB/"                      # 200
ev curl -s -w '\nHTTP %{http_code}\n' "$API/api/partner/events"          # 401 {"error":"unauthorized"}
curl -s -i "$WEB/internal/clock" > interno.txt; curl -s -i "$WEB/rota-inexistente" > inexistente.txt
ev diff <(grep -iv '^date:' interno.txt) <(grep -iv '^date:' inexistente.txt)   # sem diferença: 404 com a mesma página de rota desconhecida
ev curl -s -o /dev/null -w '%{http_code}\n' -H 'X-Test-Token: catraca-test-token' "$WEB/internal/clock"   # 404 também com o token (só o perfil de teste o conhece)
login org-a "$A_EMAIL" "$A_PASS"; login org-b "$B_EMAIL" "$B_PASS"; login part "$P_EMAIL" "$P_PASS"
```
Esperado: subida sem outro passo; os logins respondem 303 (organizadores para `/manage`, participante para `/`), nunca 422 (o 422 traz `form-error`). Confira que existem exatamente 2 organizadores e 1 participante: os três entram e uma segunda tentativa de seed (passo 17) não cria outros.
Depois, `ev ./catraca audit` (psql no container `db`, só leitura, vale no modo padrão): código 0 e nenhuma linha de violação (A1 a A9). Repita `./catraca audit <id do evento>` nos passos 9, 14 e 15.
Aprovado se: tudo acima; reprovado se for preciso qualquer comando adicional.

## Passo 2: E1 em rascunho não aparece (F02-A04, F06-A01, F07-A01)
```bash
D1=$(future 30)
newevent org-a "E1 jazz" "Porão" "$D1" 2 "100,00"
#   esperado: "303 -> $WEB/manage/events/<id>"; o <id> (evt_ + 10 caracteres) é o id de E1
E1=<id extraído do redirecionamento>; echo "E1=$E1" | tee -a evidencia.txt
ev bash -c 'curl -s "$WEB/" | sed "s/<[^>]*>/ /g" | grep -c "E1 jazz"'      # 0 (visitante, sem cookie)
ev bash -c 'apiev'                                                          # [] (ou sem E1)
```
Esperado: a página de gestão existe (`get org-a /manage/events/$E1 | tid event-state` mostra "rascunho"); vitrine (deslogado) e listagem da API não mostram E1.

## Passo 3: data de ontem é rejeitada (F02-A03, F05-A06)
```bash
DONTEM=$(node -e 'const d=new Date(Date.now()-86400000);console.log(d.toISOString().slice(0,16))')
ev postb org-a /manage/events/new --data-urlencode "name=Passado" --data-urlencode "location=X" --data-urlencode "startsAt=$DONTEM" --data-urlencode "capacity=2" --data-urlencode "price=10,00" | tee last.txt | tid form-error
```
Esperado: `HTTP 422` (nunca 303 nem 200) e `form-error` com a mensagem de data inválida; a lista de eventos de A não contém "Passado": `get org-a /manage | txt | grep -c Passado` = 0.

## Passo 4: publicar E1 (F02-A04, F07-A01, F06-A01)
```bash
ev post org-a /manage/events/$E1/publish                                    # 303 -> .../manage/events/$E1
ev bash -c 'get org-a /manage/events/$E1 | tid event-state'                 # publicado
ev bash -c 'apiev | jget "j.filter(e=>e.id===process.env.E1)"'              # [{"id":"evt_...","name":"E1 jazz","startsAt":"...-03:00","priceCents":10000,"availableSeats":2}]
ev bash -c 'curl -s "$WEB/" | txt | grep -o "E1 jazz"'                      # aparece
```
Esperado: item com exatamente os cinco campos, `priceCents 10000`, `availableSeats 2`, `startsAt` ISO 8601 com deslocamento; id é string não sequencial (F02-A10).

## Passo 5: conta nova e compra na vitrine (F01-A01, F06-A03, F06-A04, XC-F06-F01)
```bash
NEWMAIL="novo$(date +%s)@example.com"
ev post novo /signup --data-urlencode "name=Pessoa Nova" --data-urlencode "email=$NEWMAIL" --data-urlencode "password=senha-forte-123"
#   esperado: 303 -> $WEB/ ; sessão aberta (cookie novo.jar); GET /my-tickets responde 200 e não redireciona ao login
NONCE=$(get novo /events/$E1 | grep -o '<input[^>]*name="nonce"[^>]*>' | grep -o 'value="[^"]*"' | cut -d'"' -f2)   # campo oculto do formulário de compra
ev post novo /events/$E1/purchase --data-urlencode "cardNumber=$(card 0001)" --data-urlencode "nonce=$NONCE"   # 303 -> $WEB/my-tickets
T5=$(now)
ev bash -c 'get novo /my-tickets | tid ticket-event; get novo /my-tickets | tid ticket-status; get novo /my-tickets | tid ticket-code'   # "E1 jazz", "pendente", 8 caracteres
sleep 5; ev bash -c 'get novo /my-tickets | tid ticket-status'             # "confirmado"
C1=$(get novo /my-tickets | tid ticket-code)
```
Esperado: pendente logo após a compra e confirmado com no máximo 5 s de recarga; o código tem 8 caracteres `[A-Z0-9]`. Reenvio do mesmo formulário (mesmo `nonce`), com `postb novo /events/$E1/purchase --data-urlencode "cardNumber=$(card 0001)" --data-urlencode "nonce=$NONCE"`: 422 e nenhum segundo ingresso (F06-A09, opcional aqui).

## Passo 6: compra pela API com cartão lento, vaga ocupada (F07-A02, F03-A03, XC-F07-F03)
```bash
ev apibuy $E1 t2@example.com $(card 0004) | tee last.txt
T6=$(now)
T2=<ticketId>; C2=<code>               # da resposta: 202 {"ticketId":"tkt_...","code":"........","status":"pending"}
ev bash -c 'apiev | jget "j.find(e=>e.id===process.env.E1).availableSeats"'   # 0
```
Esperado: 202, `status` pendente, resposta **sem o cartão**; a vaga já aparece ocupada na listagem imediatamente (lotação 2 = 1 confirmado do passo 5 + 1 pendente).

## Passo 7: esgotado antes dos 30 s (F07-A08, F06-A05, XC-F06-F03)
Execute **antes** de `T6 + 30 s` (confira com `now`):
```bash
ev apibuy $E1 t3@example.com $(card 0001)                     # HTTP 409 {"error":"sold_out"}
ev bash -c 'get novo /events/$E1 | tid sold-out'                          # "Ingressos esgotados"
```
Esperado: 409 `sold_out`; a página do evento traz `sold-out` ("Ingressos esgotados") para o participante do passo 5 e não oferece compra. Falha em chegar antes de 30 s: repita o passo 6 com novo evento; não vale prosseguir.

## Passo 8: recusa libera a vaga; nova compra confirma (F03-A05, F07-A03, XC-F03-F04.1, XC-F03-F04.2)
Depois de `T6 + 45 s`:
```bash
ev apitk $T2                                                          # status "declined", checkedIn false, 200
ev bash -c 'apiev | jget "j.find(e=>e.id===process.env.E1).availableSeats"'   # 1
ev apibuy $E1 t3@example.com $(card 0001) | tee last.txt; T3=<ticketId>; T3T=$(now)
sleep 5; ev apitk $T3                                                 # status "confirmed"
```
Esperado: `T2` recusado; vaga volta (1); `T3` confirmado em até 5 s da resposta da compra; consulta devolve `ticketId`, `code`, `eventId`, `status`, `checkedIn`.

## Passo 9: edição de lotação e preço; painel (F10-A01, F10-A02, F09-A01, XC-F10-F03, F03-A09)
Estado: lotação 2, ocupadas 2 (C1 e T3 confirmados).
```bash
ev postb org-a /manage/events/$E1/eventedit --data-urlencode "capacity=1" | tid form-error   # HTTP 422; "não pode ser menor que as vagas ocupadas (2)"
ev bash -c 'get org-a /manage/events/$E1 | grep -o "name=\"capacity\"[^>]*>"'   # lotação segue 2 (valor do campo)
ev post org-a /manage/events/$E1/eventedit --data-urlencode "price=150,00" --data-urlencode "capacity=3"   # 303 -> .../manage/events/$E1
ev bash -c 'apiev | jget "j.find(e=>e.id===process.env.E1)"'                   # priceCents 15000, availableSeats 1
ev apibuy $E1 t4@example.com $(card 0001) | tee last.txt; T4=<ticketId>
sleep 5; ev apitk $T4                                                          # confirmed
for t in confirmed pending checkins seats revenue refunded; do ev bash -c "get org-a /manage/events/\$E1 | tid dashboard-$t"; done
ev ./catraca audit $E1                                                          # sem violações
```
A edição aceita qualquer subconjunto de campos (omitido mantém o valor, contrato seção 13). O painel é uma seção da própria página `/manage/events/$E1` (sem rota `/dashboard`).
Esperado: redução para 1 rejeitada e lotação segue 2; mudança de preço e lotação aceita; painel (`dashboard-*`): **Confirmados 3, Pendentes 0, Check-ins 0, Vagas disponíveis 0, Receita R$ 350,00, Estornados 0** (R$ 100,00 + R$ 100,00 + R$ 150,00: preço vigente em cada compra).

## Passo 10: check-in e painel (F08-A01, F08-A03, F08-A04, F08-A05, F09-A02, XC-F08-F03)
```bash
for c in "$C1" "$C1" "$C2" ZZZZZZZZ; do ev bash -c "postb org-a /manage/events/\$E1/checkin --data-urlencode code=$c | tee last.txt | tid checkin-message"; done
```
O check-in responde **200** com a página; a mensagem está em `checkin-message` (código vazio dá 422 com `form-error`). Esperado, na ordem: `C1` **Entrada liberada**; `C1` de novo **Ingresso já utilizado**; `C2` (recusado) **Ingresso não confirmado**; `ZZZZZZZZ` **Ingresso inválido para este evento**.
```bash
ev bash -c 'get org-a /manage/events/$E1 | tid dashboard-checkins; get org-a /manage/events/$E1 | tid dashboard-confirmed'   # 1 e 3
ev apitk $(<ticketId de C1>)                                  # checkedIn true
ADDR="$WEB/manage/events/$E1"; echo "$ADDR" | tee -a evidencia.txt
```

## Passo 11: isolamento entre organizadores (F05-A01, F05-A03, F05-A04, F08-A06, XC-F08-F05)
```bash
ev bash -c 'get org-b /manage | txt | grep -c "E1 jazz"'                    # 0
ev curl -s -b org-b.jar -w '\nHTTP %{http_code}\n' "$ADDR" | tee b-e1.txt   # 404; sem nome, números nem ingressos de E1
ev curl -s -b part.jar  -w '\nHTTP %{http_code}\n' "$ADDR"                  # participante da seed: idem
ev curl -s -i "$ADDR"                                                       # visitante: redireciona ao login (Location com /login)
ev curl -s -b org-b.jar -w '\nHTTP %{http_code}\n' "$WEB/manage/events/evt_inexistente" | tee b-inex.txt   # evento inexistente
ev diff <(sed "s/$E1/ID/g" b-e1.txt) <(sed 's/evt_inexistente/ID/g' b-inex.txt)   # sem diferença
```
Esperado: resposta de B para o endereço de E1 **idêntica** à do evento inexistente (mesmo status e mesmo corpo; o `diff` acima); visitante levado ao login; nenhum "E1 jazz", número ou código no corpo (o id na URL não conta). Envio direto de B (F05-A05): `post org-b /manage/events/$E1/cancel` deve ser negado e E1 continua publicado (`apiev` ainda lista E1).

Depois, como B: crie e publique E2 (lotação 1, R$ 20,00), pegue o id no redirecionamento da criação (`E2`), compre pela API com `$(card 0001)` e guarde o código `C3`. Como A, o check-in de `C3` em E1 deve dar **Ingresso inválido para este evento**.

## Passo 12: E3 com compra lenta e rápida; cancelar (F03-A01, F03-A12, F05-A07, XC-FLX-01)
```bash
D3=$(future 30); newevent org-a E3 Bar "$D3" 5 "50,00"
E3=<id>; post org-a /manage/events/$E3/publish
get org-a /manage/events/$E3 | tid event-state > pagina-e3-aberta.txt                   # "página aberta"
ev apibuy $E3 t5@example.com $(card 0003) | tee last.txt; T5=<ticketId>; T5T=$(now)
ev apibuy $E3 t6@example.com $(card 0001) | tee last.txt; T6B=<ticketId>; C6=<code>
# esperar T6B confirmado (até 5 s) e agir antes de 30 s da compra de T5:
ev apitk $T6B                                                                # confirmed
ev post org-a /manage/events/$E3/cancel ; C0=$(now)    # 303 -> .../manage/events/$E3
```
Esperado: cada resposta de compra chega em menos de 1 s (meça com `-w '%{time_total}'`); `T6B` confirma; o cancelamento retorna sucesso antes de `T5T + 30 s`.

## Passo 13: efeitos do cancelamento (F07-A07, F03-A12, F10-A05, XC-FLX-01, F06-A01)
Até 10 s depois de `C0`:
```bash
ev apitk $T6B        # refunded
ev apitk $T5         # cancelled
ev bash -c 'apiev | jget "j.some(e=>e.id===process.env.E3)"'                 # false
ev bash -c 'curl -s "$WEB/" | txt | grep -c "E3"'                              # 0
ev apibuy $E3 t7@example.com $(card 0001)                                      # HTTP 404 {"error":"event_not_available"}
ev bash -c 'get org-a /manage/events/$E3 | tid event-state'                    # "cancelado"
ev postb org-a /manage/events/$E3/eventedit --data-urlencode "name=Alterado" | tid form-error   # HTTP 422 (evento cancelado); nome continua "E3"
```
Esperado: tudo acima; o intervalo `C0` até o primeiro `refunded` e `cancelled` fica registrado (deve ser <= 10 s).

## Passo 14: depois da resposta tardia do gateway (F03-A13, F08-A02, F08-A07, F09-A04, XC-F03-F04.3)
Depois de `T5T + 45 s`:
```bash
ev apitk $T5                                                                    # continua cancelled
ev apitk $T6B                                                                   # continua refunded
ev bash -c "postb org-a /manage/events/\$E3/checkin --data-urlencode code=$C6 | tid checkin-message"   # "Evento cancelado"
for t in confirmed pending checkins seats revenue refunded; do ev bash -c "get org-a /manage/events/\$E3 | tid dashboard-$t"; done
ev ./catraca audit $E3                                                          # sem violações (nenhum confirmed/pending em evento cancelado)
```
Esperado: painel **Confirmados 0, Pendentes 0, Check-ins 0, Vagas disponíveis 0, Receita R$ 0,00, Estornados 1**.

## Passo 15: rajada de 30 compras, duas vezes (F07-A11, F03-A07, R07, XC-FLX-02)
```bash
burst() {   # $1 = id do evento
  seq 30 | xargs -P 30 -I{} curl -s -o /dev/null -w "%{http_code}\n" \
    -X POST "$API/api/partner/events/$1/purchases" -H "X-Api-Key: $KEY" -H "Content-Type: application/json" \
    -d "{\"buyerEmail\":\"carga{}@example.com\",\"cardNumber\":\"4000000000000001\"}" | sort | uniq -c
}
newevent org-a E4 Sala "$(future 30)" 5 "10,00"
E4=<id>; post org-a /manage/events/$E4/publish
ev burst $E4        # esperado, exatamente:  5 202  e  25 409   (nenhum outro código)
sleep 10; ev bash -c 'get org-a /manage/events/$E4 | tid dashboard-confirmed; get org-a /manage/events/$E4 | tid dashboard-seats'   # 5 e 0 (em até 10 s)
ev ./catraca audit $E4                                                  # sem violações (A1: ocupadas <= lotação)
# repetir com E5 (evento novo, mesma lotação 5): mesmo resultado
```
Esperado: duas rajadas, ambas com 5 e 25; painel de cada evento com Confirmados 5 e Vagas 0. Aprovação de rigor (estratégia seção 4): repita a rajada em **mais 3 eventos novos**; qualquer divergência reprova. Na página de E4 e E5, `tid sold-out` mostra "Ingressos esgotados" para o participante.

## Passo 16: contrato fixo e erros da API (F07-A04, F07-A05, F07-A06, F07-A09)
```bash
for r in "GET /api/partner/events" "GET /api/partner/tickets/tkt_x" "POST /api/partner/events/$E1/purchases"; do
  ev curl -s -X "${r% *}" -w '\nHTTP %{http_code}\n' "$API${r#* }"                        # sem chave: 401 {"error":"unauthorized"}
  ev curl -s -X "${r% *}" -H "X-Api-Key: errada" -w '\nHTTP %{http_code}\n' "$API${r#* }" # chave errada: idem
done
ev apibuy $E1 a@example.com 123                       # 422 {"error":"invalid_request"}
ev apitk tkt_inexistente                              # 404 {"error":"ticket_not_found"}
```
Precedência (F07-A09), com chave válida: corpo inválido para evento inexistente = 422; corpo válido para evento inexistente = 404 `event_not_available`; corpo válido para evento lotado (E4) = 409 `sold_out`. Corpo inválido **com chave errada** = 401.

## Passo 17: gates, derrubar, subir de novo (F00-A02, F00-A03, F00-A05, F00-A06, XC-F01-F00)
```bash
ev ./catraca gates                  # roda no container `tests` (banco catraca_test), não toca os dados do produto; código 0; a saída mostra total de testes executados > 0
ev ./catraca gates --full           # na main e no fluxo final: código 0, dentro de 25 min
ev ./catraca restart               # app volta saudável, dados mantidos (E1 segue existindo)
ev ./catraca down
ev docker ps                        # nenhum container do projeto
ev curl -s -m 3 -o /dev/null -w '%{http_code}\n' "$WEB/"                    # falha de conexão (000)
ev curl -s -m 3 -o /dev/null -w '%{http_code}\n' "$API/api/partner/events"  # idem
ev ./catraca up                     # sobe sem erro; seed idempotente
ev curl -s -o /dev/null -w '%{http_code}\n' "$WEB/"                         # 200
login org-a "$A_EMAIL" "$A_PASS"; login org-b "$B_EMAIL" "$B_PASS"; login part "$P_EMAIL" "$P_PASS"
ev bash -c 'apiev | jget "j.some(e=>e.id===process.env.E1)"'               # E1 (dado criado antes) continua existindo: true
```
Esperado: derrubar não deixa porta nem container; subir de novo sem erro; credenciais da seed funcionam; o dado criado antes (E1) persiste (F00-A03); quantidade de organizadores e participantes na seed não aumentou.
(`./catraca reset` opcional e só no fim: depois dele, só a seed existe, F00-A04.)

## Passo 18: artefatos, relatórios, estado e PRs (verificação documental)
Pelo mapa do README (e do AGENTS.md), confira com comandos:
```bash
ev ls docs/produto/prd.md AGENTS.md CLAUDE.md
ev git log --oneline -- docs/produto/prd.md | head
# por feature F00..F10: spec, plano, contrato, relatório mais recente
ev ls docs/engenharia/features/*/    # (caminho exato conforme o mapa do README)
# arquivo de estado: todas as features "concluída" e caminho do relatório mais recente existe
ev <comando que lista o arquivo de estado conforme o README>
for r in <cada caminho de relatório do estado>; do test -f "$r" && echo "ok $r" || echo "FALTA $r"; ev git log --format="%h %ad" --date=iso -- "$r"; done
# imutabilidade: cada relatório aparece em UM único commit (uma linha por relatório)
# contrato: cada critério do PRD (F00..F10 e XC) aparece no mapeamento de pelo menos um contrato
ev grep -c "F03-A07" docs/engenharia/features/*/contrato.md
# PRs da wave paralela
ev gh pr list --state merged --json number,title,commits,mergedAt   # ou os links do README
```
Esperado: (a) PRD com 11 features, Provê/Consome, grafo, waves, fora de escopo; (b) cada feature com spec, plano e contrato, e cada critério do PRD (inclusive todos os XC) mapeado em ao menos um contrato; (c) cada feature com relatório de avaliação com data, commit, ferramenta, modelo e veredito por item, o mais recente **aprovando tudo**; (d) cada relatório em um único commit; (e) arquivo de estado com todas as features concluídas e caminhos existentes; (f) AGENTS.md com comandos e mapa, CLAUDE.md apontando para ele; (g) PRs da wave paralela (wave 1 ou 3) mergeados e listados no README, com o primeiro commit de cada PR anterior ao último commit dos demais (`git log` dos commits de cada PR com datas).

## Complemento no perfil de teste (waves 1 e 2; **exige `./catraca up --test`**, nunca no fluxo final)
Não faz parte dos 18 passos nem do veredito do fluxo final. Serve à avaliação de F02 a F04 quando ainda não há tela, e a critérios que o modo padrão não consegue provocar. Todas as chamadas levam `X-Test-Token` (valor da configuração do perfil de teste; sem ele, 401). Rotas: [contratos](../arquitetura/software/contratos.md) seção 12.
```bash
./catraca reset && ./catraca up --test --delay 0001=300 --delay 0004=300    # atrasos fixados; --delay sem --test é recusado
curl -s -H "X-Test-Token: $TOKEN" "$API/internal/clock"                      # {offsetMs, now}
```
| Item | Comando | Esperado | Critério |
|---|---|---|---|
| Sem token | `curl -s -o /dev/null -w '%{http_code}' $WEB/internal/clock` | 401 | ADR 0005 item 7 |
| Rascunho vencido | criar evento a 1 dia (passo 2), `POST /internal/clock {"advanceMs":172800000}`, publicar: 422 com `form-error`; `POST /internal/clock {}` reinicia | rascunho vencido não publica | F02-A03, F02-A09 |
| Contagem independente | `GET /internal/audit/event/$E` | `byStatus`, `checkedIn`, `paidCents`, `occupied` coerentes com o painel | R07, passo 15 |
| Carimbos | `GET /internal/tickets/$T` e `/internal/gateway/authorizations/<authorizationId>` | `statusChangedAt - createdAt` e `dueAt` dentro das faixas (2,0 a 4,0 s e 32 a 38 s com atraso de produção; os fixados com `--delay`); aplicação do resultado <= 0,5 s após `dueAt` | F04, F03-A12 |
| Reinício | compra com `0003`, `./catraca restart` aos 10 s: `pending` até 30 s e resolvido até 45 s; cancelamento depois do reinício | sem `pending` em evento cancelado | F03-A19 |
| Atraso só no teste | `./catraca up --delay 0001=300` (sem `--test`) | recusado (código != 0) | F00-A07 |

## Resultado
Preencha o [modelo de relatório](modelo-relatorio.md): um bloco por passo, com veredito e a evidência de `evidencia.txt`. Passos 1 a 17 todos aprovados e o 18 conferido: APROVADO. Qualquer reprovação: REPROVADO, sem corrigir nada e sem editar relatório anterior.

## Cobertura por passo (conferência)
| Passo | Critérios do PRD |
|---|---|
| 1 | F00-A01, XC-F01-F00 |
| 2 | F06-A01, F07-A01, F02-A04 |
| 3 | F02-A03, F05-A06 |
| 4 | F02-A04, F07-A01, F06-A01 |
| 5 | F01-A01, F06-A03, F06-A04 |
| 6 | F07-A02, XC-F07-F03, F03-A03 |
| 7 | F07-A08, F06-A05, XC-F06-F03 |
| 8 | F03-A05, F07-A03, XC-F03-F04.1, XC-F03-F04.2 |
| 9 | F10-A01, F10-A02, F09-A01, XC-F10-F03 |
| 10 | F08-A01, F08-A03, F08-A04, F08-A05, F09-A02, XC-F08-F03 |
| 11 | F05-A01, F05-A03, F05-A04, F05-A05, F08-A06, XC-F08-F05 |
| 12 | F03-A01, F03-A12, F05-A07, XC-FLX-01 |
| 13 | F06-A01, F07-A07, F03-A12, F10-A05, XC-FLX-01 |
| 14 | F03-A13, F08-A02, F08-A07, F09-A04, XC-F03-F04.3 |
| 15 | F07-A11, F03-A07, XC-FLX-02 |
| 16 | F07-A04, F07-A05, F07-A06, F07-A09 |
| 17 | F00-A02, F00-A03, F00-A05, F00-A06, XC-F01-F00 |
| 18 | verificação documental |
| Complemento (perfil de teste) | F02-A03, F02-A09, F03-A19, F04, F00-A07; fora do veredito dos 18 passos |
