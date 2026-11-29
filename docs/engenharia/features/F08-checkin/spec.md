# F08: Check-in: spec

Dono: engenheiro. Origem: [PRD](../../../produto/prd.md) (F08-A01 a A10, XC-F08-F03, XC-F08-F05, XC-F08-F02), ADR [0003](../../../arquitetura/adr/0003-cancelamento-transacional.md), [0006](../../../arquitetura/adr/0006-autorizacao-sessao.md), [0008](../../../arquitetura/adr/0008-convencoes-de-modulo.md), [0013](../../../arquitetura/adr/0013-relogio-de-parede.md). Operação, ordem das regras, mensagens, rota, formulário e marcadores: [contratos.md §5, §8, §13, §14 e §15](../../../arquitetura/software/contratos.md), que não se repetem aqui.

## 1. Objetivo
Permitir que o organizador dono registre a entrada pelo código do ingresso, numa seção da página de gestão. F08 não grava nada: pede a marcação a F03 (`markCheckedIn`) e traduz o resultado em uma das cinco mensagens de R10.

## 2. Escopo
Módulo `src/modules/checkin/` (`dependsOn: ['events', 'tickets', 'manage']`), sem tabela, migração, seed nem rota `/internal`.

| Arquivo | Conteúdo |
|---|---|
| `index.ts` | registra a seção por `getManageApi(ctx).addSection` |
| `api.ts` | `checkIn(actorId, eventId, code)` (contratos §8), ligado a F02 e F03 |
| `domain/check-in.ts` | a ordem de R10 sobre portas injetáveis (sem banco) |
| `section.ts` | seção: rotas, leitura do formulário, erros HTTP |
| `views/fragment.ts` | mensagens em português e HTML da seção |

Fora: qualquer mudança em `src/core/` ou em outro módulo.

## 3. Comportamento

### 3.1 Ordem
A de contratos §8, depois da conferência de dono (`getOwnedEvent`, que repete a guarda). Não há transação nem trava própria: a corretude vem do `UPDATE` condicional de F03 e das releituras. Casos de intercalação:

| O cancelamento comita | Resposta | Por quê |
|---|---|---|
| antes da leitura do evento | Evento cancelado | regra 2 |
| entre a leitura do evento e a marcação | Evento cancelado | a marcação responde `not_confirmed` e o evento é relido |
| enquanto a marcação espera a linha | Evento cancelado | o `UPDATE` reavalia depois do commit, recusa, e o evento é relido |
| depois da marcação | Entrada liberada | a entrada aconteceu antes; o ingresso fica estornado com `checkedIn` verdadeiro |

`already_used` só sai de um ingresso que F03 ainda vê `confirmed`, isto é, de um cancelamento ainda não comitado: não é relido.

### 3.2 Seção
- `order` 20 e sem `isAvailable` (sempre disponível); em rascunho o formulário aparece e todo código é inválido para o evento.
- Evento não cancelado: `checkin-form` com o campo `code`, vazio após cada envio.
- Evento cancelado: não há `checkin-form`; no lugar dele, `checkin-message` com "Evento cancelado".
- Resposta de um envio: o resultado é o único `checkin-message` da página. Em evento cancelado, se o resultado for outro (código inválido), o lugar do campo traz um texto sem marcador ("Check-in encerrado."), para a página nunca ter dois `checkin-message`.
- Código vazio ou só com espaços: 422, `form-error` "Informe o código", sem chamar `checkIn`. Em evento cancelado a mesma resposta, com "Evento cancelado" no lugar do campo.
- O código enviado não é ecoado na página.

### 3.3 Rotas
`POST /manage/events/:eventId/checkin` (200 ou 422, pela `renderPage`) e `GET` no mesmo caminho (200, a página de gestão), para o endereço que fica no navegador depois do envio não virar 404. Ambas dentro da guarda de F05; o `Origin` é o do plugin de F01.

### 3.4 Falha por prazo do banco
`57014` ou `55P03` vindos de `checkIn`: 503 com página "Serviço ocupado", sem nova tentativa (ADR 0013 item 3). Só `checkIn` é coberto: qualquer erro dele significa que nada foi marcado, então a página pode afirmar isso. Falha depois da marcação (desenhar a página) segue como erro 500, para nunca dizer "não registrada" sobre uma entrada registrada; o reenvio responde "Ingresso já utilizado".

## 4. Decisões menores
| # | Decisão | Motivo |
|---|---|---|
| D1 | `GET` na rota da seção | seção 3.3; mesmo padrão da seção de exemplo |
| D2 | Um só `checkin-message` por página | leitura sem ambiguidade do marcador |
| D3 | Código vazio é 422 também em evento cancelado | contratos §13 não abre exceção |
| D4 | 503 só para falha de `checkIn` | seção 3.4 |
| D5 | Sem `maxlength` no campo e sem validar formato do código | o texto colado com espaços não pode ser cortado; formato errado já é "inválido para este evento" |
| D6 | Se a releitura do estado para desenhar o campo falhar em achar o evento, responde o 404 padrão | caso impossível no produto (evento não é excluído) |

Limite conhecido: um cancelamento que comite entre a montagem do fragmento e o desenho da página pode mostrar o estado "cancelado" ainda com o campo. A próxima carga corrige e qualquer envio responde "Evento cancelado" (a decisão nunca usa o que a tela mostra).

## 5. Critérios
Mapeamento em [contrato.md](contrato.md).
