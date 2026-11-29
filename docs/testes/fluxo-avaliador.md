# Fluxo do avaliador: roteiro executável

Dono: testador. Verifica, em clone limpo e no **modo padrão**, os 18 passos que cobram a entrega. Critérios do PRD entre parênteses (ver [mapa de cobertura](../produto/prd.md), seção 10). Evidência e relatório: [estratégia](estrategia.md) seção 11 e [modelo](modelo-relatorio.md).

Se qualquer verificação dos passos 1 a 17 falhar, a entrega está incompleta, independentemente do que digam relatórios anteriores.

## 0. Preparação

### Ambiente
Linux ou macOS com Docker, Git e Node LTS (nada mais). Pasta vazia. Sem variável de ambiente do projeto definida (em especial, sem `CATRACA_PROFILE` e sem `GATEWAY_DELAY_MS_*`): o fluxo valida o modo padrão.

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
txt()   { sed -e 's/<script[^>]*>.*<\/script>//g' -e 's/<[^>]*>/ /g' | tr -s ' \n\t' ' '; echo; }   # página -> texto
# sessão por pessoa: jar próprio. Toda requisição que muda dado leva Origin (proteção de CSRF).
login() { curl -s -c "$1.jar" -b "$1.jar" -o /dev/null -w '%{http_code} -> %{redirect_url}\n' -X POST "$WEB/login" -H "Origin: $WEB" --data-urlencode "email=$2" --data-urlencode "password=$3"; }
get()   { curl -s -b "$1.jar" "$WEB$2"; }
post()  { j="$1"; p="$2"; shift 2; curl -s -b "$j.jar" -c "$j.jar" -o /dev/null -w '%{http_code} -> %{redirect_url}\n' -X POST "$WEB$p" -H "Origin: $WEB" "$@"; }
card()  { echo "4000000000000$1"; }                 # card 001 -> 4000000000000001
apibuy(){ curl -s -w '\nHTTP %{http_code}\n' -X POST "$API/api/partner/events/$1/purchases" -H "X-Api-Key: $KEY" -H "Content-Type: application/json" -d "{\"buyerEmail\":\"$2\",\"cardNumber\":\"$3\"}"; }
apiev() { curl -s -H "X-Api-Key: $KEY" "$API/api/partner/events"; }
apitk() { curl -s -w '\nHTTP %{http_code}\n' -H "X-Api-Key: $KEY" "$API/api/partner/tickets/$1"; }
future(){ node -e 'const d=new Date();d.setDate(d.getDate()+'"$1"');d.setHours(21,0,0,0);const p=n=>String(n).padStart(2,"0");console.log(`${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T21:00`)'; }
```
**Nomes de campo dos formulários** (`email`, `password`, `name`, `location`, `startsAt`, `capacity`, `price`, `cardNumber`, `code`) são os que a interface expõe: antes de usar, confira com `curl -s $WEB/login | grep -io '<input[^>]*>'` e com o mesmo comando em `/signup`, `/manage/events/new`, na página do evento e na seção de check-in; ajuste os nomes nas funções se diferirem e registre o ajuste no relatório. Rotas conforme [contratos](../arquitetura/software/contratos.md) seções 5 a 10.

Convenção de tempo: `T0` é o instante em que a resposta de uma compra chega; `C0` o instante em que a resposta de cancelar chega. Guarde com `T6=$(now)`.

## Passo 1: subir do zero (F00-A01, XC-F01-F00)
```bash
git clone <URL do repositório> repo && cd repo
ev ./catraca up                                  # esperado: só retorna com o produto saudável; código 0
ev curl -s -o /dev/null -w '%{http_code}\n' "$WEB/"                      # 200
ev curl -s -w '\nHTTP %{http_code}\n' "$API/api/partner/events"          # 401 {"error":"unauthorized"}
ev curl -s -o /dev/null -w '%{http_code}\n' "$WEB/internal/events/x"     # 404 (modo padrão não expõe /internal)
login org-a "$A_EMAIL" "$A_PASS"; login org-b "$B_EMAIL" "$B_PASS"; login part "$P_EMAIL" "$P_PASS"
```
Esperado: subida sem outro passo; os três logins redirecionam sem erro (não voltam ao formulário de login com mensagem). Confira que existem exatamente 2 organizadores e 1 participante: os três entram e uma segunda tentativa de seed (passo 17) não cria outros.
Aprovado se: tudo acima; reprovado se for preciso qualquer comando adicional.

## Passo 2: E1 em rascunho não aparece (F02-A04, F06-A01, F07-A01)
```bash
D1=$(future 30)
post org-a /manage/events/new --data-urlencode "name=E1 jazz" --data-urlencode "location=Porão" --data-urlencode "startsAt=$D1" --data-urlencode "capacity=2" --data-urlencode "price=100,00"
#   esperado: 303 para /manage/events/<id>; o <id> é o id de E1
E1=<id extraído do redirecionamento>; echo "E1=$E1" | tee -a evidencia.txt
ev bash -c 'curl -s "$WEB/" | sed "s/<[^>]*>/ /g" | grep -c "E1 jazz"'      # 0 (visitante, sem cookie)
ev bash -c 'apiev'                                                          # [] (ou sem E1)
```
Esperado: a página de gestão existe; vitrine (deslogado) e listagem da API não mostram E1.

## Passo 3: data de ontem é rejeitada (F02-A03, F05-A06)
```bash
DONTEM=$(node -e 'const d=new Date(Date.now()-86400000);console.log(d.toISOString().slice(0,16))')
ev post org-a /manage/events/new --data-urlencode "name=Passado" --data-urlencode "location=X" --data-urlencode "startsAt=$DONTEM" --data-urlencode "capacity=2" --data-urlencode "price=10,00"
```
Esperado: resposta com erro de formulário (não é redirecionamento para uma página de evento); a lista de eventos de A não contém "Passado": `get org-a /manage | txt | grep -c Passado` = 0.

## Passo 4: publicar E1 (F02-A04, F07-A01, F06-A01)
```bash
ev post org-a /manage/events/$E1/publish
ev bash -c 'apiev | jget "j.filter(e=>e.id===process.env.E1)"'              # [{"id":"evt_...","name":"E1 jazz","startsAt":"...-03:00","priceCents":10000,"availableSeats":2}]
ev bash -c 'curl -s "$WEB/" | txt | grep -o "E1 jazz"'                      # aparece
```
Esperado: item com exatamente os cinco campos, `priceCents 10000`, `availableSeats 2`, `startsAt` ISO 8601 com deslocamento; id é string não sequencial (F02-A10).

## Passo 5: conta nova e compra na vitrine (F01-A01, F06-A03, F06-A04, XC-F06-F01)
```bash
NEWMAIL="novo$(date +%s)@example.com"
ev post novo /signup --data-urlencode "name=Pessoa Nova" --data-urlencode "email=$NEWMAIL" --data-urlencode "password=senha-forte-123"
#   esperado: sessão aberta (cookie novo.jar); GET /my-tickets responde 200 e não redireciona ao login
ev bash -c 'get novo /events/$E1 | grep -io "<form[^>]*>\|<input[^>]*>"'    # confira os campos
ev post novo /events/$E1/purchase --data-urlencode "cardNumber=$(card 0001)"   # + campo nonce do formulário, se houver
T5=$(now); ev bash -c 'get novo /my-tickets | txt'                          # evento, "pendente" e um código de 8 caracteres
# recarregar até 5 s depois:
sleep 5; ev bash -c 'get novo /my-tickets | txt'                            # "confirmado"
C1=<código de 8 caracteres A-Z0-9 da página>
```
Esperado: pendente logo após a compra e confirmado com no máximo 5 s de recarga; o código tem 8 caracteres `[A-Z0-9]`. Reenvio do mesmo formulário (mesmo `nonce`) não cria segundo ingresso (F06-A09, opcional aqui).

## Passo 6: compra pela API com cartão lento, vaga ocupada (F07-A02, F03-A03, XC-F07-F03)
```bash
ev apibuy $E1 t2@example.com $(card 0004) | tee last.txt
T6=$(now)
T2=<ticketId>; C2=<code>               # da resposta: 202 {"ticketId":"tkt_...","code":"........","status":"pending"}
ev bash -c 'apiev | jget "j.find(e=>e.id===process.env.E1).availableSeats"'   # 0
```
Esperado: 202, `status` pendente, resposta **sem o cartão**; a vaga já aparece ocupada na listagem imediatamente (lotação 2 = 1 confirmado/pendente do passo 5 + 1 pendente).

## Passo 7: esgotado antes dos 30 s (F07-A08, F06-A05, XC-F06-F03)
Execute **antes** de `T6 + 30 s` (confira com `now`):
```bash
ev apibuy $E1 t3@example.com $(card 0001)                     # HTTP 409 {"error":"sold_out"}
ev bash -c 'get novo /events/$E1 | txt | grep -o "Ingressos esgotados"'   # presente
```
Esperado: 409 `sold_out`; a vitrine mostra "Ingressos esgotados" para o participante do passo 5 e não oferece compra. Falha em chegar antes de 30 s: repita o passo 6 com novo evento; não vale prosseguir.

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
ev post org-a /manage/events/$E1/eventedit --data-urlencode "capacity=1"       # rejeitado: lotação continua 2 ("não pode ser menor que as vagas ocupadas (2)")
ev bash -c 'get org-a /manage/events/$E1/eventedit | txt'                      # mostra lotação 2
ev post org-a /manage/events/$E1/eventedit --data-urlencode "price=150,00" --data-urlencode "capacity=3"   # aceito
ev bash -c 'apiev | jget "j.find(e=>e.id===process.env.E1)"'                   # priceCents 15000, availableSeats 1
ev apibuy $E1 t4@example.com $(card 0001) | tee last.txt; T4=<ticketId>
sleep 5; ev apitk $T4                                                          # confirmed
ev bash -c 'get org-a /manage/events/$E1/dashboard | txt'
```
(Se o formulário de edição exigir todos os campos, reenvie os valores atuais com o campo alterado.)
Esperado: redução para 1 rejeitada e lotação segue 2; mudança de preço e lotação aceita; painel: **Confirmados 3, Pendentes 0, Check-ins 0, Vagas disponíveis 0, Receita R$ 350,00, Estornados 0** (R$ 100,00 + R$ 100,00 + R$ 150,00: preço vigente em cada compra).

