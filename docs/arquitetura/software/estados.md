# Máquinas de estado

Dono: arquiteto-software. Base: PRD (estados de referência), [ADR 0003](../adr/0003-cancelamento-transacional.md) e [ADR 0011](../adr/0011-integridade-do-modelo-fisico.md). Toda transição é um `UPDATE ... WHERE status = <origem>` com verificação de linhas afetadas; estado final nunca regride; sem gatilhos.

## 1. Evento (escritor único: F02)
```mermaid
stateDiagram-v2
  [*] --> draft: createEvent
  draft --> draft: updateEvent
  draft --> published: publishEvent
  published --> published: updateEvent
  published --> cancelled: cancelEvent
  cancelled --> [*]
```

| De | Para | Operação (módulo) | Condições | Efeito |
|---|---|---|---|---|
| (nenhum) | draft | `createEvent` (F02) | R01 válido; chamador é organizador | evento com dono, preço em centavos |
| draft | draft | `updateEvent` (F02) | R01 sobre o estado final; data futura | campos alterados |
| published | published | `updateEvent` (F02) | idem, mais `capacity >= ocupadas` (R03) sob trava | campos alterados; ingressos existentes mantêm o valor pago |
| draft | published | `publishEvent` (F02) | data de início > agora | passa a aparecer em `listOnSale` |
| published | cancelled | `cancelEvent` (F02) | só publicado | tratadores de cancelamento na mesma transação (F03) |

Proibido (retorna `invalid_state`, `event_cancelled` ou `invalid_start`, sem efeito): cancelar rascunho; publicar publicado ou cancelado; publicar rascunho de data vencida; editar cancelado; qualquer ação em cancelado. Nenhuma outra feature escreve o estado do evento (F05, F10 e `/internal` chamam F02).

Dono da transição = dono do evento (`ownerId`), conferido em F02 após `lockEvent`. Quem não é dono recebe `not_found`.

## 2. Ingresso (escritor único: F03)
```mermaid
stateDiagram-v2
  [*] --> pending: purchase (vaga reservada)
  pending --> confirmed: gateway aprova
  pending --> declined: gateway recusa
  pending --> cancelled: evento cancelado
  confirmed --> refunded: evento cancelado
  declined --> [*]
  cancelled --> [*]
  refunded --> [*]
```

| De | Para | Gatilho | Quem executa | Instrução (condição obrigatória) |
|---|---|---|---|---|
| (compra) | pending | compra aceita | `purchase` (F03) | `INSERT` sob trava do evento; `paid_cents` = preço sob trava |
| pending | confirmed | `resultsFor` = `approved` | laço de resolução (F03) | `UPDATE ... SET status='confirmed' WHERE id=$1 AND status='pending'` |
| pending | declined | `resultsFor` = `declined` | laço de resolução (F03) | `... SET status='declined' WHERE id=$1 AND status='pending'`; libera a vaga |
| pending | cancelled | evento cancelado | `onEventCancelled` (F03), chamado por `cancelEvent` (F02) | um `UPDATE` com `CASE`, `WHERE event_id=$1 AND status IN ('pending','confirmed')` |
| confirmed | refunded | evento cancelado | `onEventCancelled` (F03) | o mesmo `UPDATE` |

Linhas afetadas = 0 significa "outro já decidiu": no-op, sem erro. Resposta repetida ou contraditória do gateway: a primeira vence. Qualquer transição fora da tabela não tem caminho de código.

**Vagas ocupadas** = `pending` + `confirmed`. `declined`, `cancelled` e `refunded` não ocupam vaga.

### Check-in (campo à parte: `checked_in`)
```mermaid
stateDiagram-v2
  [*] --> naoUsado: ingresso criado
  naoUsado --> usado: markCheckedIn (confirmed e NOT checked_in)
  usado --> usado: nada muda (already_used)
```
- Só `confirmed` pode ir a `checked_in = true`, uma única vez, por `UPDATE ... WHERE status='confirmed' AND NOT checked_in`.
- `checked_in` **não é limpo** se o ingresso for depois estornado (`CHECK (NOT checked_in OR status IN ('confirmed','refunded'))`). No painel, Check-ins conta só `confirmed` com `checked_in`.

## 3. Quem escreve cada coisa
| Dado | Único escritor | Chamado por |
|---|---|---|
| estado e campos do evento | F02 `events` | F05, F10, `/internal/events` |
| status do ingresso | F03 `tickets` (compra, laço, tratador) | F02 (via porta), `/internal/tickets` |
| `checked_in` | F03 `tickets` (`markCheckedIn`) | F08, `/internal/tickets` |
| autorização do gateway | F04 `gateway` | F03 (`authorize`) |
| contas e sessões | F01 `accounts` | F06 (telas), `/login` |

## 4. Invariantes (verificadas por teste de integração, ADR 0007)
1. Em qualquer instante, `occupied <= capacity` (amostragem a cada 100 ms; contagem direta).
2. Nenhum ingresso `pending` ou `confirmed` em evento `cancelled`.
3. Todo ingresso `pending` tem autorização em F04; toda autorização tem exatamente um ingresso.
4. `checked_in` só é verdadeiro em `confirmed` ou `refunded`, e uma vez verdadeiro não volta a falso.
5. `paid_cents` é imutável depois da inserção.
6. Ordem de travas: evento, depois ingressos. Nenhuma operação trava dois eventos; o laço de resolução e o check-in não travam evento (sem inversão, sem deadlock).
