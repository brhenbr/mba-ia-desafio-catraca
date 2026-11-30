# F00: Base: contrato de verificação

Dono: engenheiro (escreve); avaliador (executa). Origem dos critérios: [PRD](../../../produto/prd.md) seção 7 (F00-A01 a A10) e seção 8 (XC-F01-F00, XC-F02-F00, XC-F04-F00, XC-F07-F00). Spec: [spec.md](spec.md). Contratos do núcleo: [contratos.md](../../../arquitetura/software/contratos.md) §0, §5, §11.1, §12 e §14. Basta este contrato, os dois que ele inclui (seção 0), o código do commit, PRD, `contratos.md`, README e `AGENTS.md`.

## 0. Composição e execução na `main`
O contrato da F00 são **três documentos**; a F00 só é aprovada se os três forem, no mesmo commit e num mesmo relatório.

| Documento | Cobre | Itens no relatório |
|---|---|---|
| este | base: comandos, seed, migrações, módulos, gates, documentos e os XC de F00 | `V01` a `V26` e `V28` |
| [contrato-correcao-guardas.md](contrato-correcao-guardas.md) | guardas por URL, testes sensíveis à carga, conferência do daemon | `G...`, `T...`, `C...`, `D...` |
| [contrato-correcao-uat.md](contrato-correcao-uat.md) | erro 5xx sem detalhe interno, seção de exemplo só no perfil de teste, cartões do roteiro | `UAT-V1` a `UAT-V12` (são os `V1` a `V12` daquele arquivo; não confundir com os daqui) |

- **Commit:** o informado na passagem (a `main`), em clone limpo e com histórico completo (sem `--depth`). Os `git diff` dos dois contratos de correção usam intervalos fixos do histórico, porque a `main` segue adiante; o restante vale no commit avaliado.
- **Ordem sugerida:** a sessão da seção 2 deste contrato, os blocos dos guardas, os do UAT, os gates e os documentos (seção 4). Cada contrato prepara o próprio estado; os blocos de um não dependem das variáveis de outro.
- **Uma execução de cada nível de gate serve aos três:** o rápido atende V19, G8 e a metade rápida de UAT-V9; o completo atende V20, G9 e a metade completa de UAT-V9. A saída deles serve de evidência para V12, V13, V15, V16, G5 e a seção B dos guardas. Rode com a máquina sem outra carga, sob `flock /tmp/catraca-gates.lock` se houver outros ambientes, e informe a carga. Uma execução reprovada é relatada, nunca descartada.
- **Provas por quebra** (V21, G6, G6a, T4a, UAT-V10): cada uma em clone descartável, nunca no clone avaliado.

## 1. Pré-requisitos de ambiente
- Linux ou macOS (ou WSL) com **Docker** (Compose v2, daemon ativo), **Git**, `bash` e `curl`. Node não é necessário para subir, derrubar nem rodar os gates; só V23 usa Node 24 no host (ou num contêiner `node:24`).
- Portas livres: a do produto (padrão `18080`) e a do ciclo de vida dos gates (padrão `18181`). Rede para baixar imagens na primeira subida (alguns minutos).
- Clone limpo; comandos a partir da raiz do repositório.
- Havendo outros ambientes na máquina, exporte antes `CATRACA_PROJECT`, `CATRACA_PORT`, `CATRACA_GATE_PROJECT` e `CATRACA_GATE_PORT` próprios, e passe sempre `-p` ao `docker compose`.
- Credenciais e chave: `config/demo-credentials.json` (as mesmas do README). Token do perfil de teste: `catraca-test-token`.

