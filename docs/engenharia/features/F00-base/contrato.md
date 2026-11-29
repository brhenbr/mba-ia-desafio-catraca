# F00: Base: contrato de verificação

Dono: engenheiro (escreve); avaliador (executa). Origem dos critérios: [PRD](../../../produto/prd.md) seção 7 (F00-A01 a A10) e seção 8 (XC-F01-F00, XC-F02-F00, XC-F04-F00, XC-F07-F00). Spec: [spec.md](spec.md). Contratos do núcleo: [contratos.md](../../../arquitetura/software/contratos.md) §0 e §12.

## 1. Pré-requisitos de ambiente
- Linux ou macOS (ou WSL) com **Docker** (Compose v2, daemon ativo) e **Git**. Node não é necessário no host.
- Portas livres no host: `18080` (produto) e `18181` (ciclo de vida dos gates). Rede para baixar imagens na primeira subida (alguns minutos).
- `curl` no host para os itens marcados com HTTP (os gates o usam se existir).
- Clone limpo na branch ou commit informado na passagem. Comandos a partir da raiz do repositório.
- Variáveis usadas abaixo: `WEB=http://localhost:18080`, `KEY` e credenciais copiados do README.

## 2. Itens verificáveis por comando
Cada item traz o comando e o resultado esperado. "Gate" indica que o item também é coberto por teste automatizado nos gates.

### Subida e derrubada
| Item | Comando | Resultado esperado | Critérios |
|---|---|---|---|
| V01 | `./catraca reset; ./catraca up; echo $?` | código 0; saída lista o endereço; só retorna com `app` e `db` saudáveis (`docker compose -p catraca ps` mostra `healthy`) | F00-A01 |
| V02 | `curl -s -o /dev/null -w '%{http_code}\n' $WEB/` e `.../healthz` | `200` e `200` | F00-A01 |
| V03 | `curl -s -o /dev/null -w '%{http_code}\n' $WEB/api/partner/events` | `401` (sem chave); com `-H "X-Api-Key: errada"`: `401`; com a chave do README: não é `401` (hoje `404`, pois F07 não existe) | F00-A01, XC-F07-F00 (parte de F00) |
| V04 | `./catraca down; docker ps -q --filter label=com.docker.compose.project=catraca; curl -s -o /dev/null -w '%{http_code}\n' $WEB/` | `down` com código 0; `docker ps` sem saída; `curl` não devolve `200` (`000`); nenhum processo da subida em segundo plano (`ps` sem `docker compose up`) | F00-A02 |
| V05 | com o produto no ar: `docker compose -p catraca exec -T db psql -U catraca -d catraca -c "CREATE TABLE f00_fixture(id text PRIMARY KEY); INSERT INTO f00_fixture VALUES ('a')"`; `./catraca down`; `./catraca up`; mesmo `psql` com `SELECT count(*) FROM f00_fixture` | `up` sem erro; contagem `1` | F00-A03, XC-F02-F00 (persistência pelo ciclo de F00) |
| V06 | `./catraca reset; ./catraca up`; consultar `SELECT to_regclass('f00_fixture')` | `up` sem erro; resultado vazio (dado de teste sumiu; sobe só com a seed) | F00-A04 |
| V07 | `./catraca restart` | código 0; app volta saudável; dados do banco mantidos | ADR 0001 |
| V08 | `./catraca up --test --delay 0001=300`; `docker compose -p catraca exec -T app printenv GATEWAY_DELAY_MS_0001` | `300`; `./catraca up --delay 0001=300` (sem `--test`) é recusado com código diferente de 0; após `./catraca up`, `printenv` não devolve valor | F00-A07, XC-F04-F00 (parte de F00) |
| V09 | `./catraca audit; echo $?` | **Pendente até F02/F03**: `audit.sql` consulta `events` e `tickets`, que ainda não existem; o wrapper executa o `psql` e o erro é "relation does not exist". Verificar só que o comando existe e roda o `psql` | ADR 0005 item 9 |

### Perfil de teste e 404
| Item | Comando | Resultado esperado | Critérios |
|---|---|---|---|
| V10 | com `./catraca up`: `curl -s -i $WEB/internal/clock` e `curl -s -i $WEB/rota-inexistente` | ambos `404`, mesmo `content-type` e **corpo idêntico** (`diff` sem saída); mesmo com cabeçalho `X-Test-Token: catraca-test-token` | ADR 0005 item 7; F00-A07; gate |
| V11 | com `./catraca up --test`: `curl -s -o /dev/null -w '%{http_code}' $WEB/internal/clock` e com `-H 'X-Test-Token: catraca-test-token'` | `401` e `200`; `POST /internal/clock` com `{"advanceMs":1000}` devolve `offsetMs` 1000 e `{}` zera | ADR 0005 itens 3 e 8; gate |
| V12 | `CATRACA_PROFILE=default GATEWAY_DELAY_MS_0001=100` na suíte (teste unitário de `config`) | `gatewayDelaysMs` vazio; no perfil de teste, `{"0001":100}` | F00-A07; gate |

