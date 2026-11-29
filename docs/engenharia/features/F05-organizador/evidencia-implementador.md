# F05: evidência do implementador

Não substitui a avaliação. Ambiente: WSL (Ubuntu 24.04), projetos compose `catraca-f05` (porta 18105) e `catraca-f05-gate` (18115). Todo gate rodou sob `flock /tmp/catraca-gates.lock`, com a F03 trabalhando em paralelo no mesmo host.

## 1. Gates no commit `0fdd42b`
| Execução | Início (UTC) | Testes (passaram/total) | Ciclo de vida | Duração / teto | Código |
|---|---|---|---|---|---|
| rápido 1 | 2026-11-29T07:59:16Z | 307/307 | OK | 117 s / 300 s | 0 |
| rápido 2 | 2026-11-29T08:01:54Z | 307/307 | OK | 123 s / 300 s | 0 |
| rápido 3 | 2026-11-29T08:05:30Z | 307/307 | OK | 123 s / 300 s | 0 |
| completo | 2026-11-29T08:07:56Z | 307/307 | OK | 182 s / 1500 s | 0 |

As durações não incluem a espera pela trava.

## 2. Falha encontrada e corrigida antes destes gates
O primeiro gate rápido, no commit `37eae4a` (2026-11-29T07:56:44Z), reprovou com 306 de 307: no `f01-accounts.test.ts`, a contagem de organizadores esperava 2 e obteve 6. Causa: testes de F05 promoviam contas a organizador no banco de teste, dividido com os demais arquivos. Correção (`0fdd42b`, só em `tests/`): usar apenas as contas da seed e conferir "nada criado" por marcador único. O código do produto não mudou.

## 3. Contrato executado como escrito
Blocos `sh` das seções 1 e 2, extraídos do `contrato.md` e rodados numa sessão só, após `./catraca reset` e `./catraca up --test` (`WEB=http://localhost:18105`), com o código de produto do commit a avaliar (`git diff 37eae4a 0fdd42b` só altera `tests/`). V01 a V10 deram o resultado esperado. Saída literal:

```text
A ok B ok P ok
--- V01 criar: data de ontem é rejeitada com mensagem; válido nasce rascunho
HTTP 422
A data deve ser futura
0
303 -> http://localhost:18105/manage/events/evt_l4bafbnoyx
rascunho
--- V02 lista só do dono; endereço próprio, estável e o mesmo ao reabrir pela lista
1
0
href="/manage/events/evt_l4bafbnoyx"
ESTAVEL
2
--- V03 publicar e cancelar pela tela; F02 muda a cada ação
data-testid="publish-form"
0
303 -> http://localhost:18105/manage/events/evt_l4bafbnoyx
publicado
1
data-testid="cancel-form"
{"id":"evt_l4bafbnoyx","ownerId":"usr_o37e3n8h3n","name":"Segredo-7734","venue":"Porao-9137","startsAt":"2026-12-29T21:00:00-03:00","capacity":4321,"priceCents":98765,"state":"published"}
303 -> http://localhost:18105/manage/events/evt_lzap1fwfcc
303 -> http://localhost:18105/manage/events/evt_lzap1fwfcc
cancelado
0
0
HTTP 422
Ação não permitida neste estado
HTTP 422
Ação não permitida neste estado
{"id":"evt_lzap1fwfcc","ownerId":"usr_o37e3n8h3n","name":"Para-cancelar","venue":"Porao-9137","startsAt":"2026-12-29T21:00:00-03:00","capacity":4321,"priceCents":98765,"state":"cancelled"}
--- V04 B: evento de A, inexistente e rota desconhecida dão a mesma resposta (status, cabeçalhos e corpo)
HTTP/1.1 404 Not Found
IGUAL GET 
0
IGUAL GET /example
0
IGUAL POST /publish
0
IGUAL POST /cancel
0
IGUAL POST /example
0
--- V05 participante: 404 idêntico em tudo; visitante: 303 ao login
P 404-IGUAL GET /manage
P 404-IGUAL GET /manage/events/new
P 404-IGUAL POST /manage/events/new
P 404-IGUAL GET /manage/events/evt_l4bafbnoyx
P 404-IGUAL GET /manage/events/evt_l4bafbnoyx/example
P 404-IGUAL POST /manage/events/evt_l4bafbnoyx/cancel
303 -> http://localhost:18105/login?next=%2Fmanage
303 -> http://localhost:18105/login?next=%2Fmanage%2Fevents%2Fnew
303 -> http://localhost:18105/login?next=%2Fmanage%2Fevents%2Fevt_l4bafbnoyx
303 -> http://localhost:18105/login?next=%2Fmanage%2Fevents%2Fevt_l4bafbnoyx%2Fexample
303 -> http://localhost:18105/login?next=%2Fmanage%2Fevents%2Fevt_l4bafbnoyx
0
--- V06 envio direto de publicar e cancelar por B, participante e visitante: negado, estado intacto
404 -> 
404 -> 
404 -> 
404 -> 
303 -> http://localhost:18105/login?next=%2Fmanage%2Fevents%2Fevt_pv0ubbks8y
303 -> http://localhost:18105/login?next=%2Fmanage%2Fevents%2Fevt_l4bafbnoyx
rascunho
publicado
--- V07 sem Origin ou com Origin alheio: 403 mesmo para o dono
403
403
403
publicado
0
--- V08 dado do organizador aparece escapado
0
1
0
2
--- V09 seção de exemplo: GET 200, POST 200 com eco, POST vazio 422
example 
200 -> 
HTTP 200
oi
publicado
HTTP 422
Informe o texto
--- V10 seção nova sem alterar nenhum arquivo existente (cria uma pasta, reconstrói, remove)
?? docs/engenharia/features/F05-organizador/contrato.md
?? src/modules/zz_probe/index.ts
up 0
zz-probe example 
sonda presente
{"ping":"pong"}
404 -> 
404 -> 
404 -> 
404 -> 
303 -> http://localhost:18105/login?next=%2Fmanage%2Fevents%2Fevt_l4bafbnoyx%2Fzz-probe%2Fping
303 -> http://localhost:18105/login?next=%2Fmanage%2Fevents%2Fevt_l4bafbnoyx
ALHEIO = INEXISTENTE
up 0
example 
```

A linha `?? docs/.../contrato.md` do V10 é do momento desta execução, em que o contrato ainda não estava commitado; no commit entregue só aparece o arquivo novo de `zz_probe`. V11 a V15 são testes do gate (seção 1).

## 4. Isolamento
`git diff --name-status df44066..0fdd42b`: 18 arquivos, todos novos (`src/modules/manage/`, `tests/integration/f05-*`, `tests/support/f05-manage.ts` e `docs/engenharia/features/F05-organizador/`). Ao final, `catraca-f05` e `catraca-f05-gate` ficaram sem containers nem volumes.
