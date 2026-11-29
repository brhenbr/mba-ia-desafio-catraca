# F05: Área do organizador e página de gestão: contrato de verificação

Dono: engenheiro (escreve); avaliador (executa). Origem dos critérios: [PRD](../../../produto/prd.md) seção 7 (F05-A01 a A09) e seção 8 (XC com F05). Spec: [spec.md](spec.md). Contrato do módulo, formulários, marcadores e textos: [contratos.md §5, §13, §14 e §15](../../../arquitetura/software/contratos.md).

## 1. Pré-requisitos de ambiente
- Docker (Compose v2, daemon ativo), Git e `curl`; Node não é necessário no host. Comandos a partir da raiz do repositório, no commit informado na passagem.
- Subir em **perfil de teste**: `./catraca reset && ./catraca up --test` (porta padrão `18080`; com outra, defina `CATRACA_PORT` e `WEB`). As telas de login são de F06 e ainda não existem: a sessão vem de `POST /internal/accounts/login`, com as contas de demonstração do [README](../../../../README.md). Os formulários de F05 são exercidos como o navegador os envia (urlencoded, cookie e `Origin`).
- Os blocos `sh` da seção 2 formam **uma sessão contínua de shell** (as variáveis passam de um bloco ao seguinte). Cada bloco imprime `--- Vxx`; o resultado esperado está logo abaixo dele.

```sh
WEB=${WEB:-http://localhost:18080}; T='X-Test-Token: catraca-test-token'
signin() { curl -s -D - -o /dev/null -H "$T" -H 'Content-Type: application/json' -d "{\"email\":\"$1\",\"password\":\"$2\"}" "$WEB/internal/accounts/login" | tr -d '\r' | sed -n 's/^set-cookie: \(sid=[^;]*\).*/\1/Ip'; }
A=$(signin organizador.a@catraca.test organizadorA-2026)
B=$(signin organizador.b@catraca.test organizadorB-2026)
P=$(signin participante@catraca.test participante-2026)
# 1o argumento: cookie ("" = visitante)
page()  { curl -s -H "Cookie: $1" "$WEB$2"; }
see()   { curl -s -o /dev/null -w '%{http_code} -> %{redirect_url}\n' -H "Cookie: $1" "$WEB$2"; }
send()  { c=$1; u=$2; shift 2; curl -s -o /dev/null -w '%{http_code} -> %{redirect_url}\n' -X POST -H "Cookie: $c" -H "Origin: $WEB" "$@" "$WEB$u"; }
sendb() { c=$1; u=$2; shift 2; curl -s -w '\nHTTP %{http_code}\n' -X POST -H "Cookie: $c" -H "Origin: $WEB" "$@" "$WEB$u"; }
full()  { m=$1; c=$2; u=$3; curl -s -i -X "$m" -H "Cookie: $c" -H "Origin: $WEB" "$WEB$u" | tr -d '\r' | grep -vi '^date:'; }
tid()   { grep -o "data-testid=\"$1\"[^>]*>[^<]*" | sed 's/.*>//'; }
secs()  { grep -o 'data-section-id="[^"]*"' | cut -d'"' -f2 | tr '\n' ' '; echo; }
FUT=$(date -u -d '+30 days' +%Y-%m-%dT21:00 2>/dev/null || date -u -v+30d +%Y-%m-%dT21:00)
YDAY=$(date -u -d '-1 day' +%Y-%m-%dT21:00 2>/dev/null || date -u -v-1d +%Y-%m-%dT21:00)
mk()    { send "$1" /manage/events/new --data-urlencode "name=$2" --data-urlencode "location=${5:-Porao-9137}" --data-urlencode "startsAt=${3:-$FUT}" --data-urlencode "capacity=${4:-4321}" --data-urlencode "price=987,65"; }
idof()  { grep -o 'evt_[a-z0-9]\{10\}'; }
onsale() { curl -s -H "$T" "$WEB/internal/events/on-sale" | grep -c "$1"; }
echo "${A:+A ok} ${B:+B ok} ${P:+P ok}"
```
Esperado: `A ok B ok P ok`.

## 2. Itens verificáveis por comando

### Criação, lista, URL e estados
| Item | Critérios |
|---|---|
| V01 | F05-A06 |
| V02 | F05-A01, F05-A02, XC-F05-F01 (organizador vê os seus) |
| V03 | F05-A07, XC-F05-F02 |