### Seed, migrações e módulos
| Item | Comando | Resultado esperado | Critérios |
|---|---|---|---|
| V13 | `docker compose --profile tests run --rm --build tests` e procurar `F00-A05` | testes passam: módulo de exemplo semeado 1 vez, rodar 2x e 3 simultâneas sem erro nem duplicidade, linha alheia e linha editada intactas, seed que falha desfaz tudo | F00-A05; gate |
| V14 | `docker compose -p catraca run --rm -T app node src/seed-cli.ts` (2 vezes, e 3 ao mesmo tempo em segundo plano) | todas terminam com código 0 e `seed ok: ...` | F00-A05; gate (ciclo de vida) |
| V15 | mesmo comando do V13, procurar `F00-A10` | teste cria repositório temporário, duas branches com módulos diferentes, merge sem `CONFLICT`, cada branch só altera a pasta do próprio módulo, os dois módulos sobem (rota, migração e seed próprios) | F00-A10; gate |
| V16 | mesmo comando do V13, procurar `checksum`/`alterada` | migração aplicada e depois alterada derruba a subida e cita o arquivo; migração mais antiga ainda não registrada é aplicada; erro desfaz o arquivo inteiro | modelo físico §7; gate |
| V17 | `docker compose -p catraca exec -T db psql -U catraca -d catraca -c "SELECT * FROM schema_migrations"` | tabela existe (sem linhas enquanto não há módulos) | modelo físico §2.1 |
| V18 | `ls src/modules` e `git grep -n "modules/" -- src/core ':!*.test.ts'` | pasta de módulos só com `.gitkeep`; `core` não importa módulos (gate de fronteira de imports passa) | ADR 0008; gate |

### Gates
| Item | Comando | Resultado esperado | Critérios |
|---|---|---|---|
| V19 | `./catraca gates; echo $?` | código 0; saída contém `TESTES EXECUTADOS: N` com `N` maior que zero e `CICLO DE VIDA: OK`; termina dentro do teto de 5 min | F00-A06 |
| V20 | `./catraca gates --full; echo $?` | código 0; mesma forma de saída com `nível: full`; teto de 25 min | F00-A06 |
| V21 | `./catraca gates` com um teste quebrado de propósito (por exemplo, alterar `src/core/money.ts`) | código diferente de 0 e `FALHA` na saída; o produto em `18080` e seus dados não são tocados | F00-A06 |

### Documentos e fonte única
| Item | Comando | Resultado esperado | Critérios |
|---|---|---|---|
| V22 | abrir `AGENTS.md`; `grep -c '@AGENTS.md' CLAUDE.md` | traz `up`, `down`, `reset`, `restart`, `audit`, `gates` e `gates --full`, e o mapa de artefatos (todos os caminhos existem); `CLAUDE.md` aponta para ele | F00-A08; gate |
| V23 | `node scripts/render-credentials.ts` (qualquer Node 24) e comparar com o bloco de credenciais do README; ou rodar a suíte e ver `F00-A09` | bloco idêntico; alterar `config/demo-credentials.json` sem regenerar o README faz o gate falhar | F00-A09; gate |
| V24 | `grep -n "organizador\|participante\|Chave de parceiro" README.md` | 2 organizadores, 1 participante e a chave de parceiro, iguais ao JSON | F00-A09 |

### Cross-feature de que F00 participa
| XC | Parte verificável em F00 | Itens | Parte que depende de outra feature |
|---|---|---|---|
| XC-F01-F00 | clone limpo sobe; executor de seed idempotente e seguro; credenciais documentadas na fonte única | V01, V06, V13, V14, V23, V24 | login das 3 contas e contagem de 2 organizadores e 1 participante: **F01** (seed de contas) |
| XC-F02-F00 | evento (aqui, fixture) sobrevive a derrubar e subir | V05 | criar evento por F02 |
| XC-F04-F00 | `--delay` só com `--test` e só no perfil de teste chega à configuração; padrão ignora | V08, V12 | faixas de 2,0 a 4,0 s: **F04** |
| XC-F07-F00 | chave de parceiro da fonte única; 401 sem chave e com chave errada | V03 | 200 com chave correta em `GET /api/partner/events`: **F07** |

## 3. Passo 18 do fluxo do avaliador (verificação documental)
Conferir que existem e estão coerentes: [spec.md](spec.md), [plano.md](plano.md), este contrato, `evidencia-implementador.md` (não substitui a avaliação), o registro `docs/governanca/registros/2026-11-28-f00-implementacao.md`, `AGENTS.md`, `README.md` e o commit informado.

## 4. Fora deste contrato
Contas, eventos, gateway, ingressos, telas e API de parceiros (F01 a F10); `audit` com dados (F03); medições de tempo real do gateway (F04, gate completo).
