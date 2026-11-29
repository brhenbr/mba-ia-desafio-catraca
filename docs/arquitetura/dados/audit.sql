-- audit.sql: auditorias A1 a A9 do Catraca (somente leitura).
-- Dono: arquiteto-dados. Descrição e uso: docs/arquitetura/dados/integridade-concorrencia.md, seção 3.
--
-- Uso (o wrapper ./catraca audit [eventId] deve executar exatamente isto, no container db):
--   docker compose exec -T db psql -U catraca -d catraca -X -q \
--     -v ON_ERROR_STOP=1 [-v event=<eventId>] -f - < audit.sql
-- Saída: tabela de resultados (A1 a A9), contagem por status e, se houver violação, as linhas culpadas.
-- Código de saída: 0 sem violação; 3 com violação (erro proposital no fim, sob ON_ERROR_STOP).
-- Sem -v event, audita todos os eventos. Com -v event=evt_xxx, as auditorias por evento
-- (A1, A2, A3, A5, A6, A9 e a contagem por status) se restringem a ele; A4, A7 e A8 são sempre globais.
-- Tudo roda em uma transação READ ONLY REPEATABLE READ: um único instantâneo, nenhuma escrita possível.

\if :{?event}
\else
  \set event ''
\endif

BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;

\echo
\echo === Catraca: auditoria de integridade ===
\echo escopo (vazio = todos os eventos):
\echo :event

-- Violações por auditoria, em uma instrução, guardadas em variáveis psql (a1 ... a9).
SELECT
  -- A1: evento acima da lotação
  (SELECT count(*) FROM (
     SELECT e.id FROM events e JOIN tickets t ON t.event_id = e.id
      WHERE t.status IN ('pending', 'confirmed') AND (:'event' = '' OR e.id = :'event')
      GROUP BY e.id, e.capacity HAVING count(*) > e.capacity) x) AS a1,
  -- A2: evento cancelado com ingresso pendente ou confirmado
  (SELECT count(*) FROM tickets t JOIN events e ON e.id = t.event_id
    WHERE e.state = 'cancelled' AND t.status IN ('pending', 'confirmed')
      AND (:'event' = '' OR e.id = :'event')) AS a2,
  -- A3: rascunho com ingresso
  (SELECT count(*) FROM tickets t JOIN events e ON e.id = t.event_id
    WHERE e.state = 'draft' AND (:'event' = '' OR e.id = :'event')) AS a3,
  -- A4: autorização sem ingresso (global)
  (SELECT count(*) FROM gateway_authorizations a LEFT JOIN tickets t ON t.authorization_id = a.id
    WHERE t.id IS NULL) AS a4,
  -- A5: cancelled ou refunded em evento que não foi cancelado
  (SELECT count(*) FROM tickets t JOIN events e ON e.id = t.event_id
    WHERE t.status IN ('cancelled', 'refunded') AND e.state <> 'cancelled'
      AND (:'event' = '' OR e.id = :'event')) AS a5,
  -- A6: carimbo de mudança de status incoerente com o status
  (SELECT count(*) FROM tickets t
    WHERE (t.status = 'pending') <> (t.status_changed_at IS NULL)
      AND (:'event' = '' OR t.event_id = :'event')) AS a6,
  -- A7: duplicidade de código ou de e-mail normalizado e ids fora do formato (global)
  (SELECT count(*) FROM (SELECT code FROM tickets GROUP BY code HAVING count(*) > 1) d)
  + (SELECT count(*) FROM (SELECT email_normalized FROM users GROUP BY email_normalized HAVING count(*) > 1) d)
  + (SELECT count(*) FROM tickets WHERE code !~ '^[A-Z0-9]{8}$' OR id !~ '^tkt_[a-z0-9]{10}$')
  + (SELECT count(*) FROM events  WHERE id !~ '^evt_[a-z0-9]{10}$') AS a7,
  -- A8: sequência de 16 dígitos em qualquer coluna de texto (global; exclui hashes, que são aleatórios)
  (SELECT COALESCE(sum((xpath('/row/c/text()',
            query_to_xml(format('select count(*) as c from %I.%I where %I ~ ''[0-9]{16}''',
                                table_schema, table_name, column_name), false, true, '')))[1]::text::int), 0)
     FROM information_schema.columns
    WHERE table_schema = 'public' AND data_type IN ('text', 'character varying', 'character')
      AND (table_name, column_name) NOT IN (('schema_migrations', 'checksum'), ('users', 'password_hash'))) AS a8,
  -- A9: evento cujo dono não é organizador existente
  (SELECT count(*) FROM events e LEFT JOIN users u ON u.id = e.owner_id AND u.role = 'organizer'
    WHERE u.id IS NULL AND (:'event' = '' OR e.id = :'event')) AS a9
