# F04: Gateway de pagamento simulado: spec

Dono: engenheiro. Origem: [PRD](../../../produto/prd.md) (F04-A01 a A09; XC-F04-F00, XC-F03-F04.1 a .3) e ADR [0004](../../../arquitetura/adr/0004-gateway-duravel.md), [0005](../../../arquitetura/adr/0005-superficie-de-verificacao.md), [0007](../../../arquitetura/adr/0007-perfil-de-teste-e-gates.md), [0008](../../../arquitetura/adr/0008-convencoes-de-modulo.md), [0009](../../../arquitetura/adr/0009-tempo-fuso-e-dinheiro.md), [0012](../../../arquitetura/adr/0012-prazos-e-orcamentos.md). Contratos: [contratos.md](../../../arquitetura/software/contratos.md) §3 e §12. Tabela: [modelo-fisico.md](../../../arquitetura/dados/modelo-fisico.md) §2.4.

## 1. Objetivo
Simular o gateway de pagamento: recebe um cartão, decide o resultado pelo final do número e responde depois de um atraso. A resposta sobrevive a reinício do processo e o número completo nunca é guardado, logado nem devolvido. F04 não conhece ingresso nem evento; é independente e roda em paralelo com F01 e F02.

## 2. Escopo
Dentro: módulo `src/modules/gateway/` (único lugar de código alterado, além de testes e documentos): migração da tabela `gateway_authorizations`, sorteador de atrasos, `authorize`, `resultsFor`, rotas `/internal/gateway` (só perfil de teste) e uma sonda de linha de comando para o modo padrão.

Fora: validação de negócio do cartão (F03), ingresso, laço de resolução a cada 250 ms (F03), tela e rota pública (F04 não tem).

## 3. Regras
| Final do cartão | Resultado | Atraso sorteado |
|---|---|---|
| 0001 | `approved` | 2,0 a 4,0 s |
| 0002 | `declined` | 2,0 a 4,0 s |
| 0003 | `approved` | 32 a 38 s |
| 0004 | `declined` | 32 a 38 s |
| qualquer outro (0000, 0005, 9999...) | `declined` | 2,0 a 4,0 s |

- **Sorteio:** inteiro uniforme em milissegundos, de fonte criptográfica (`crypto.randomInt`). O menor valor sorteado é o início da faixa mais uma folga de 250 ms (`MIN_DELAY_GUARD_MS`): o `due_at` é calculado antes do commit e da resposta HTTP, e a folga impede que a espera percebida pelo cliente caia abaixo de 2,0 s ou 32 s (F04-A01, A03). Com 50 ms, uma rajada de 30 no gate completo chegou a 1.960 ms. O limite superior é o da faixa.
- **`authorize(tx, cardNumber)`:** com 16 dígitos numéricos devolve `{ ok: true, value: { authorizationId } }` (`gwa_` + 10 caracteres); outro formato devolve `invalid_card` sem tocar o banco. Decide resultado e atraso em memória, grava na transação do chamador `outcome`, `last4` e `due_at = clock_timestamp() + atraso` e descarta o número. O relógio é o do banco (ADR 0004).
- **`resultsFor(ids, tx?)`:** devolve `Map<id, outcome>` só das autorizações com `due_at <= clock_timestamp()`; id sem resultado pronto ou desconhecido não entra. Sem `tx`, usa o pool principal.
- **Perfil de teste:** `GATEWAY_DELAY_MS_<final>` (e `GATEWAY_DELAY_MS_DEFAULT`) fixa o atraso em ms, sem folga. A leitura é só de `core/config` (que ignora as variáveis fora do perfil de teste); o módulo recebe `config.gatewayDelaysMs` e nunca lê `process.env` para decidir atraso. Precedência: final exato, depois `DEFAULT`, depois sorteio. No modo padrão não há nenhum desvio de comportamento por causa de teste.
- **Sem rede:** o módulo não importa `node:net`, `node:tls`, `node:http`, `node:https`, `node:http2`, `node:dns`, `node:dgram` nem usa `fetch`; a única E/S é o `tx`/`db` recebido (a sonda abre só o pool do banco configurado).
- **Privacidade:** `last4` é o único resquício do cartão. O corpo com `cardNumber` não é logado nem devolvido; erros de validação não ecoam o valor.

## 4. Superfície
- `src/modules/gateway/api.ts` (única importável por outros módulos): `authorize`, `resultsFor` e o tipo `Outcome`.
- Rotas `/internal/gateway` (só `CATRACA_PROFILE=test`, `X-Test-Token`; no modo padrão respondem o 404 padrão):
  - `POST /internal/gateway/authorize` `{cardNumber}` -> `{authorizationId}`; transação própria; 422 `{"error":"invalid_card"}`.
  - `GET /internal/gateway/results?ids=a,b` -> `{results: {id: outcome}}` (só as prontas).
  - `GET /internal/gateway/authorizations/:id` -> `{outcome, dueAt, createdAt}` (ISO UTC); 404 `{"error":"not_found"}`.
- Sonda `node src/modules/gateway/probe.ts <final>` (dentro do container `app`): em uma transação sempre desfeita, chama `authorize` com a configuração real do processo (cartão fictício terminado no final pedido) e imprime o perfil, o resultado e o atraso gravado (`due_at - created_at`, em ms). Serve para provar, no modo padrão (onde `/internal` não existe), que a variável de atraso é ignorada. Não deixa linha no banco.

## 5. Dados
Migração `20261128120200_create_gateway_authorizations.sql`, igual ao modelo físico §2.4: nenhuma coluna de texto livre além de `last4`; PK com formato `gwa_` + 10 caracteres. Sem seed.

A rota `POST /internal/gateway/authorize` cria autorização sem ingresso, que a auditoria A4 (`./catraca audit`) lista como órfã. É esperado quando a rota é usada diretamente; em compras reais (F03) a autorização nasce junto do ingresso.

## 6. Como entra sem conflito
Cria a pasta do módulo, testes novos (`tests/integration/f04-*.test.ts`) e os documentos da feature. Nenhuma alteração em `src/core/`, em arquivos existentes de `tests/`, em `AGENTS.md`, `README.md` ou no acordo.