Variáveis e funções usadas abaixo (uma sessão contínua de bash):
```sh
WEB="http://localhost:${CATRACA_PORT:-18080}"; PR="${CATRACA_PROJECT:-catraca}"
KEY=$(sed -n 's/.*"partnerApiKey": *"\([^"]*\)".*/\1/p' config/demo-credentials.json)
D=$(mktemp -d)
dc()     { docker compose -p "$PR" "$@"; }
sql()    { dc exec -T db psql -U catraca -d catraca -X -q -t -A -v ON_ERROR_STOP=1 -c "$1" </dev/null; }
signin() { curl -s -c "$D/$1.jar" -o /dev/null -w '%{http_code} %{redirect_url}\n' -H "Origin: $WEB" --data-urlencode "email=$2" --data-urlencode "password=$3" "$WEB/login"; }
three()  { signin a organizador.a@catraca.test organizadorA-2026; signin b organizador.b@catraca.test organizadorB-2026; signin p participante@catraca.test participante-2026; }
buy()    { curl -s -H "X-Api-Key: $KEY" -H 'Content-Type: application/json' -d '{"buyerEmail":"f00@example.com","cardNumber":"4000000000000001"}' "$WEB/api/partner/events/$1/purchases"; }
waitok() { date -u +%T.%3N; for i in $(seq 1 75); do curl -s -H "X-Api-Key: $KEY" "$WEB/api/partner/tickets/$1" | grep -q '"status":"confirmed"' && break; sleep 0.2; done; date -u +%T.%3N; curl -s -H "X-Api-Key: $KEY" "$WEB/api/partner/tickets/$1"; echo; }
times()  { sql "SELECT round(extract(epoch FROM g.due_at - g.created_at)::numeric,3), round(extract(epoch FROM t.status_changed_at - g.due_at)::numeric,3) FROM tickets t JOIN gateway_authorizations g ON g.id = t.authorization_id WHERE t.id = '$1'"; }
```
No macOS, `date` não dá milissegundos com `%3N`; use outro relógio e diga qual.

## 2. Itens verificáveis por comando
"Gate" indica item também coberto por teste automatizado. **Ordem da sessão:** V01 a V08, V10, V11, V14, V17, V25, V26, V28, V09, V18; depois, com a saída dos gates, V12, V13, V15 e V16.

### Subida e derrubada
| Item | Comando | Resultado esperado | Critérios |
|---|---|---|---|
| V01 | `./catraca reset; ./catraca up; echo $?` | código 0; a saída lista o endereço; só retorna com `app` e `db` saudáveis (`dc ps` mostra `healthy`) | F00-A01 |
| V02 | `curl -s -o /dev/null -w '%{http_code}\n' $WEB/` e o mesmo em `$WEB/healthz` | `200` e `200` | F00-A01 |
| V03 | `curl -s -o /dev/null -w '%{http_code}\n' $WEB/api/partner/events`; o mesmo com `-H "X-Api-Key: errada"`; e `curl -s -i -H "X-Api-Key: $KEY" $WEB/api/partner/events` | `401`; `401`; `200` com uma lista JSON (vazia sem evento publicado) | F00-A01, XC-F07-F00 |
| V04 | `./catraca down; docker ps -q --filter label=com.docker.compose.project=$PR; curl -s -o /dev/null -w '%{http_code}\n' $WEB/` | `down` com código 0; `docker ps` sem saída; `curl` não devolve `200` (`000`); nenhum processo da subida em segundo plano (`ps` sem `docker compose up`) | F00-A02 |
| V05 | `./catraca up`; `sql "CREATE TABLE f00_fixture(id text PRIMARY KEY); INSERT INTO f00_fixture VALUES ('a')"`; `./catraca down`; `./catraca up`; `sql "SELECT count(*) FROM f00_fixture"` | `up` sem erro; contagem `1` | F00-A03 |
| V06 | `./catraca reset; ./catraca up; sql "SELECT to_regclass('f00_fixture')"` | `up` sem erro; resultado vazio (o dado de teste sumiu; sobe só com a seed) | F00-A04 |
| V07 | `sql "CREATE TABLE f00_fixture(id text)"; ./catraca restart; echo $?; sql "SELECT to_regclass('f00_fixture')"` | código 0; app volta saudável; a tabela continua (dados do banco mantidos) | ADR 0001 |
| V08 | `./catraca up --test --delay 0001=300; dc exec -T app printenv GATEWAY_DELAY_MS_0001`; `./catraca up --delay 0001=300; echo $?`; `./catraca up; dc exec -T app printenv GATEWAY_DELAY_MS_0001` | `300`; `--delay` sem `--test` é recusado com código diferente de 0; no padrão, `printenv` não devolve valor | F00-A07, XC-F04-F00 |
| V09 | **depois de V28** (há dados): `./catraca audit; echo $?` e `./catraca audit $E; echo $?` | nas duas: código `0`, linhas `A1` a `A9` com `0` violações e `AUDITORIA OK` | ADR 0005 item 9 |

