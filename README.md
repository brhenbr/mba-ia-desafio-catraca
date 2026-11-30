# Catraca

MVP de venda de ingressos para eventos pequenos (vitrine, área do organizador, check-in, painel e API de parceiros), construído em modo agente. Como usar cada tela: [manual](docs/produto/manual.md), que também lista os **limites conhecidos**.

## Como rodar
**Pré-requisitos:** Linux ou macOS (no Windows, WSL), **Docker** com Compose v2 e daemon no ar, **Git**. Não é preciso Node nem `npm install` no host. `curl` serve para a API. Portas livres: `18080` (produto) e `18181` (usada pelos gates). A primeira subida precisa de rede, para baixar imagens e dependências, e é a mais lenta.

```sh
git clone https://github.com/brhenbr/mba-ia-desafio-catraca.git
cd mba-ia-desafio-catraca
./catraca up       # subir: só retorna com o produto saudável e semeado
./catraca gates    # gates: tipos, testes automatizados e ciclo de vida do ambiente
./catraca down     # derrubar: preserva os dados
```
O modo padrão usa o gateway simulado, com os tempos reais, e nenhuma chave de pagamento. Subir de novo reaproveita os dados e roda a seed sem duplicar.

| Comando | O que faz |
|---|---|
| `./catraca up` | Sobe o produto no modo padrão |
| `./catraca up --test [--delay <final>=<ms>]...` | Perfil de teste (abaixo); `--delay` só vale com `--test` |
| `./catraca down` | Derruba o que a subida iniciou e **preserva** os dados |
| `./catraca reset` | Derruba e **apaga** os dados; o próximo `up` recria banco e seed |
| `./catraca restart` | Reinicia só o app e espera ficar saudável |
| `./catraca audit [eventId]` | Auditorias de integridade por SQL, somente leitura (com o produto no ar) |
| `./catraca gates` | Gate rápido, teto de 5 min; imprime o total de testes. Não altera os dados do produto |
| `./catraca gates --full` | Gate completo (tempo real do gateway, rodadas cheias), teto de 25 min |