\gset

SELECT (:a1 + :a2 + :a3 + :a4 + :a5 + :a6 + :a7 + :a8 + :a9) > 0 AS has_violations \gset

\echo
\echo --- Resultado (violações devem ser 0) ---
SELECT id AS auditoria, descricao, violacoes,
       CASE WHEN violacoes = 0 THEN 'ok' ELSE 'FALHOU' END AS situacao
  FROM (VALUES
    ('A1', 'ocupadas acima da lotação',                             :a1),
    ('A2', 'evento cancelado com ingresso pendente/confirmado',     :a2),
    ('A3', 'rascunho com ingresso',                                 :a3),
    ('A4', 'autorização sem ingresso (global)',                     :a4),
    ('A5', 'cancelado/estornado em evento não cancelado',           :a5),
    ('A6', 'carimbo de status incoerente',                          :a6),
    ('A7', 'duplicidade ou formato de id/código/e-mail (global)',   :a7),
    ('A8', 'sequência de 16 dígitos em coluna de texto (global)',   :a8),
    ('A9', 'dono do evento inexistente ou não organizador',         :a9)
  ) v (id, descricao, violacoes) ORDER BY id;

\echo
\echo --- Ingressos por status (escopo acima; inclui confirmados com check-in e receita) ---
SELECT t.status,
       count(*)                                          AS ingressos,
       count(*) FILTER (WHERE t.checked_in)              AS com_checkin,
       COALESCE(sum(t.paid_cents), 0)                    AS soma_paid_cents
  FROM tickets t
 WHERE (:'event' = '' OR t.event_id = :'event')
 GROUP BY t.status ORDER BY t.status;

\echo
\echo --- Eventos: lotação x ocupadas (escopo acima) ---
SELECT e.id, e.state, e.capacity,
       count(t.id) FILTER (WHERE t.status IN ('pending', 'confirmed')) AS ocupadas,
       CASE WHEN e.state = 'cancelled' THEN 0
            ELSE e.capacity - count(t.id) FILTER (WHERE t.status IN ('pending', 'confirmed')) END AS disponiveis
  FROM events e LEFT JOIN tickets t ON t.event_id = e.id
 WHERE (:'event' = '' OR e.id = :'event')
 GROUP BY e.id, e.state, e.capacity ORDER BY e.created_at DESC LIMIT 50;

\if :has_violations
  \echo
  \echo --- Linhas culpadas (até 20 por auditoria) ---
  \echo A1
  SELECT e.id, e.capacity, count(*) AS ocupadas FROM events e JOIN tickets t ON t.event_id = e.id
   WHERE t.status IN ('pending', 'confirmed') AND (:'event' = '' OR e.id = :'event')
   GROUP BY e.id, e.capacity HAVING count(*) > e.capacity LIMIT 20;
  \echo A2
  SELECT t.id, t.event_id, t.status FROM tickets t JOIN events e ON e.id = t.event_id
   WHERE e.state = 'cancelled' AND t.status IN ('pending', 'confirmed') AND (:'event' = '' OR e.id = :'event') LIMIT 20;
  \echo A3
  SELECT t.id, t.event_id, t.status FROM tickets t JOIN events e ON e.id = t.event_id
   WHERE e.state = 'draft' AND (:'event' = '' OR e.id = :'event') LIMIT 20;
  \echo A4
  SELECT a.id, a.due_at FROM gateway_authorizations a LEFT JOIN tickets t ON t.authorization_id = a.id
   WHERE t.id IS NULL LIMIT 20;
  \echo A5
  SELECT t.id, t.event_id, t.status, e.state FROM tickets t JOIN events e ON e.id = t.event_id
   WHERE t.status IN ('cancelled', 'refunded') AND e.state <> 'cancelled' AND (:'event' = '' OR e.id = :'event') LIMIT 20;
  \echo A6
  SELECT id, event_id, status, status_changed_at FROM tickets
   WHERE (status = 'pending') <> (status_changed_at IS NULL) AND (:'event' = '' OR event_id = :'event') LIMIT 20;
  \echo A9
  SELECT e.id, e.owner_id FROM events e LEFT JOIN users u ON u.id = e.owner_id AND u.role = 'organizer'
   WHERE u.id IS NULL AND (:'event' = '' OR e.id = :'event') LIMIT 20;
  \echo (A7 e A8: consultar a auditoria correspondente em integridade-concorrencia.md, seção 3)
  \echo
  \echo AUDITORIA FALHOU
  ROLLBACK;
  -- saída diferente de zero: erro proposital sob ON_ERROR_STOP (psql sai com 3)
  SELECT 1 / 0 AS auditoria_falhou;
\else
  \echo
  \echo AUDITORIA OK
\endif

ROLLBACK;
