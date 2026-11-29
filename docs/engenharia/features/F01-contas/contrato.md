# F01: Contas e acesso: contrato de verificação

Dono: engenheiro (escreve); avaliador (executa). Origem dos critérios: [PRD](../../../produto/prd.md) seção 7 (F01-A01 a A06) e seção 8 (XC-F01-F00, XC-F03-F01, XC-F05-F01, XC-F06-F01). Spec: [spec.md](spec.md). Assinaturas: [contratos.md](../../../arquitetura/software/contratos.md) §1 e §12 a §14. Dados: [modelo-fisico.md](../../../arquitetura/dados/modelo-fisico.md) §2.2 e §8.

## 1. Pré-requisitos de ambiente
- Linux, macOS ou WSL com **Docker** (Compose v2, daemon ativo) e **Git**; `curl` e `xargs` no host. Node não é necessário.
- Clone limpo no commit informado na passagem. Comandos a partir da raiz do repositório.
- F01 não tem tela: toda a verificação usa o **perfil de teste** (`./catraca up --test`) e a superfície `/internal/accounts` (spec §3.7), que não existe no modo padrão.
- Porta e projeto: os do README (`18080`, projeto `catraca`). Em ambiente isolado, exporte `CATRACA_PROJECT` e `CATRACA_PORT` antes de cada `./catraca` e ajuste `PROJ` e `WEB` abaixo.
- Variáveis e funções usadas nos itens (cole uma vez):
```sh
PROJ=catraca; WEB=http://localhost:18080; T='X-Test-Token: catraca-test-token'
psqlc() { docker compose -p $PROJ exec -T db psql -U catraca -d catraca -tAc "$1"; }
call()  { jar=$1; shift; curl -s -b $jar.jar -c $jar.jar -w '\n-> %{http_code}\n' -H "$T" -H 'content-type: application/json' "$@"; }
export WEB T   # o V03 usa sh -c
# credenciais de demonstração: README (bloco "Credenciais de demonstração")
```
Em host compartilhado, rode os gates um por vez: `flock /tmp/catraca-gates.lock ./catraca gates [--full]` (o tempo na fila não conta no teto).

Todo `POST /internal/*` exige só o token; não exige `Origin` (a checagem de Origin é coberta no item V09).

## 2. Itens verificáveis por comando
"Gate" indica que o item também é coberto por teste automatizado em `./catraca gates`.

