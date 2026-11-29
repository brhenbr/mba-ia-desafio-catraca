# Sequências

Dono: arquiteto-software. Ordem de travas sempre **evento, depois ingressos** (ADR 0002). Operações e erros: [contratos.md](contratos.md); estados: [estados.md](estados.md).

## 1. Compra (vitrine ou API de parceiros)
```mermaid
sequenceDiagram
  autonumber
  participant C as Cliente
  participant CH as F06 ou F07 (canal)
  participant T as F03 tickets
  participant E as F02 events
  participant G as F04 gateway
  participant DB as PostgreSQL
  C->>CH: comprar (evento, cartão)
  Note over CH: F07: chave, corpo (422), antes de F03
  CH->>T: purchase(channel, buyer, eventId, cardNumber)
  T->>T: cartão tem 16 dígitos? (senão invalid_card, sem consulta)
  T->>DB: BEGIN
  T->>E: lockEvent(tx, eventId)
  E->>DB: SELECT evento FOR UPDATE
  alt evento ausente ou não publicado
    T->>DB: ROLLBACK
    T-->>CH: event_not_available
  else publicado
    T->>DB: COUNT pending e confirmed
    alt ocupadas >= lotação
      T->>DB: ROLLBACK
      T-->>CH: sold_out
    else há vaga
      T->>G: authorize(tx, cardNumber)
      G->>DB: INSERT autorização (outcome, due_at, last4)
      T->>DB: INSERT ingresso pending (paid_cents do evento, code com retry)
      T->>DB: COMMIT
      T-->>CH: ticketId, code, pending
    end
  end
  CH-->>C: resposta imediata (< 1 s): 303 para Meus ingressos ou 202
```
Pontos: o cartão deixa de existir após o passo `authorize`; a resposta só sai depois do `COMMIT`, então a leitura seguinte já enxerga a vaga (F03-A24). A transação termina em milissegundos; compras do mesmo evento serializam na trava.

## 2. Resposta do gateway (resolução a cada 250 ms)
```mermaid
sequenceDiagram
  autonumber
  participant L as Laço de F03 (250 ms)
  participant DB as PostgreSQL
  participant G as F04 gateway
  loop a cada 250 ms
    L->>DB: BEGIN, depois SELECT pendentes (id > cursor, ORDER BY id, LIMIT 200) FOR UPDATE SKIP LOCKED
    alt nenhum pendente
      L->>DB: COMMIT
    else há pendentes
      L->>G: resultsFor(authorization_ids, tx)
      G->>DB: SELECT autorizações com due_at <= clock_timestamp()
      G-->>L: Map id para approved ou declined
      L->>DB: UPDATE status = confirmed ou declined WHERE id e status = pending
      L->>DB: COMMIT (cursor avança; repete até lote vazio)
    end
  end
```
Reinício do processo: o laço recomeça lendo o banco; nada vive só em memória. Repetição ou contradição: o `WHERE status = 'pending'` torna o segundo efeito um no-op.