```sh
echo "--- V01 criar: data de ontem é rejeitada com mensagem; válido nasce rascunho"
sendb "$A" /manage/events/new --data-urlencode "name=Passado-V01" --data-urlencode location=X --data-urlencode "startsAt=$YDAY" --data-urlencode capacity=2 --data-urlencode price=10,00 > v01.txt
tail -1 v01.txt; tid form-error < v01.txt
page "$A" /manage | grep -c Passado-V01                       # 0
R=$(mk "$A" Segredo-7734); echo "$R"; E1=$(echo "$R" | idof)
page "$A" /manage/events/$E1 | tid event-state
```
Esperado: `HTTP 422`, `A data deve ser futura`, `0`, `303 -> .../manage/events/evt_...` e `rascunho`.

```sh
echo "--- V02 lista só do dono; endereço próprio, estável e o mesmo ao reabrir pela lista"
page "$A" /manage | grep -c "data-event-id=\"$E1\""          # 1
page "$B" /manage | grep -cE "Segredo-7734|$E1"              # 0
page "$A" /manage | grep -o "href=\"/manage/events/$E1\""
[ "$(page "$A" /manage/events/$E1)" = "$(page "$A" /manage/events/$E1)" ] && echo ESTAVEL
page "$A" /manage/events/$E1 | grep -c Segredo-7734          # maior que 0
```
Esperado: `1`, `0`, o `href`, `ESTAVEL` e um número maior que 0.

```sh
echo "--- V03 publicar e cancelar pela tela; F02 muda a cada ação"
page "$A" /manage/events/$E1 | grep -oE 'data-testid="(publish|cancel|edit)-form"'
onsale $E1                                                   # 0
send "$A" /manage/events/$E1/publish
page "$A" /manage/events/$E1 | tid event-state; onsale $E1
page "$A" /manage/events/$E1 | grep -oE 'data-testid="(publish|cancel|edit)-form"'
curl -s -H "$T" $WEB/internal/events/$E1; echo
E9=$(mk "$A" Para-cancelar | idof); send "$A" /manage/events/$E9/publish; send "$A" /manage/events/$E9/cancel
page "$A" /manage/events/$E9 | tid event-state; onsale $E9
page "$A" /manage/events/$E9 | grep -cE 'data-testid="(publish|cancel|edit)-form"'
for a in publish cancel; do sendb "$A" /manage/events/$E9/$a > v03.txt; tail -1 v03.txt; tid form-error < v03.txt; done
curl -s -H "$T" $WEB/internal/events/$E9; echo
```
Esperado, em ordem: `data-testid="publish-form"`; `0`; `303 -> .../manage/events/<E1>`; `publicado`; `1`; `data-testid="cancel-form"`; o evento com `"state":"published"`, `"capacity":4321`, `"priceCents":98765`; dois `303`; `cancelado`; `0`; `0`; duas vezes `HTTP 422` com `Ação não permitida neste estado`; o evento com `"state":"cancelled"`.

### Acesso (R13)
| Item | Critérios |
|---|---|
| V04 | F05-A03, F05-A09 |
| V05 | F05-A04, XC-F05-F01 (participante e visitante negados) |
| V06 | F05-A05 |
| V07 | ADR 0006 (Origin) |

```sh
echo "--- V04 B: evento de A, inexistente e rota desconhecida dão a mesma resposta (status, cabeçalhos e corpo)"
REF=$(full GET "$B" /rota-que-nao-existe); echo "$REF" | head -1
for r in "GET " "GET /example" "POST /publish" "POST /cancel" "POST /example"; do
  m=${r%% *}; s=${r#* }
  X=$(full $m "$B" /manage/events/$E1$s); Y=$(full $m "$B" /manage/events/evt_zzzzzzzzzz$s)
  [ "$X" = "$Y" ] && [ "$X" = "$REF" ] && echo "IGUAL $m $s" || echo "DIFERENTE $m $s"
  echo "$X" | grep -cE "Segredo-7734|Porao-9137|4321|987,65|$E1"
done
```
Esperado: `HTTP/1.1 404 Not Found`; para cada uma das 5 rotas, `IGUAL` seguido de `0`.

```sh
echo "--- V05 participante: 404 idêntico em tudo; visitante: 303 ao login"
for r in "GET /manage" "GET /manage/events/new" "POST /manage/events/new" "GET /manage/events/$E1" "GET /manage/events/$E1/example" "POST /manage/events/$E1/cancel"; do
  m=${r%% *}; u=${r#* }
  [ "$(full $m "$P" $u)" = "$(full $m "$P" /rota-que-nao-existe)" ] && echo "P 404-IGUAL $r" || echo "P DIFERENTE $r"
done
see "" /manage; see "" /manage/events/new; see "" /manage/events/$E1; see "" /manage/events/$E1/example
send "" /manage/events/$E1/cancel
page "" /manage/events/$E1 | grep -cE "Segredo-7734|Porao-9137|4321"   # 0
```
Esperado: 6 linhas `P 404-IGUAL`; depois cinco `303` para `.../login?next=` com o caminho codificado (`%2Fmanage`, `%2Fmanage%2Fevents%2Fnew`, `%2Fmanage%2Fevents%2F<E1>`, `...%2Fexample` e, no POST, `%2Fmanage%2Fevents%2F<E1>`); `0`. O destino `/login` responde 404 até F06.