### Perfil de teste e 404
| Item | Comando | Resultado esperado | Critérios |
|---|---|---|---|
| V10 | com `./catraca up`: `curl -s -i $WEB/internal/clock` e `curl -s -i $WEB/rota-inexistente`; repetir o primeiro com `-H 'X-Test-Token: catraca-test-token'` | todos `404`, mesmo `content-type` e **corpo idêntico** (`diff` sem saída). A matriz com POST está em G3 | ADR 0005 item 7; F00-A07; gate |
| V11 | com `./catraca up --test`: `curl -s -o /dev/null -w '%{http_code}\n' $WEB/internal/clock`, e com `-H 'X-Test-Token: catraca-test-token'`; `POST` no mesmo caminho, com o token e `Content-Type: application/json`, corpos `{"advanceMs":1000}` e `{}`; ao fim, `./catraca up` | `401` e `200`; o primeiro POST devolve `offsetMs` 1000 e o segundo zera | ADR 0005 itens 3 e 8; gate |
| V12 | teste unitário de `config` (`src/core/config.test.ts`): ler o arquivo e conferir que passou no gate | com `CATRACA_PROFILE` padrão e `GATEWAY_DELAY_MS_0001` definida, `gatewayDelaysMs` fica vazio; no perfil de teste, traz o valor definido | F00-A07; gate |

### Seed, migrações e módulos
| Item | Comando | Resultado esperado | Critérios |
|---|---|---|---|
| V13 | na saída verbose do gate, os casos de `f00-migrate-seed.test.ts` do grupo `F00-A05` | aprovados: módulo de exemplo semeado 1 vez; rodar de novo e ao mesmo tempo sem erro nem duplicidade; linha alheia e linha editada intactas; seed que falha desfaz tudo | F00-A05; gate |
| V14 | `dc run --rm -T app node src/seed-cli.ts` 2 vezes em sequência e depois 3 ao mesmo tempo (`&` e `wait`, conferindo cada código) | todas com código 0 e `seed ok: ...` | F00-A05; gate (ciclo de vida) |
| V15 | na saída do gate, o grupo `F00-A10` (`f00-parallel-modules.test.ts`); ler o teste | repositório temporário, duas branches com módulos diferentes, merge sem `CONFLICT`, cada branch só altera a pasta do próprio módulo, os dois módulos sobem (rota, migração e seed próprios) | F00-A10; gate |
| V16 | na saída do gate, os casos `checksum:` | 5 casos `checksum: ...` aprovados em `f00-checksum.test.ts` (checksum registrado = sha256 do arquivo; reaplicar migração intacta; migração integrada editada por acréscimo e por troca de conteúdo é recusada citando o arquivo; correção por nova migração é aplicada), além de "recusa subir se a migração aplicada foi alterada e aponta o arquivo" e "aplica migração mais antiga que outra já aplicada" em `f00-migrate-seed.test.ts` | modelo físico §7; gate |
| V17 | `sql "SELECT * FROM schema_migrations"` e `ls src/modules/*/migrations/*.sql` | uma linha, com checksum, para cada arquivo de migração do repositório, e nenhuma a mais | modelo físico §2.1 |
| V18 | `ls src/modules` e `git grep -n "modules/" -- src/core ':!*.test.ts'` | uma pasta por módulo, sem arquivo central que os liste; nenhuma linha do resultado **importa** um módulo (restam o diretório de descoberta em `loader.ts` e um comentário em `logger.ts`); `f00-boundaries.test.ts` passa no gate | ADR 0008; gate |