Um gate que passa nos testes mas estoura o teto **falha**. No ambiente de desenvolvimento a folga do rápido era de cerca de 20%; uma máquina lenta ou carregada pode estourar (ver [limites](docs/produto/manual.md#limites-conhecidos)). Rode os gates com a máquina sem outra carga.

Para isolar ambientes na mesma máquina: `CATRACA_PORT` e `CATRACA_PROJECT` (produto); `CATRACA_GATE_PORT` e `CATRACA_GATE_PROJECT` (gates).

## Endereços
| O que | Endereço |
|---|---|
| Produto (`$WEB`) | `http://localhost:18080` |
| API de parceiros (`$API`) | `http://localhost:18080` (mesma origem; rotas sob `/api/partner`) |
| Saúde | `GET /healthz` |

O Postgres não publica porta no host.

| Tela | Caminho | Quem usa |
|---|---|---|
| Vitrine e página do evento | `/` e `/events/<id>` | todos; comprar exige participante |
| Criar conta e entrar | `/signup` e `/login` | participante; o organizador entra por `/login` |
| Meus ingressos | `/my-tickets` | participante |
| Meus eventos e criação | `/manage` e `/manage/events/new` | organizador |
| Gestão do evento (publicar, painel, check-in, edição, cancelar) | `/manage/events/<id>` | organizador dono |

### Como chamar a API de parceiros
Toda rota exige o cabeçalho `X-Api-Key`. Os ids vêm das respostas (`evt_...`, `tkt_...`).

```sh
API=http://localhost:18080
KEY=$(grep partnerApiKey config/demo-credentials.json | cut -d'"' -f4)   # a chave da seção Credenciais

curl -s -H "X-Api-Key: $KEY" "$API/api/partner/events"

curl -s -X POST "$API/api/partner/events/<eventId>/purchases" \
  -H "X-Api-Key: $KEY" -H "Content-Type: application/json" \
  -d '{"buyerEmail":"ana@example.com","cardNumber":"4000000000000001"}'

curl -s -H "X-Api-Key: $KEY" "$API/api/partner/tickets/<ticketId>"
```
Formatos e erros: [contratos, §7](docs/arquitetura/software/contratos.md#7-f07-partner).

O final do cartão (16 dígitos) decide a resposta do gateway simulado:

| Final | Resposta | Prazo |
|---|---|---|
| `0001` | aprovado | de 2 a 5 s |
| `0002` e qualquer outro | recusado | de 2 a 5 s |
| `0003` | aprovado | de 30 a 40 s |
| `0004` | recusado | de 30 a 40 s |

## Credenciais
Valores fictícios, definidos em [`config/demo-credentials.json`](config/demo-credentials.json), fonte única da seed e do bloco abaixo. Organizadores não se cadastram pelo produto.

<!-- credenciais:inicio (gerado por scripts/render-credentials.ts; não edite à mão) -->
| Papel | Nome | E-mail | Senha |
|---|---|---|---|
| Organizador A | Organizador A | `organizador.a@catraca.test` | `organizadorA-2026` |
| Organizador B | Organizador B | `organizador.b@catraca.test` | `organizadorB-2026` |
| Participante | Participante Demo | `participante@catraca.test` | `participante-2026` |

Chave de parceiro (cabeçalho `X-Api-Key`): `catraca-parceiro-demo-2026`
<!-- credenciais:fim -->

Para alterar: edite o JSON, rode `node scripts/render-credentials.ts --write` (só Node 24, sem `npm install`; sem Node, edite o bloco à mão) e, para refletir em contas já criadas, `./catraca reset`. Um teste dos gates falha se o bloco divergir do JSON.

### Perfil de teste
Só para teste; o modo padrão é o do produto. `./catraca up --test` liga as rotas `/internal/*`, que exigem o cabeçalho `X-Test-Token: catraca-test-token` (valor fixo de demonstração, não é segredo), e acrescenta à gestão a "Seção de exemplo". `--delay` fixa o atraso do gateway por final de cartão, em ms:

```sh
./catraca up --test --delay 0001=300 --delay 0003=500
curl -s -H "X-Test-Token: catraca-test-token" http://localhost:18080/internal/clock
```
No modo padrão, `/internal/*` responde como uma rota que não existe e os atrasos configurados são ignorados. Rotas: [contratos, §12](docs/arquitetura/software/contratos.md#12-superfície-de-teste-do-núcleo-perfil-test-adr-0005-itens-7-a-11). Trocar de perfil recria o app e mantém os dados; para voltar a um estado limpo, `./catraca reset` e `./catraca up`.

## Mapa dos artefatos
| Artefato | Caminho |
|---|---|
| PRD (features, dependências, waves, critérios) | [`docs/produto/prd.md`](docs/produto/prd.md) |
| Arquivo de estado (status e relatório mais recente) | [`docs/governanca/estado.json`](docs/governanca/estado.json), explicado em [`estado.md`](docs/governanca/estado.md) |
| Porta de entrada dos agentes | [`AGENTS.md`](AGENTS.md) (`CLAUDE.md` aponta para ele) |
| **Resultado do teste final de ponta a ponta (leitura principal)** | [`docs/testes/uat/resultado-final.md`](docs/testes/uat/resultado-final.md) |
| Relatório de UAT e evidências | [`docs/testes/uat/relatorio-uat.md`](docs/testes/uat/relatorio-uat.md) |
| Adendo do UAT (fluxo na main final) | [`docs/testes/uat/adendo-final.md`](docs/testes/uat/adendo-final.md) |
| Teste em navegador real, e a natureza dos documentos de UAT | [`docs/testes/uat/adendo-navegador.md`](docs/testes/uat/adendo-navegador.md) e [`docs/testes/uat/README.md`](docs/testes/uat/README.md) |
| Onde as partes cross-feature foram verificadas | [`docs/testes/cobertura-cross-feature.md`](docs/testes/cobertura-cross-feature.md) |
| Estratégia de testes e roteiro do avaliador | [`docs/testes/`](docs/testes/README.md) |
| Manual de uso e limites conhecidos | [`docs/produto/manual.md`](docs/produto/manual.md) |
| Arquitetura (ADRs, C4, contratos entre módulos, dados) | [`docs/arquitetura/`](docs/arquitetura/README.md) |
| Governança (acordo, protocolo, registros de decisão) | [`acordo-de-trabalho.md`](docs/governanca/acordo-de-trabalho.md), `docs/governanca/registros/` |
| Agentes e skills | `.claude/agents/`, `.claude/skills/` |
| Código e testes | `src/core/` (F00), `src/modules/<módulo>/`, `tests/` |

### Pasta de cada feature
Os relatórios de avaliação ficam numa pasta por feature; o mais recente é o apontado pelo arquivo de estado, e os anteriores, inclusive os reprovados, são histórico.

| Feature | Spec | Plano | Contrato | Relatórios |
|---|---|---|---|---|
| F00 Base | [spec](docs/engenharia/features/F00-base/spec.md) | [plano](docs/engenharia/features/F00-base/plano.md) | [contrato](docs/engenharia/features/F00-base/contrato.md), [guardas](docs/engenharia/features/F00-base/contrato-correcao-guardas.md), [UAT](docs/engenharia/features/F00-base/contrato-correcao-uat.md) | [F00](docs/testes/avaliacoes/F00/) |
| F01 Contas e acesso | [spec](docs/engenharia/features/F01-contas/spec.md) | [plano](docs/engenharia/features/F01-contas/plano.md) | [contrato](docs/engenharia/features/F01-contas/contrato.md) | [F01](docs/testes/avaliacoes/F01/) |
| F02 Eventos | [spec](docs/engenharia/features/F02-eventos/spec.md) | [plano](docs/engenharia/features/F02-eventos/plano.md) | [contrato](docs/engenharia/features/F02-eventos/contrato.md) | [F02](docs/testes/avaliacoes/F02/) |
| F03 Vendas e ingressos | [spec](docs/engenharia/features/F03-vendas/spec.md) | [plano](docs/engenharia/features/F03-vendas/plano.md) | [contrato](docs/engenharia/features/F03-vendas/contrato.md) | [F03](docs/testes/avaliacoes/F03/) |
| F04 Gateway simulado | [spec](docs/engenharia/features/F04-gateway/spec.md) | [plano](docs/engenharia/features/F04-gateway/plano.md) | [contrato](docs/engenharia/features/F04-gateway/contrato.md) | [F04](docs/testes/avaliacoes/F04/) |
| F05 Área do organizador | [spec](docs/engenharia/features/F05-organizador/spec.md) | [plano](docs/engenharia/features/F05-organizador/plano.md) | [contrato](docs/engenharia/features/F05-organizador/contrato.md) | [F05](docs/testes/avaliacoes/F05/) |
| F06 Vitrine | [spec](docs/engenharia/features/F06-vitrine/spec.md) | [plano](docs/engenharia/features/F06-vitrine/plano.md) | [contrato](docs/engenharia/features/F06-vitrine/contrato.md) | [F06](docs/testes/avaliacoes/F06/) |
| F07 API de parceiros | [spec](docs/engenharia/features/F07-parceiros/spec.md) | [plano](docs/engenharia/features/F07-parceiros/plano.md) | [contrato](docs/engenharia/features/F07-parceiros/contrato.md) | [F07](docs/testes/avaliacoes/F07/) |
| F08 Check-in | [spec](docs/engenharia/features/F08-checkin/spec.md) | [plano](docs/engenharia/features/F08-checkin/plano.md) | [contrato](docs/engenharia/features/F08-checkin/contrato.md) | [F08](docs/testes/avaliacoes/F08/) |
| F09 Painel | [spec](docs/engenharia/features/F09-painel/spec.md) | [plano](docs/engenharia/features/F09-painel/plano.md) | [contrato](docs/engenharia/features/F09-painel/contrato.md) | [F09](docs/testes/avaliacoes/F09/) |
| F10 Edição de evento | [spec](docs/engenharia/features/F10-edicao/spec.md) | [plano](docs/engenharia/features/F10-edicao/plano.md) | [contrato](docs/engenharia/features/F10-edicao/contrato.md) | [F10](docs/testes/avaliacoes/F10/) |

### PRs das waves paralelas
Cada feature em sua branch, ao mesmo tempo, integrada por PR. Em cada grupo, o primeiro commit de cada PR é anterior ao último commit do outro.

| Grupo | PRs |
|---|---|
| Wave 1 | [#2 (F02)](https://github.com/brhenbr/mba-ia-desafio-catraca/pull/2) e [#3 (F01)](https://github.com/brhenbr/mba-ia-desafio-catraca/pull/3) |
| Wave 3 | [#7 (F07)](https://github.com/brhenbr/mba-ia-desafio-catraca/pull/7) e [#10 (F06)](https://github.com/brhenbr/mba-ia-desafio-catraca/pull/10) |
| Wave 3 | [#9 (F10)](https://github.com/brhenbr/mba-ia-desafio-catraca/pull/9) e [#12 (F09)](https://github.com/brhenbr/mba-ia-desafio-catraca/pull/12) |

Demais PRs: [#1 (F00)](https://github.com/brhenbr/mba-ia-desafio-catraca/pull/1), [#4 (F05)](https://github.com/brhenbr/mba-ia-desafio-catraca/pull/4), [#5 (F04, também da wave 1)](https://github.com/brhenbr/mba-ia-desafio-catraca/pull/5), [#6 (F03)](https://github.com/brhenbr/mba-ia-desafio-catraca/pull/6), [#8 (F08)](https://github.com/brhenbr/mba-ia-desafio-catraca/pull/8), [#11 (correção dos guardas e testes)](https://github.com/brhenbr/mba-ia-desafio-catraca/pull/11), [#13 (correções do UAT)](https://github.com/brhenbr/mba-ia-desafio-catraca/pull/13), [#14 (documentação de entrega)](https://github.com/brhenbr/mba-ia-desafio-catraca/pull/14) e [#15 (latência da compra)](https://github.com/brhenbr/mba-ia-desafio-catraca/pull/15).

## Decisões
### Stack e por quê
TypeScript sobre Node 24, executado sem etapa de build; Fastify 5 com HTML renderizado no servidor, sem JavaScript no navegador; PostgreSQL 17 com SQL escrito à mão (`pg`, sem ORM); zod; vitest. É um **monólito modular com um só banco**: as regras difíceis cruzam features (lotação, cancelamento, painel) e assim são garantidas por transação, sem coordenação entre serviços. O host só precisa de Docker e Git. Ver [visão da solução](docs/arquitetura/visao-solucao.md), [ADR 0001](docs/arquitetura/adr/0001-stack-e-topologia.md) e [ADR 0008](docs/arquitetura/adr/0008-convencoes-de-modulo.md).

### Lotação sob compras simultâneas (R07)
A compra abre uma transação (`READ COMMITTED`), **trava a linha do evento** (`SELECT ... FOR UPDATE`) e só então, em outra instrução, conta os ingressos pendentes e confirmados; se houver vaga, insere o ingresso na mesma transação e responde depois do commit. Compras do mesmo evento entram em fila na trava; a redução de lotação usa a mesma trava. Não há contador de vagas para desalinhar. Como se prova: rajadas repetidas em eventos novos, com contagem direta e amostragem; um teste de mutação que retira o `FOR UPDATE` e precisa ver a lotação estourar; a auditoria A1 (`./catraca audit`); e as rajadas do [UAT](docs/testes/uat/relatorio-uat.md). Ver [ADR 0002](docs/arquitetura/adr/0002-concorrencia-lotacao.md).

### Resposta assíncrona do gateway
Na transação da compra, o gateway grava uma autorização com o resultado, o instante de resposta (`due_at`, pelo relógio do banco) e só os 4 últimos dígitos; a compra responde `pending` sem esperar. Um laço no próprio processo, a cada 250 ms, lê os pendentes (`FOR UPDATE SKIP LOCKED`) e aplica os resultados vencidos com `UPDATE ... WHERE status = 'pending'`. Como o estado está no banco, um reinício não perde respostas. O cancelamento muda os ingressos na mesma transação que cancela o evento; a resposta que chega depois não encontra ingresso pendente e não tem efeito. Ver [ADR 0004](docs/arquitetura/adr/0004-gateway-duravel.md), [ADR 0003](docs/arquitetura/adr/0003-cancelamento-transacional.md) e a dependência do relógio em [ADR 0013](docs/arquitetura/adr/0013-relogio-de-parede.md).

### Avaliação isolada do implementador
Quem implementa não avalia. O [avaliador](.claude/agents/avaliador.md) é um subagente sempre novo, sem memória e sem conversa com o implementador: recebe o contrato, o commit e o necessário para subir o ambiente, trabalha em clone separado e grava um relatório por rodada, que não é alterado depois do commit (`git log --format="%h %ad" --date=iso -- <relatório>` mostra um só). Reprovação gera correção e nova avaliação com outro avaliador; os relatórios reprovados continuam no repositório. Regras: [acordo](docs/governanca/acordo-de-trabalho.md) e [modelo de relatório](docs/testes/modelo-relatorio.md).

O isolamento é de contexto e de processo, não de fornecedor: avaliador e implementadores são agentes da mesma ferramenta, na mesma máquina, e o cumprimento das restrições depende de instruções e conferência. Houve ocorrências, registradas: uma [avaliação descartada](docs/governanca/registros/2026-11-29-avaliacao-f04-descartada.md) por alterar o ambiente, uma [negativa de permissão](docs/governanca/registros/2026-11-29-avaliacao-f07-ocorrencias.md), [relatórios que não puderam ser gravados](docs/governanca/registros/2026-11-29-relatorio-f06-bloqueado.md) (refeitos), uma [ação negada na correção dos guardas](docs/governanca/registros/2026-11-30-guardas-integrada.md) e uma [restrição de ferramenta contornada numa espera](docs/governanca/registros/2026-11-30-uat-correcoes-integradas.md).