```sh
echo "--- V06 envio direto de publicar e cancelar por B, participante e visitante: negado, estado intacto"
E2=$(mk "$A" Rascunho-V06 | idof)
for c in "$B" "$P" ""; do send "$c" /manage/events/$E2/publish; send "$c" /manage/events/$E1/cancel; done
page "$A" /manage/events/$E2 | tid event-state; page "$A" /manage/events/$E1 | tid event-state
```
Esperado: B e participante `404`, visitante `303`; depois `rascunho` e `publicado`.

```sh
echo "--- V07 sem Origin ou com Origin alheio: 403 mesmo para o dono"
curl -s -o /dev/null -w '%{http_code}\n' -X POST -H "Cookie: $A" $WEB/manage/events/$E1/cancel
curl -s -o /dev/null -w '%{http_code}\n' -X POST -H "Cookie: $A" -H 'Origin: http://evil.example' $WEB/manage/events/$E1/cancel
curl -s -o /dev/null -w '%{http_code}\n' -X POST -H "Cookie: $A" -H 'Origin: http://evil.example' --data-urlencode name=CSRF --data-urlencode location=X --data-urlencode "startsAt=$FUT" --data-urlencode capacity=1 --data-urlencode price=1 $WEB/manage/events/new
page "$A" /manage/events/$E1 | tid event-state; page "$A" /manage | grep -c '>CSRF<'
```
Esperado: `403` três vezes, `publicado` e `0`.

### Escape e ponto de extensão
| Item | Critérios |
|---|---|
| V08 | estratégia de testes §7 (XSS) |
| V09 | contratos §5 (seção de exemplo, `renderPage`) |
| V10 | F05-A08, F05-A09 (seção nova) |

```sh
echo "--- V08 dado do organizador aparece escapado"
E3=$(mk "$A" '<script>alert("x")</script>' "$FUT" 3 '"><img src=x onerror=alert(1)>' | idof)
for u in /manage /manage/events/$E3; do page "$A" $u | grep -cE '<script|<img'; page "$A" $u | grep -c '&lt;script&gt;'; done
```
Esperado: para cada uma das duas páginas, `0` e um número maior que 0.

```sh
echo "--- V09 seção de exemplo: GET 200, POST 200 com eco, POST vazio 422"
page "$A" /manage/events/$E1 | secs
see "$A" /manage/events/$E1/example
sendb "$A" /manage/events/$E1/example --data-urlencode 'note=oi' > v09.txt; tail -1 v09.txt; tid example-echo < v09.txt; tid event-state < v09.txt
sendb "$A" /manage/events/$E1/example --data-urlencode 'note=' > v09.txt; tail -1 v09.txt; tid form-error < v09.txt
```
Esperado: `example`; `200 -> `; `HTTP 200`, `oi`, `publicado`; `HTTP 422`, `Informe o texto`.

```sh
echo "--- V10 seção nova sem alterar nenhum arquivo existente (cria uma pasta, reconstrói, remove)"
mkdir -p src/modules/zz_probe
cat > src/modules/zz_probe/index.ts <<'EOF'
import { html } from '../../core/html.ts';
import type { Module } from '../../core/types.ts';
import { getManageApi } from '../manage/api.ts';

const probe: Module = {
  name: 'zz_probe',
  dependsOn: ['manage'],
  register(ctx) {
    getManageApi(ctx).addSection({
      id: 'zz-probe',
      title: 'Sonda',
      order: 5,
      async render() {
        return html`<p data-testid="zz-probe">sonda presente</p>`;
      },
      routes(scope) {
        scope.get('/ping', async () => ({ ping: 'pong' }));
        scope.post('/ping', async () => ({ ping: 'post' }));
      },
    });
  },
};
export default probe;
EOF
git status --porcelain --untracked-files=all | grep -v '^?? v0'
./catraca up --test > v10-up.log 2>&1; echo "up $?"
page "$A" /manage/events/$E1 | secs; page "$A" /manage/events/$E1 | tid zz-probe
page "$A" /manage/events/$E1/zz-probe/ping; echo
for c in "$B" "$P" ""; do see "$c" /manage/events/$E1/zz-probe/ping; send "$c" /manage/events/$E1/zz-probe/ping; done
[ "$(full GET "$B" /manage/events/$E1/zz-probe/ping)" = "$(full GET "$B" /manage/events/evt_zzzzzzzzzz/zz-probe/ping)" ] && echo "ALHEIO = INEXISTENTE"
rm -rf src/modules/zz_probe; ./catraca up --test > v10-up.log 2>&1; echo "up $?"
page "$A" /manage/events/$E1 | secs
rm -f v01.txt v03.txt v09.txt v10-up.log
```
Esperado: o `git status` lista **só** `?? src/modules/zz_probe/index.ts`; `up 0`; `zz-probe example`; `sonda presente`; `{"ping":"pong"}`; B e participante `404` (GET e POST), visitante `303` (GET e POST); `ALHEIO = INEXISTENTE`; `up 0`; `example`.