### Cross-feature de F00
| Item | Comando | Resultado esperado | Critérios |
|---|---|---|---|
| V25 | `./catraca reset; ./catraca up; three; sql "SELECT role, count(*) FROM users GROUP BY role ORDER BY role"`; `dc run --rm -T app node src/seed-cli.ts`; repetir o `sql` e o `three` | os três entram: `303` para `/manage` (A e B) e para `/` (participante); `organizer\|2` e `participant\|1`; depois da seed, o mesmo | XC-F01-F00, F00-A09 |
| V26 | bloco abaixo | o evento criado antes do `down` aparece na listagem depois do `up`, com o mesmo id | XC-F02-F00, F00-A03 |
| V28 | bloco abaixo, depois de V26 | **Padrão:** a variável do host não chega ao app (`printenv` vazio); ingresso `confirmed` em até 5 s da compra; `times` dá atraso gravado entre 2,0 e 4,0 s e aplicação de 0 a 0,5 s depois. **Teste, 8000 ms:** atraso gravado 8,000 s, aplicação de 0 a 0,5 s depois, confirmado entre cerca de 8 e 9 s após a compra | F00-A07, XC-F04-F00 |

Não há V27: a auditoria com dados é o V09.

```sh
# V26 (usa a sessão de A aberta no V25)
FUT=$(date -u -d '+30 days' +%Y-%m-%dT21:00 2>/dev/null || date -u -v+30d +%Y-%m-%dT21:00)
E=$(curl -s -b "$D/a.jar" -o /dev/null -w '%{redirect_url}' -H "Origin: $WEB" -d name=Persiste -d location=Bar -d "startsAt=$FUT" -d capacity=5 -d price=10,00 "$WEB/manage/events/new" | grep -o 'evt_[a-z0-9]*'); echo $E
curl -s -b "$D/a.jar" -o /dev/null -w '%{http_code}\n' -X POST -H "Origin: $WEB" "$WEB/manage/events/$E/publish"
./catraca down && GATEWAY_DELAY_MS_0001=100 ./catraca up
curl -s -H "X-Api-Key: $KEY" "$WEB/api/partner/events"; echo
# V28, modo padrão (subido acima com a variável definida no host)
dc exec -T app printenv GATEWAY_DELAY_MS_0001
R=$(buy $E); echo "$R"; T=$(echo "$R" | grep -o 'tkt_[a-z0-9]*'); waitok $T; times $T
# V28, perfil de teste
./catraca up --test --delay 0001=8000
R=$(buy $E); echo "$R"; T=$(echo "$R" | grep -o 'tkt_[a-z0-9]*'); waitok $T; times $T
./catraca up
```

### Gates
| Item | Comando | Resultado esperado | Critérios |
|---|---|---|---|
| V19 | `./catraca gates; echo $?` | código 0; a saída contém `TESTES EXECUTADOS: N` com `N` maior que zero e `CICLO DE VIDA: OK`; termina dentro do teto de 5 min | F00-A06 |
| V20 | `./catraca gates --full; echo $?` | código 0; `nível: full` na saída; teto de 25 min. Diferença para o rápido (ADR 0007): mais rodadas e atrasos maiores nos testes que usam `rounds()` (ex.: rajadas de compra em 20 rodadas em vez de 3; corridas em 50 em vez de 10), soak de 120 s em vez de 30 s, os testes de tempo real que o rápido pula (o bloco de tempo real de `f03-timing` e o `f04-realtime`) e, no ciclo de vida, 8 seeds simultâneas em vez de 3 e 3 ciclos extras de `down`/`up` com verificação de dados. As mutações de protocolo (`f03-mutation`) rodam nos dois níveis | F00-A06 |
| V21 | em clone descartável, `./catraca gates` com defeito em `src/core/money.ts`: (a) erro de tipo (ex.: `const x: number = 'a'`); (b) teste quebrado (ex.: trocar `cents <= 0` por `cents < 0`) | (a) e (b): código diferente de 0 e `FALHA` na saída (`FALHA: erro de tipos` em (a); `FALHA: vitest terminou com código 1` em (b); `FALHA: gates reprovados ...` do wrapper); o produto do clone avaliado e os dados dele não são tocados | F00-A06 |