## 3. Cancelamento x resposta tardia do gateway
Cancelamento (F05 chama F02; F03 reage pela porta, mesma transação):
```mermaid
sequenceDiagram
  autonumber
  participant O as Organizador
  participant M as F05 manage
  participant E as F02 events
  participant T as F03 (tratador)
  participant DB as PostgreSQL
  O->>M: POST /manage/events/:id/cancel
  M->>E: cancelEvent(actorId, eventId)
  E->>DB: BEGIN, depois SELECT evento FOR UPDATE
  E->>E: dono? publicado? (senão not_found ou invalid_state)
  E->>DB: UPDATE evento SET state = cancelled
  E->>T: onEventCancelled(tx, eventId)
  T->>DB: UPDATE ingressos CASE pending para cancelled, confirmed para refunded
  alt algum tratador falhou
    E->>DB: ROLLBACK (evento segue publicado)
    E-->>M: erro inesperado
  else
    E->>DB: COMMIT
    E-->>M: ok
  end
  M-->>O: 303 para gestão (cancelado, sem edição)
```
Corridas, todas resolvidas pelo bloqueio de linha mais o filtro `status`:
```mermaid
sequenceDiagram
  autonumber
  participant L as Laço de F03
  participant C as cancelEvent (F02 + tratador F03)
  participant DB as PostgreSQL
  Note over L,C: Caso A: resposta tardia depois do cancelamento
  C->>DB: COMMIT (pending virou cancelled)
  L->>DB: SELECT pendentes (não retorna o ingresso)
  Note over L: UPDATE confirmed WHERE status = pending: 0 linhas, no-op (F03-A13)
  Note over L,C: Caso B: aprovação e cancelamento no mesmo instante
  par laço
    L->>DB: SELECT ingresso FOR UPDATE SKIP LOCKED (tem a linha)
    L->>DB: UPDATE confirmed WHERE status = pending e COMMIT
  and cancelamento
    C->>DB: UPDATE CASE ... WHERE status IN (pending, confirmed) (espera a linha)
  end
  Note over C: Após o commit do laço, READ COMMITTED reavalia o filtro: confirmed vira refunded
  Note over L,C: Se o cancelamento comita primeiro, o laço pula a linha (SKIP LOCKED) e, na próxima volta, ela já é cancelled: nunca confirmed nem declined em evento cancelado (F03-A14)
```
Compra concorrente ao cancelamento: a compra trava o evento; ou entra antes (e o tratador a varre) ou lê `cancelled` e responde `event_not_available` (F03-A15).

## 4. Check-in
```mermaid
sequenceDiagram
  autonumber
  participant O as Organizador
  participant G as Guarda de F05
  participant K as F08 checkin
  participant T as F03 tickets
  participant E as F02 events
  participant DB as PostgreSQL
  O->>G: POST /manage/events/:id/checkin (code)
  G->>E: getOwnedEvent (404 idêntico se não for dono)
  G->>K: checkIn(actorId, eventId, code)
  K->>T: findByCode(eventId, code)
  alt nulo (inexistente ou de outro evento)
    K-->>O: Ingresso inválido para este evento
  else
    K->>E: getEvent(eventId)
    alt cancelado
      K-->>O: Evento cancelado
    else
      K->>T: markCheckedIn(eventId, ticketId)
      T->>DB: UPDATE checked_in = true WHERE confirmed AND NOT checked_in
      alt 1 linha
        K-->>O: Entrada liberada
      else already_used
        K-->>O: Ingresso já utilizado
      else not_confirmed
        K->>E: getEvent(eventId) (relê)
        alt cancelado (corrida com cancelamento)
          K-->>O: Evento cancelado
        else
          K-->>O: Ingresso não confirmado
        end
      end
    end
  end
```
Dois check-ins simultâneos do mesmo código: o `UPDATE` condicional deixa passar um; o outro lê `already_used` (F08-A08). Check-in x cancelamento: ganha quem comita primeiro; se o check-in vence, o ingresso fica `refunded` com `checked_in = true` (permitido pela restrição); se o cancelamento vence, a marcação não ocorre (F03-A25).

## 5. Edição de lotação (R03 x R07)
```mermaid
sequenceDiagram
  autonumber
  participant O as Organizador
  participant ED as F10 eventedit (ou /internal)
  participant E as F02 events
  participant T as F03 (OccupancyReader)
  participant DB as PostgreSQL
  participant B as Compra concorrente (F03)
  O->>ED: POST edição (lotação nova)
  ED->>E: updateEvent(actorId, eventId, patch)
  E->>DB: BEGIN, depois lockEvent (FOR UPDATE)
  Note over B,DB: compra do mesmo evento espera a trava
  E->>E: dono? cancelado? R01 sobre o estado final
  E->>T: occupied(tx, eventId)
  T->>DB: COUNT pending e confirmed
  alt nova lotação < ocupadas
    E->>DB: ROLLBACK
    E-->>ED: capacity_below_occupied
  else
    E->>DB: UPDATE evento e COMMIT
    E-->>ED: ok
  end
  B->>DB: (após o commit) lockEvent lê a lotação nova e conta de novo
```
A compra concorrente lê a lotação e conta **depois** da edição ou antes dela, nunca no meio: o invariante `ocupadas <= lotação` vale em qualquer instante (F10-A06). A edição de preço segue o mesmo caminho: o `paid_cents` de uma compra é sempre o preço de antes ou de depois (F03-A09).