### Testes automatizados do gate (`./catraca gates`)
Nomes de arquivo para procurar na saída verbose do vitest.
| Item | Arquivo | O que prova | Critérios |
|---|---|---|---|
| V11 | `src/modules/manage/manage.test.ts` | ordem e validação do registro de seções; `getManageApi`; leitura e conversão do formulário; textos da §15 | F05-A06, A08 |
| V12 | `tests/integration/f05-access.test.ts` | lista por dono; em todas as rotas (inclusive seção) alheio = inexistente = rota desconhecida em status, cabeçalhos e corpo; ids malformados sem 500; HEAD; participante e visitante; envio direto; campos forjados; Origin | F05-A01, A03, A04, A05, A09, XC-F05-F01 |
| V13 | `tests/integration/f05-forms.test.ts` | criação e matriz de erros (422, texto, nada criado, valores reexibidos); URL estável; ciclo publicar e cancelar; ações fora do estado; cancelamentos simultâneos (3 ou 20 rodadas); 503 com a linha do evento travada; rascunho vencido (relógio injetado); escape | F05-A02, A06, A07, XC-F05-F02 |
| V14 | `tests/integration/f05-sections.test.ts` | módulo criado em tempo de teste só com `getManageApi`: aparece, ordena, tem rota GET, POST e PUT, `renderPage` 200 e 422, guarda herdada sem rodar o manipulador, `isAvailable` (fragmento no topo), releitura do estado, id repetido, reservado, inválido ou tardio derruba, isolamento entre aplicações e perfil padrão | F05-A07, A08, A09 |
| V15 | `tests/integration/f05-xc.test.ts` | contas da seed: sessão de F01 na área (inclusive após logout) e estado em F02 a cada ação da tela | XC-F05-F01, XC-F05-F02 |

## 3. Cobertura dos critérios de F05
| Critério | Itens |
|---|---|
| F05-A01 | V02, V12 |
| F05-A02 | V02, V13 |
| F05-A03 | V04, V12 |
| F05-A04 | V05, V12 |
| F05-A05 | V06, V12 |
| F05-A06 | V01, V11, V13 |
| F05-A07 | V03, V13, V14 (a ausência do `edit-form` real depende de F10; ver §4) |
| F05-A08 | V10, V14 |
| F05-A09 | V04, V10, V12, V14 |

## 4. Cross-feature de que F05 participa
As partes que dependem de outra feature **não contam para aprovar F05**.

| XC | Parte verificada em F05 | Itens | Parte que depende de outra feature |
|---|---|---|---|
| XC-F05-F01 | com a sessão de F01, o organizador vê a lista dos seus eventos; participante recebe 404 e visitante vai ao login | V02, V05, V15 | entrar pela tela `/login` e voltar pelo `next`: **F06** |
| XC-F05-F02 | criar, publicar e cancelar pela tela mudam o estado em F02; publicado entra em eventos à venda e cancelado sai | V01, V03, V15 | nenhuma (vitrine e API que mostram a lista são F06 e F07) |
| XC-F08-F05 | seção registrada aparece para o dono, não para B; a guarda é a de F05 | V10, V14 | a seção de check-in: **F08** |
| XC-F09-F05 | idem; B não recebe conteúdo de seção | V04, V10, V14 | os números do painel: **F09** |
| XC-F10-F05 | idem; `isAvailable` esconde a seção em evento cancelado; o `render` recebe os valores atuais do evento | V10, V14 | o `edit-form` e suas rotas: **F10** |
| XC-FLX-01 (parte da gestão) | cancelar pela tela de gestão; depois não há `publish-form`, `cancel-form` nem `edit-form` | V03 | ingressos estornados e cancelados em até 10 s: **F03**; edição ausente com a seção real: **F10** |

## 5. Fora deste contrato
Telas de cadastro, login e logout, inclusive o botão "Sair" funcionar (F06); edição (F10), check-in (F08), painel (F09); ingressos e efeito do cancelamento neles (F03). Os marcadores `example-form`, `example-echo` e o texto "Informe o texto" são só da seção de exemplo.