## Passo 10: check-in e painel (F08-A01, F08-A03, F08-A04, F08-A05, F09-A02, XC-F08-F03)
```bash
for c in "$C1" "$C1" "$C2" ZZZZZZZZ; do ev post org-a /manage/events/$E1/checkin --data-urlencode "code=$c"; done
```
O resultado do check-in aparece na resposta (corpo, ou na página seguinte): use `curl -s ... | txt` na mesma chamada. Esperado, na ordem: `C1` **Entrada liberada**; `C1` de novo **Ingresso já utilizado**; `C2` (recusado) **Ingresso não confirmado**; `ZZZZZZZZ` **Ingresso inválido para este evento**.
```bash
ev bash -c 'get org-a /manage/events/$E1/dashboard | txt'    # Check-ins 1; Confirmados continua 3
ev apitk $(<ticketId de C1>)                                  # checkedIn true
ADDR="$WEB/manage/events/$E1"; echo "$ADDR" | tee -a evidencia.txt
```

## Passo 11: isolamento entre organizadores (F05-A01, F05-A03, F05-A04, F08-A06, XC-F08-F05)
```bash
ev bash -c 'get org-b /manage | txt | grep -c "E1 jazz"'                    # 0
ev curl -s -b org-b.jar -w '\nHTTP %{http_code}\n' "$ADDR"                  # 404; sem nome, números nem ingressos de E1
ev curl -s -b part.jar  -w '\nHTTP %{http_code}\n' "$ADDR"                  # participante da seed: idem
ev curl -s -w '\nHTTP %{http_code}\n' "$ADDR"                               # visitante: redireciona ao login (302)
ev curl -s -b org-b.jar -w '\nHTTP %{http_code}\n' "$WEB/manage/events/evt_inexistente"   # resposta de evento inexistente
```
Esperado: resposta de B para o endereço de E1 **idêntica** à do evento inexistente (mesmo status e mesmo corpo; compare com `diff`); visitante levado ao login; nenhum "E1 jazz", número ou código no corpo (o id na URL não conta). Envio direto de B (F05-A05): `post org-b /manage/events/$E1/cancel` deve ser negado e E1 continua publicado (`apiev` ainda lista E1).