### Cadastro, senha, login e sessão
| Item | Comando | Resultado esperado | Critérios |
|---|---|---|---|
| V01 | `./catraca reset; ./catraca up --test`; `call ana $WEB/internal/accounts/register -d '{"name":"Ana","email":"ana@example.com","password":"senha-boa-123"}'`; `call ana $WEB/internal/accounts/session`; `psqlc "select role from users where email='ana@example.com'"` | `201 {"userId":"usr_...","role":"participant"}` com cabeçalho `Set-Cookie: sid=...`; a sessão (jar `ana`) responde `{"role":"participant","id":"usr_..."}` com o mesmo id; o banco guarda `participant` | F01-A01; gate |
| V02 | repetir o V01 com `ANA@Example.com`, `' ana@example.com'` e `'ana@example.com  '`; depois `{"name":"","email":"b@example.com","password":"senha-boa-123"}`, `{"name":"B","email":"","password":"senha-boa-123"}`, `{"name":"B","email":"sem-arroba","password":"senha-boa-123"}`, `{"name":"B","email":"b@example.com","password":""}`; `psqlc "select count(*) from users where email_normalized like 'ana@%' or email_normalized like 'b@%'"` | repetidos: `409 {"error":"email_taken"}`; vazios e mal formado: `422` com `invalid_name`, `invalid_email`, `invalid_email`, `invalid_password`; nenhuma resposta de erro traz `Set-Cookie`; a contagem final é `1` (só `ana@example.com`) | F01-A02; gate |
| V03 | 20 cadastros simultâneos do mesmo e-mail com variações: `seq 20 \| xargs -P 20 -I{} sh -c 'case $(({}%4)) in 0) e="c8@example.com";; 1) e="C8@EXAMPLE.COM";; 2) e=" c8@example.com";; *) e="c8@example.com ";; esac; curl -s -o /dev/null -w "%{http_code}\n" -X POST $WEB/internal/accounts/register -H "$T" -H "content-type: application/json" -d "{\"name\":\"C8\",\"email\":\"$e\",\"password\":\"senha-boa-123\"}"' \| sort \| uniq -c`; `psqlc "select count(*) from users where email_normalized='c8@example.com'"` | exatamente `1 201` e `19 409`; nenhum `500`; contagem `1`. Repetir com e-mails novos (`c8b`, `c8c`) | F01-A02 (C8); gate (3 rodadas no rápido, 10 no completo) |
| V04 | `psqlc "select left(password_hash,7), password_hash like '%senha-boa-123%' from users where email_normalized='ana@example.com'"`; `psqlc "select count(distinct password_hash) from users"` | `scrypt$\|f`: a senha não aparece em texto puro; hashes diferentes por conta (sal) | F01-A03; gate |
| V05 | `call ana2 $WEB/internal/accounts/login -d '{"email":"ana@example.com","password":"senha-boa-123"}'`; `call ana2 $WEB/internal/accounts/session`; `call ana2 -X POST $WEB/internal/accounts/logout`; `call ana2 $WEB/internal/accounts/session` | login `200` com `Set-Cookie`; sessão `participant`; logout `204` com `Set-Cookie` de `Max-Age=0`, com ou sem o cabeçalho `content-type` (o `call` envia JSON sem corpo; o logout ignora o corpo); depois do logout a sessão é `{"role":"visitor"}`; reenviar o **cookie antigo** (copiado antes do logout) também dá `visitor` (a sessão foi apagada no servidor) | F01-A04; gate |
| V06 | `call x $WEB/internal/accounts/login -d '{"email":"ana@example.com","password":"errada-999"}'`, depois `'{"email":"naoexiste@example.com","password":"senha-boa-123"}'` e `'{"email":"","password":""}'` | os três: `401` com **corpo idêntico** `{"error":"invalid_credentials"}`, sem `Set-Cookie`; a mensagem não diz qual campo errou | F01-A04; gate |
| V07 | `call r1 $WEB/internal/accounts/register -d '{"name":"X","email":"x1@example.com","password":"senha-boa-123","role":"organizer"}'`; também com `"role":"ORGANIZER"` e `"isOrganizer":true`; `psqlc "select role from users where email_normalized like 'x%@example.com'"` | todos `201` com `"role":"participant"` e a sessão `participant`; o banco só tem `participant` para os cadastrados; não existe rota de cadastro de organizador: `psqlc "select count(*) from users where role='organizer'"` continua `2` e só a seed os cria (`curl -s -o /dev/null -w '%{http_code}\n' $WEB/signup` dá `404`: a tela é de F06) | F01-A05; gate |
| V08 | `curl -s -H "$T" $WEB/internal/accounts/session` (sem cookie); com o jar de uma conta cadastrada; com o jar do organizador A (login com a credencial do README); com cookie inventado `-H 'cookie: sid=abc'` | `{"role":"visitor"}` (sem `id`); `{"role":"participant","id":"usr_..."}`; `{"role":"organizer","id":"usr_..."}`; cookie inventado: `visitor` | F01-A06; gate |
| V09 | Sessão e cookie: `curl -s -i -X POST $WEB/internal/accounts/login ... \| grep -i set-cookie`; `psqlc "select octet_length(token_hash), expires_at - created_at from sessions order by created_at desc limit 1"`; `curl -s -H "$T" -X POST $WEB/internal/clock -d '{"advanceMs":604800000}' -H 'content-type: application/json'` e depois a sessão do jar; `curl -s -H "$T" -X POST $WEB/internal/clock -d '{}' -H 'content-type: application/json'` | `Set-Cookie` com `HttpOnly; SameSite=Lax; Path=/`; hash de 32 bytes e intervalo de `7 days`; o token em si nunca aparece no banco; com o relógio 7 dias à frente a sessão volta a `visitor`; o último comando reinicia o relógio. **Checagem de Origin** (`POST` de outro módulo sem `Origin` ou com `Origin` alheio devolve `403`; com o do produto passa) só é exercida por um módulo de sonda no gate (`f01-accounts.test.ts`, bloco "ADR 0006"): em F01 não há rota pública que mude estado, e o `/signup` real é de F06 (seção 4) | ADR 0006; F01-A06 (expiração); gate |

