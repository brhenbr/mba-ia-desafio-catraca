# F07: API de parceiros: spec

Dono: engenheiro. Origem: [PRD](../../../produto/prd.md) (F07-A01 a A11, XC-F07-F00, XC-F07-F02, XC-F07-F03), ADR [0006](../../../arquitetura/adr/0006-autorizacao-sessao.md), [0008](../../../arquitetura/adr/0008-convencoes-de-modulo.md), [0009](../../../arquitetura/adr/0009-tempo-fuso-e-dinheiro.md), [0013](../../../arquitetura/adr/0013-relogio-de-parede.md). Rotas, formatos, precedência e tabela de erros: [contratos.md §7](../../../arquitetura/software/contratos.md), que não se repete aqui.

## 1. Objetivo
Expor ao parceiro as três rotas do contrato fixo (listar eventos à venda, comprar, consultar ingresso), como apresentação fina sobre F02 e F03. F07 não tem regra de negócio própria, tabela, migração, seed nem rota `/internal`.

## 2. Escopo
Dentro: módulo `src/modules/partner/` (`dependsOn: ['events', 'tickets']`).

| Arquivo | Conteúdo |
|---|---|
| `index.ts` | registra as rotas no prefixo `/api/partner` |
| `routes.ts` | adaptador HTTP: leitor de corpo, ordem das checagens, erros |
| `domain/request.ts` | validação do corpo da compra (puro) |
| `domain/responses.ts` | formatos de resposta e mapa de erro para status (puro) |
| `domain/listing.ts` | montagem da listagem sobre as operações de F02 e F03 |

Sem `api.ts`: nenhum módulo consome F07. Fora: telas, `/internal`, qualquer mudança em `src/core/` ou em outro módulo.

## 3. Comportamento

### 3.1 Autenticação
A chave é conferida só pelo `partnerKeyGuard` do núcleo, em `onRequest`, antes de ler o corpo. F07 não lê nem compara a chave.

**Falha fechada.** Foi observado que o guarda do núcleo compara a URL **crua**, enquanto o roteador casa a URL decodificada: `/api/%70artner/events` e o alvo em forma absoluta (`http://x/api/partner/events`) chegam à rota sem passar pela checagem. O defeito é de `src/core/guards.ts`, que a branch não altera. Para não expor as rotas, o módulo tem um `onRequest` próprio que responde o mesmo 401 quando `isPartnerPath(req)` (função do núcleo) é falso, isto é, quando a rota casou mas o guarda não rodou. O hook não conhece a chave. Efeito: caminho de parceiro escrito de forma não canônica é recusado mesmo com a chave certa.

### 3.2 Corpo da compra
- Só `Content-Type: application/json`. Qualquer outro tipo, ausência de corpo, JSON malformado, corpo vazio, valor que não é objeto ou corpo acima do limite do servidor: 422 `invalid_request`. Os leitores de corpo são trocados só dentro do escopo de F07.
- `buyerEmail`: string no formato `local@dominio.tld`, até 254 caracteres, sem espaço (inclusive nas pontas) nem caractere de controle. É guardada como veio; nunca vira vínculo com conta (F07-A10).
- `cardNumber`: precisa ser string. A regra dos 16 dígitos é a de F03 (`invalid_card`, que F03 confere antes de qualquer consulta), também 422. Assim a ordem corpo antes de evento vale para todo corpo inválido.
- Campos a mais são ignorados. O que vai para `purchase` é montado campo a campo, com `channel: 'partner'`: o parceiro não escolhe canal, conta nem preço.

### 3.3 Ids no caminho
Id malformado ou longo é só um id desconhecido (`event_not_available` ou `ticket_not_found`). O limite de parâmetro do Fastify responderia 414 **antes** da checagem da chave, ecoando o caminho; por isso as rotas com id usam curinga e conferem a forma no manipulador: `POST /events/<id>/purchases` com um segmento no id e `GET /tickets/<id>` com um segmento. Qualquer outra forma é rota desconhecida (404 de `core/not-found`, só depois da chave).

### 3.4 Listagem
`listOnSale()` e `seatsFor()` são duas leituras. Um cancelamento entre elas combinaria "publicado" com a ocupação já zerada, e um evento esgotado apareceria com todas as vagas. Depois de `seatsFor`, a listagem relê `listOnSale()` e descarta quem saiu de venda. A ordem é a de F02 (início, depois id). "À venda" é a definição de F02 (estado publicado): F07 não filtra por data.

### 3.5 Erros do servidor
- SQLSTATE `57014` ou `55P03` que chegue à rota (em `purchase`, depois da única nova tentativa de F03): 503 `{"error":"busy"}` (ADR 0013).
- Qualquer outra falha: 500 `{"error":"internal_error"}`; o log leva só SQLSTATE e mensagem, nunca o corpo nem o `detail` do Postgres.
- Erros de leitura do pedido não são registrados em log (a mensagem do leitor de JSON pode citar o corpo).

## 4. Decisões menores
| # | Decisão | Motivo |
|---|---|---|
| D1 | `503 busy` e `500 internal_error`, fora da tabela de contratos §7 | mesmo formato de `/internal/tickets` e ADR 0013 |
| D2 | Corpo não JSON é 422, não 400 nem 415 | o contrato fixo só tem 422 para pedido inválido |
| D3 | Campos a mais são ignorados | o contrato só exige presença e tipo dos dois campos |
| D4 | E-mail não é aparado | o parceiro manda o dado; espaço é erro de forma |
| D5 | Curinga no lugar de `:id` | seção 3.3 |
| D6 | Releitura de `listOnSale` | seção 3.4 |
| D7 | Falha fechada no módulo | seção 3.1 |
| D8 | Ajuste de uma asserção de `tests/integration/f00-profile.test.ts` | ela esperava 404 em `GET /api/partner/events` com a chave certa "sem rota ainda"; com F07 a rota existe. Passa a usar um caminho de parceiro sem rota, com a mesma intenção (a chave certa atravessa o guarda). Único arquivo alheio alterado |

Limite conhecido, fora de F07: URL com escape inválido (`/api/partner/tickets/%`) é recusada pelo roteador com 400 antes de qualquer hook; não alcança rota nem dado.

## 5. Critérios
Mapeamento em [contrato.md](contrato.md).