Depois, como B: crie e publique E2 (lotação 1, R$ 20,00), pegue o id na listagem da API (`E2`), compre pela API com `$(card 0001)` e guarde o código `C3`. Como A, o check-in de `C3` em E1 deve dar **Ingresso inválido para este evento**.

## Passo 12: E3 com compra lenta e rápida; cancelar (F03-A01, F03-A12, F05-A07, XC-FLX-01)
```bash
D3=$(future 30); post org-a /manage/events/new --data-urlencode "name=E3" --data-urlencode "location=Bar" --data-urlencode "startsAt=$D3" --data-urlencode "capacity=5" --data-urlencode "price=50,00"
E3=<id>; post org-a /manage/events/$E3/publish
get org-a /manage/events/$E3 | txt > pagina-e3-aberta.txt                   # "página aberta"
ev apibuy $E3 t5@example.com $(card 0003) | tee last.txt; T5=<ticketId>; T5T=$(now)
ev apibuy $E3 t6@example.com $(card 0001) | tee last.txt; T6B=<ticketId>; C6=<code>
# esperar T6B confirmado (até 5 s) e agir antes de 30 s da compra de T5:
ev apitk $T6B                                                                # confirmed
ev post org-a /manage/events/$E3/cancel ; C0=$(now)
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
ev bash -c 'get org-a /manage/events/$E3 | txt'                                # sem formulário de edição; "Evento cancelado"
ev post org-a /manage/events/$E3/eventedit --data-urlencode "name=Alterado"    # rejeitado; nome continua "E3"
```
Esperado: tudo acima; o intervalo `C0` até o primeiro `refunded` e `cancelled` fica registrado (deve ser <= 10 s).