### Seed e subida (XC-F01-F00)
| Item | Comando | Resultado esperado | Critérios |
|---|---|---|---|
| V10 | `./catraca reset; ./catraca up --test`; login (V05) com cada credencial do bloco do README (organizador A, organizador B, participante) e uma com senha errada; `curl -s -H "$T" $WEB/internal/accounts/counts`; `psqlc "select role, count(*) from users group by 1 order by 1"` | os três entram: `200` com `role` `organizer`, `organizer`, `participant`; senha errada `401`; `{"organizers":2,"participants":1}`; psql `organizer\|2` e `participant\|1` (clone limpo, antes de qualquer cadastro) | XC-F01-F00; gate (banco próprio, `f01-seed.test.ts`) |
| V11 | `psqlc "select md5(string_agg(id\|\|password_hash, ',' order by email)) from users"` (anotar); três seeds ao mesmo tempo: `for i in 1 2 3; do docker compose -p $PROJ run --rm -T app node src/seed-cli.ts & done; wait`; `./catraca restart`; repetir o `psqlc` e `counts` | cada seed termina com código 0 e `seed ok`; o `md5` é o mesmo (nada recriado, mesmos ids e hashes); continua `2` organizadores e `1` participante | XC-F01-F00 (idempotência e concorrência); gate |
| V12 | `./catraca down; ./catraca up --test`; login do organizador A | as contas persistem (login `200`) | F00-A03 (efeito em F01) |
| V13 | Falha alta da seed (só no gate): conta da seed com papel trocado, ou senha diferente da fonte única, derruba a subida pedindo `./catraca reset`. Rodar `./catraca gates` e procurar `falha alto` na saída verbose | dois testes aprovados em `f01-seed.test.ts` | modelo físico §8; gate |
| V14 | `./catraca reset; ./catraca up` (modo padrão); `curl -s -H "$T" -o /dev/null -w '%{http_code}\n' $WEB/internal/accounts/session` e `curl -s -H "$T" -X POST -o /dev/null -w '%{http_code}\n' $WEB/internal/accounts/register`; `curl -s $WEB/internal/accounts/session \| diff - <(curl -s $WEB/rota-inexistente)` | `404` e `404`; `diff` sem saída (corpo idêntico ao de rota desconhecida; a superfície não existe fora do perfil de teste); as contas da seed existem também no modo padrão (`psqlc`) | ADR 0005 item 7; gate |

### Gates
| Item | Comando | Resultado esperado | Critérios |
|---|---|---|---|
| V15 | `./catraca gates; echo $?` e procurar `F01` | código 0; `TESTES EXECUTADOS: N` com N maior que zero; os blocos `F01-A01` a `F01-A06`, `ADR 0006`, `XC-F01-F00` e `F01 validação`, `F01 senha`, `F01 cookie e Origin` aparecem aprovados | todos |
| V16 | `./catraca gates --full; echo $?` | código 0, sem `57014` (a fila na trava das seeds é limitada por `lock_timeout`; teste em `f01-seed-lock.test.ts`); mesmos blocos com mais rodadas (cadastro simultâneo: 10 em vez de 3; subidas simultâneas da seed: 6 de 8 em vez de 2 de 3) | todos |

## 3. Mapa dos critérios de F01 para os itens

| Critério | Itens | Teste do gate |
|---|---|---|
| F01-A01 | V01 | `f01-accounts.test.ts` > "F01-A01" |
| F01-A02 | V02, V03 | "F01-A02" (inclui C8 por HTTP e por `register()`) |
| F01-A03 | V04 | "F01-A03"; unidade "F01 senha" |
| F01-A04 | V05, V06 | "F01-A04" (inclui o logout com e sem `content-type`) |
| F01-A05 | V07 | "F01-A05" (papel ignorado; sem rota de organizador) |
| F01-A06 | V08, V09 | "F01-A06" (inclui expiração e o módulo de sonda) |
| XC-F01-F00 | V10, V11, V12, V14 | `f01-seed.test.ts` > "XC-F01-F00" |

## 4. Cross-feature de que F01 participa
F01 é a provedora nas arestas abaixo; a parte que **depende da consumidora** só é verificável no contrato dela e não conta para aprovar F01.

| XC | Parte verificável em F01 | Itens | Parte que depende de outra feature |
|---|---|---|---|
| XC-F01-F00 | tudo (aresta F00 para F01): clone limpo, 3 logins, 2 organizadores e 1 participante, seed repetida | V10, V11, V12, V14 | nada pendente |
| XC-F03-F01 | o participante cadastrado tem id estável `usr_...` e `resolveSession` o devolve (é o dado que F03 grava em `participant_id`) | V01, V08 | ingresso vinculado à conta e só ela o lista; compra de canal sem conta com o mesmo e-mail fora da lista: **verificado no contrato de F03** |
| XC-F05-F01 | `req.actor` com papel e id para organizador, participante e visitante, inclusive em rota de outro módulo registrada depois | V08; gate (módulo de sonda) | lista da área para o organizador e 404 para participante e visitante: **verificado no contrato de F05** |
| XC-F06-F01 | cadastro e login que abrem sessão; o cookie `sid` | V01, V05, V09 | cadastro e login pelas telas `/signup` e `/login`, `Origin` real do formulário, compra e "Meus ingressos": **verificado no contrato de F06** |

Também depende de F06 a metade "pela interface" de F01-A01, A02 e A05 (formulários, 303 e 422 com `data-testid="form-error"`, contratos §13); em F01 as mesmas operações são exercidas por `/internal/accounts`.

## 5. Passo 18 do fluxo (verificação documental)
Conferir que existem e estão coerentes: [spec.md](spec.md), [plano.md](plano.md), este contrato, `evidencia-implementador.md` (não substitui a avaliação) e o registro `docs/governanca/registros/2026-11-28-f01-implementacao.md`.

## 6. Fora deste contrato
Telas de cadastro e login, guarda de gestão, ingressos por participante (F03, F05, F06); `audit` com dados (F02, F03).