### Documentos e fonte única
| Item | Comando | Resultado esperado | Critérios |
|---|---|---|---|
| V22 | abrir `AGENTS.md`; `grep -c '@AGENTS.md' CLAUDE.md` | traz `up`, `down`, `reset`, `restart`, `audit`, `gates` e `gates --full`, e o mapa de artefatos (todos os caminhos existem); `CLAUDE.md` aponta para ele | F00-A08; gate |
| V23 | `node scripts/render-credentials.ts` com Node 24 **sem `npm install`** (o script não tem dependências) e comparar com o bloco do README; `node scripts/render-credentials.ts --check` | bloco idêntico ao do README; `--check` sai com 0. **Ramo negativo:** copiar `config/demo-credentials.json`, alterar um valor e rodar `node scripts/render-credentials.ts --check --credentials <copia.json>` sai com 1 e `FALHA` (no gate: `f00-credentials-script.test.ts`, que roda uma cópia isolada do script sem `node_modules`); `--write` regenera | F00-A09; gate |
| V24 | `grep -n "organizador\|participante\|Chave de parceiro" README.md` | 2 organizadores, 1 participante e a chave de parceiro, iguais ao JSON (o uso efetivo está em V25 e V03) | F00-A09 |

## 3. Mapeamento critério para item
| Critério | Itens |
|---|---|
| F00-A01 | V01 a V03 |
| F00-A02 | V04 |
| F00-A03 | V05, V26 |
| F00-A04 | V06 |
| F00-A05 | V13, V14, V25 |
| F00-A06 | V19 a V21, G8, G9 |
| F00-A07 | V08, V10, V12, V28 |
| F00-A08 | V22 |
| F00-A09 | V23, V24, V25, V03 |
| F00-A10 | V15, V18 |
| XC-F01-F00 | V25 |
| XC-F02-F00 | V26 |
| XC-F04-F00 | V08, V28 |
| XC-F07-F00 | V03 |

## 4. Passo 18 do fluxo do avaliador (verificação documental)
Conferir que existem e estão coerentes entre si (PRD F00-A01 a A10; spec, plano e este contrato descrevem o mesmo comportamento, inclusive a diferença entre gate rápido e completo e o script de credenciais sem dependências; seção "Estado atual" do acordo cita F00 e o registro de passagem): [spec.md](spec.md), [plano.md](plano.md), os três contratos, `evidencia-implementador.md` (não substitui a avaliação), os registros `docs/governanca/registros/2026-11-28-f00-implementacao.md`, `2026-11-30-guardas-integrada.md`, `2026-11-30-correcao-uat.md` e `2026-11-30-latencia-gate.md`, `docs/governanca/estado.json` (o relatório apontado para F00 existe), `AGENTS.md`, `README.md` e o commit informado. A spec e o plano descrevem a base como entregue na F00; o comportamento acrescentado pelas duas correções está nos contratos delas e em `contratos.md`.

## 5. Fora deste contrato
Comportamento próprio de F01 a F10 (contas, eventos, gateway, ingressos, telas e API de parceiros), avaliado nos contratos delas; de F01, F02, F04 e F07 entra aqui só o que os XC de F00 e F00-A07 exigem (V03, V25, V26 e V28). O fluxo do avaliador completo é da fase 5.