## Passo 14: depois da resposta tardia do gateway (F03-A13, F08-A02, F08-A07, F09-A04, XC-F03-F04.3)
Depois de `T5T + 45 s`:
```bash
ev apitk $T5                                                                    # continua cancelled
ev apitk $T6B                                                                   # continua refunded
ev post org-a /manage/events/$E3/checkin --data-urlencode "code=$C6"            # "Evento cancelado" (ou a página exibe a mensagem no lugar do campo)
ev bash -c 'get org-a /manage/events/$E3/dashboard | txt'
```
Esperado: painel **Confirmados 0, Pendentes 0, Check-ins 0, Vagas disponíveis 0, Receita R$ 0,00, Estornados 1**.

## Passo 15: rajada de 30 compras, duas vezes (F07-A11, F03-A07, R07, XC-FLX-02)
```bash
burst() {   # $1 = id do evento
  seq 30 | xargs -P 30 -I{} curl -s -o /dev/null -w "%{http_code}\n" \
    -X POST "$API/api/partner/events/$1/purchases" -H "X-Api-Key: $KEY" -H "Content-Type: application/json" \
    -d "{\"buyerEmail\":\"carga{}@example.com\",\"cardNumber\":\"4000000000000001\"}" | sort | uniq -c
}
post org-a /manage/events/new --data-urlencode "name=E4" --data-urlencode "location=Sala" --data-urlencode "startsAt=$(future 30)" --data-urlencode "capacity=5" --data-urlencode "price=10,00"
E4=<id>; post org-a /manage/events/$E4/publish
ev burst $E4        # esperado, exatamente:  5 202  e  25 409   (nenhum outro código)
sleep 10; ev bash -c 'get org-a /manage/events/$E4/dashboard | txt'    # Confirmados 5, Vagas disponíveis 0 (em até 10 s)
# repetir com E5 (evento novo, mesma lotação 5): mesmo resultado
```
Esperado: duas rajadas, ambas com 5 e 25; painel de cada evento com Confirmados 5 e Vagas 0. Aprovação de rigor (estratégia seção 4): repita a rajada em **mais 3 eventos novos**; qualquer divergência reprova. Na vitrine, E4 e E5 mostram "Ingressos esgotados" para o participante.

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
ev ./catraca gates                  # código 0; a saída mostra total de testes executados > 0
ev ./catraca gates --full           # na main e no fluxo final: código 0, dentro de 25 min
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
(`./catraca reset` opcional: depois dele, só a seed existe, F00-A04.)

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
