# Modelo físico de dados (PostgreSQL 17)

Dono: arquiteto-dados. Referência para o engenheiro: o DDL abaixo é o **piso**; pode-se acrescentar restrição, nunca remover (ADR 0011). Entidades e atributos: [modelo-logico.md](modelo-logico.md). Por que cada trava existe e como provar: [integridade-concorrencia.md](integridade-concorrencia.md).

## 1. Convenções
- Um arquivo de migração por mudança, em `src/modules/<modulo>/migrations/<AAAAMMDDHHMMSS>_<descricao>.sql` (ADR 0008). Os nomes de módulo abaixo seguem a feature (F01 contas, F02 eventos, F03 vendas, F04 gateway); o nome da pasta é decisão do arquiteto-software.
- Tipos: identificador `text` com CHECK de formato; dinheiro `integer` em centavos (soma em `bigint`, que é o tipo de `SUM(integer)`); instantes `timestamptz`; domínio fechado por `text` + CHECK.
- Nomes: `snake_case`, tabela no plural; constraints nomeadas `<tabela>_<coluna>_<tipo>` (`_key` único, `_chk` check, `_fkey` estrangeira) para que o código possa usar `ON CONFLICT ON CONSTRAINT`.
- Servidor: `timezone=UTC`; cada conexão da aplicação abre com `lock_timeout=5s`, `statement_timeout=10s` (ADR 0002). Isolamento **READ COMMITTED** em todo caminho de domínio. Nunca `REPEATABLE READ` nem `SERIALIZABLE` nesses caminhos: o desenho depende de o `UPDATE` condicional reavaliar o filtro depois de esperar a linha, e nos níveis mais altos isso vira erro de serialização em vez de espera.
- Sem gatilhos, sem funções armazenadas, sem extensões (ADR 0011). Aleatoriedade (ids, códigos) vem do Node.

## 2. DDL de referência

### 2.1 F00: controle de migrações (criado pelo executor, não por arquivo de módulo)
```sql
CREATE TABLE IF NOT EXISTS schema_migrations (
  module      text        NOT NULL,
  version     text        NOT NULL CHECK (version ~ '^[0-9]{14}$'),
  checksum    text        NOT NULL,           -- sha256 do arquivo aplicado
  applied_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (module, version)
);
```

### 2.2 F01: contas e sessões (`20261128120000_create_accounts.sql`)
```sql
CREATE TABLE users (
  id                text PRIMARY KEY CHECK (id ~ '^usr_[a-z0-9]{10}$'),
  name              text NOT NULL CHECK (btrim(name) <> '' AND char_length(name) <= 120),
  email             text NOT NULL CHECK (char_length(email) <= 254
                                         AND email ~ '^[^@[:space:]]+@[^@[:space:]]+$'),
  email_normalized  text GENERATED ALWAYS AS (lower(btrim(email))) STORED,
  password_hash     text NOT NULL CHECK (password_hash <> ''),
  role              text NOT NULL CHECK (role IN ('participant', 'organizer')),
  created_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT users_email_normalized_key UNIQUE (email_normalized)
);

CREATE TABLE sessions (
  token_hash  bytea PRIMARY KEY CHECK (octet_length(token_hash) = 32),
  user_id     text NOT NULL REFERENCES users (id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  CONSTRAINT sessions_expiry_chk CHECK (expires_at > created_at)
);
CREATE INDEX sessions_user_idx    ON sessions (user_id);
CREATE INDEX sessions_expires_idx ON sessions (expires_at);
```
- O CHECK de formato do e-mail rejeita espaços, inclusive nas pontas: F01 **apara antes de inserir**. Para consultas, compara-se no SQL (`WHERE email_normalized = lower(btrim($1))`), nunca com um `toLowerCase()` do JavaScript, para a normalização ter uma só definição.
- Cadastro: `INSERT ... ON CONFLICT ON CONSTRAINT users_email_normalized_key DO NOTHING RETURNING id`; zero linhas é "e-mail já cadastrado". Cobre a corrida de F01-A02 sem tratar exceção.

### 2.3 F02: eventos (`20261128120100_create_events.sql`)
```sql
CREATE TABLE events (
  id            text PRIMARY KEY CHECK (id ~ '^evt_[a-z0-9]{10}$'),
  owner_id      text NOT NULL CHECK (char_length(owner_id) BETWEEN 1 AND 64),
  name          text NOT NULL CHECK (btrim(name)  <> '' AND char_length(name)  <= 200),
  venue         text NOT NULL CHECK (btrim(venue) <> '' AND char_length(venue) <= 200),
  starts_at     timestamptz NOT NULL,
  capacity      integer NOT NULL CHECK (capacity BETWEEN 1 AND 100000),
  price_cents   integer NOT NULL CHECK (price_cents BETWEEN 1 AND 100000000),
  state         text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'published', 'cancelled')),
  published_at  timestamptz,
  cancelled_at  timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT events_state_timestamps_chk CHECK (
       (state = 'draft'     AND published_at IS NULL     AND cancelled_at IS NULL)
    OR (state = 'published' AND published_at IS NOT NULL AND cancelled_at IS NULL)
    OR (state = 'cancelled' AND published_at IS NOT NULL AND cancelled_at IS NOT NULL))
);
CREATE INDEX events_owner_idx     ON events (owner_id, created_at DESC);
CREATE INDEX events_published_idx ON events (starts_at) WHERE state = 'published';
```
**`owner_id` sem chave estrangeira (decisão D2).** O ADR 0011 desenha "ingresso para evento para conta", mas o grafo do PRD não tem a aresta F01 para F02, e a wave 1 abre F01, F02 e F04 em branches paralelas, cada uma avaliada isoladamente (F02 pela superfície `/internal`, com `actorId` arbitrário). Uma FK faria F02 depender das migrações de F01 e quebraria as duas coisas. A existência do dono é garantida no uso: só F05 chama criação com `actor` vindo da sessão de organizador (F01), e a auditoria A9 (integridade-concorrencia.md) verifica, quando F01 e F02 coexistem, que todo `owner_id` é um organizador existente. Registrado como pedido ao arquiteto-solucao.

Limites superiores (`capacity` 100000, preço R$ 1.000.000,00) protegem contra estouro de inteiro e entrada absurda; F02 deve validar os mesmos limites antes de gravar para devolver erro de domínio e não erro de banco.

### 2.4 F04: autorizações do gateway (`20261128120200_create_gateway_authorizations.sql`)
```sql
CREATE TABLE gateway_authorizations (
  id          text PRIMARY KEY CHECK (id ~ '^gwa_[a-z0-9]{10}$'),
  outcome     text NOT NULL CHECK (outcome IN ('approved', 'declined')),
  last4       text NOT NULL CHECK (last4 ~ '^[0-9]{4}$'),
  due_at      timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT clock_timestamp()
);
```
- Nenhuma coluna `text` livre além de `last4` (4 dígitos): o número completo não tem onde ser gravado (F04-A08, F03-A22).
- **`due_at = clock_timestamp() + atraso`, não `now() + atraso`.** `now()` é o início da transação; numa rajada a compra espera a trava do evento e o `now()` ficaria segundos atrás do instante real do commit, encurtando o atraso percebido pelo cliente (F04-A01 exige 2,0 s a partir da resposta). `clock_timestamp()` é lido já com a trava obtida, a milissegundos do commit. O mesmo vale para `resultsFor`: `due_at <= clock_timestamp()`. Registrado como pedido ao arquiteto-solucao (ajuste de redação do ADR 0004).
- Sem índice além da PK: a consulta é sempre `id = ANY($1)`.

### 2.5 F03: ingressos (`20261128120300_create_tickets.sql`)
```sql
CREATE TABLE tickets (
  id                 text PRIMARY KEY CHECK (id ~ '^tkt_[a-z0-9]{10}$'),
  event_id           text NOT NULL REFERENCES events (id),
  code               text NOT NULL CHECK (code ~ '^[A-Z0-9]{8}$'),
  channel            text NOT NULL CHECK (channel IN ('storefront', 'partner')),
  participant_id     text REFERENCES users (id),
  buyer_email        text CHECK (char_length(buyer_email) <= 254),
  authorization_id   text NOT NULL REFERENCES gateway_authorizations (id),
  status             text NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('pending', 'confirmed', 'declined', 'cancelled', 'refunded')),
  paid_cents         integer NOT NULL CHECK (paid_cents BETWEEN 1 AND 100000000),
  checked_in         boolean NOT NULL DEFAULT false,
  checked_in_at      timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  status_changed_at  timestamptz,
  CONSTRAINT tickets_code_key          UNIQUE (code),
  CONSTRAINT tickets_authorization_key UNIQUE (authorization_id),
  CONSTRAINT tickets_checkin_status_chk CHECK (NOT checked_in OR status IN ('confirmed', 'refunded')),
  CONSTRAINT tickets_checkin_at_chk     CHECK (checked_in = (checked_in_at IS NOT NULL)),
  CONSTRAINT tickets_status_changed_chk CHECK ((status = 'pending') = (status_changed_at IS NULL)),
  CONSTRAINT tickets_buyer_chk CHECK (
       (channel = 'storefront' AND participant_id IS NOT NULL)
    OR (channel = 'partner'    AND participant_id IS NULL AND buyer_email IS NOT NULL))
);
CREATE INDEX tickets_event_status_idx ON tickets (event_id, status);          -- ocupadas, painel
CREATE INDEX tickets_pending_idx      ON tickets (created_at) WHERE status = 'pending';  -- laço de resolução
CREATE INDEX tickets_participant_idx  ON tickets (participant_id, created_at DESC)
                                       WHERE participant_id IS NOT NULL;      -- Meus ingressos
```
- `UNIQUE (code)` é global (F08 busca por código dentro do evento; R09 exige unicidade entre eventos).
- `tickets_checkin_status_chk`: check-in só em confirmado ou estornado; o estorno preserva a marca (F09-A05, F08-A10). Que a marca **nunca volta a falso** não cabe em CHECK (é regra de transição); é garantida por nenhum SQL do produto escrever `checked_in = false` e por teste (I4).
- `paid_cents` nunca é atualizado depois do INSERT: garantido por nenhum SQL do produto o atribuir em `SET` e por teste estático e de integração (I5).
- Chaves estrangeiras sem `ON DELETE`: nada é apagado (ver D9).
- Não há contador de vagas em lugar nenhum; o índice `(event_id, status)` serve a contagem.

### 2.6 Resumo da ordem e dos donos
| Ordem | Módulo | Migração | Tabelas |
|---|---|---|---|
| 0 | F00 (executor) | bootstrap do executor | `schema_migrations` |
| 1 | F01 | `20261128120000_create_accounts.sql` | `users`, `sessions` |
| 2 | F02 | `20261128120100_create_events.sql` | `events` |
| 3 | F04 | `20261128120200_create_gateway_authorizations.sql` | `gateway_authorizations` |
| 4 | F03 | `20261128120300_create_tickets.sql` | `tickets` (FK para F01, F02, F04) |

`dependsOn` de F03: F01, F02, F04. `dependsOn` de F02: nenhum além da base. Os timestamps acima são exemplos de forma; o engenheiro usa o instante real de criação do arquivo.

## 3. Ordem de travas
Regra única, válida para todo o código (ADR 0002):

1. **Linha do evento** (`SELECT ... FROM events WHERE id = $1 FOR UPDATE`, via `lockEvent`). No máximo **um** evento por transação.
2. **Linhas de ingressos** (qualquer `UPDATE` ou `SELECT ... FOR UPDATE` em `tickets`).
3. `gateway_authorizations`, `users`, `sessions`: só `INSERT` ou leitura simples, nunca travadas explicitamente.

Consequências verificadas:
- Quem trava ingressos **sem** travar o evento (laço de resolução, recusa, check-in) nunca espera por lote de ingressos que outro mantenha com evento travado: o laço usa `SKIP LOCKED` (não espera) e check-in e resolução tocam **uma linha** por instrução. A única instrução que toca várias linhas e espera é o `UPDATE` do cancelamento, que já tem o evento travado; quem concorre com ela segura uma linha de cada vez e não espera por nada que a instrução do cancelamento segure. Não existe ciclo de espera.
- O `INSERT` em `tickets` toma `FOR KEY SHARE` na linha do evento (por causa da FK). A compra já a tem em `FOR UPDATE`, então não conflita consigo mesma; `UPDATE` de status em `tickets` não altera colunas de chave e não toca a linha do evento.
- `ON CONFLICT (code)` espera a transação concorrente que inseriu o mesmo código; essa transação só trava o **seu** evento e nunca espera pelo evento de quem espera, logo não há ciclo (ver integridade-concorrencia.md, C9).
- Erros esperados do banco, que a aplicação trata sem repetir em silêncio: `55P03` (`lock_timeout`) e `57014` (`statement_timeout`) viram falha controlada (resposta 503 ou mensagem genérica); `40P01` (deadlock) **nunca deve ocorrer** e é contado como falha de teste.
- Pools: o pool principal (HTTP) tem 20 conexões (ADR 0002); os laços de fundo usam pool próprio de 2, para que uma rajada de compras esperando a trava não deixe o laço de resolução sem conexão (F04, janela de 0,5 s do ADR 0012).

## 4. Operações de referência (SQL por caso)
Os parâmetros `$n` vêm do contrato; a ordem dos passos é obrigatória.

### 4.1 Compra (F03)
```sql
BEGIN;                                              -- READ COMMITTED
SELECT id, state, capacity, price_cents FROM events WHERE id = $1 FOR UPDATE;   -- lockEvent
-- zero linhas ou state <> 'published' -> ROLLBACK, event_not_available
SELECT count(*) FROM tickets WHERE event_id = $1 AND status IN ('pending', 'confirmed');
-- ocupadas >= capacity -> ROLLBACK, sold_out
-- F04.authorize(tx, cartao): INSERT INTO gateway_authorizations (id, outcome, last4, due_at)
--                            VALUES ($a, $outcome, $last4, clock_timestamp() + make_interval(secs => $delay))
-- até 5 tentativas, com id e code novos a cada uma:
INSERT INTO tickets (id, event_id, code, channel, participant_id, buyer_email,
                     authorization_id, paid_cents)
VALUES ($t, $1, $code, $channel, $participant, $email, $a, <price_cents lido sob a trava>)
ON CONFLICT DO NOTHING RETURNING id;                -- zero linhas: colisão de code (ou id); sorteia de novo
COMMIT;                                             -- só depois responde 202
```
- `ON CONFLICT DO NOTHING` não aborta a transação (não precisa de savepoint) e **mantém a reserva**: a vaga e a trava continuam as mesmas entre tentativas. A autorização é criada uma vez e reutilizada. Esgotadas as 5 tentativas, erro inesperado (transação desfeita; nada vaza).
- Preço e lotação vêm da leitura sob a trava, na mesma transação; nunca de leitura anterior (F03-A09).
- O número do cartão existe só em memória até `authorize`, que grava `last4`.

### 4.2 Edição (F02, caminho de lotação e preço)
```sql
BEGIN;
SELECT ... FROM events WHERE id = $1 FOR UPDATE;    -- lockEvent: mesmo ponto de serialização da compra
-- state = 'cancelled' -> ROLLBACK (R11); validar R01 sobre o estado final (data futura etc.)
-- OccupancyReader.occupied(tx, $1) = SELECT count(*) FROM tickets WHERE event_id = $1 AND status IN ('pending','confirmed')
-- nova lotação < ocupadas -> ROLLBACK (R03)
UPDATE events SET capacity = $2, price_cents = $3, ..., updated_at = now() WHERE id = $1;
COMMIT;
```

### 4.3 Cancelamento (F02 com o tratador de F03, mesma transação)
```sql
BEGIN;
SELECT ... FROM events WHERE id = $1 FOR UPDATE;
-- state <> 'published' -> ROLLBACK
UPDATE events SET state = 'cancelled', cancelled_at = now(), updated_at = now() WHERE id = $1;
-- gancho de F03 (uma instrução):
UPDATE tickets
   SET status = CASE status WHEN 'pending' THEN 'cancelled' ELSE 'refunded' END,
       status_changed_at = clock_timestamp()
 WHERE event_id = $1 AND status IN ('pending', 'confirmed');
COMMIT;                                             -- só depois responde ao organizador
```
`checked_in` não é tocado.

### 4.4 Laço de resolução (F03, a cada 250 ms)
```sql
-- por lote (paginado por id, 200 por vez, até esgotar os pendentes), em transação curta:
BEGIN;
SELECT id, authorization_id FROM tickets WHERE status = 'pending' AND id > $cursor
 ORDER BY id LIMIT 200 FOR UPDATE SKIP LOCKED;
-- F04.resultsFor(ids): SELECT id, outcome FROM gateway_authorizations
--                      WHERE id = ANY($1) AND due_at <= clock_timestamp()
UPDATE tickets SET status = $novo, status_changed_at = clock_timestamp()
 WHERE id = $t AND status = 'pending';              -- 0 linhas afetadas = outro caminho venceu: ignorar
COMMIT;
```
- **A correção vem do `UPDATE ... WHERE status = 'pending'`**, não do `SKIP LOCKED`. Este só evita trabalho duplicado entre instâncias; sem ele o resultado seria o mesmo (F03-A21).
- Paginação por id (cursor) em vez de `LIMIT` fixo: com um corte fixo nos 100 mais antigos, pendentes lentos (0003, 0004) poderiam esconder os rápidos (0001) que estão atrás deles. A varredura completa dos pendentes é barata (índice parcial) e cada lote é uma transação curta.
- O laço nunca trava o evento.

### 4.5 Check-in (F03)
```sql
UPDATE tickets SET checked_in = true, checked_in_at = clock_timestamp()
 WHERE id = $1 AND event_id = $2 AND status = 'confirmed' AND NOT checked_in;
-- 1 linha: entrada liberada. 0 linhas: reler o ingresso e devolver already_used ou not_confirmed (ADR 0002)
```

### 4.6 Recusa e aprovação isoladas
São o próprio `UPDATE ... WHERE id = $t AND status = 'pending'` do laço; não há outro caminho.

## 5. Concorrência no banco: resumo das proteções
| Mecanismo | Onde | Protege |
|---|---|---|
| `FOR UPDATE` na linha do evento | 4.1, 4.2, 4.3 | I1, I2, I12 |
| `UPDATE` condicional por estado de origem | 4.3, 4.4, 4.5 | I3, I4, I10 |
| `UNIQUE (code)`, `UNIQUE (authorization_id)` | tickets | I6, I7 |
| `UNIQUE (email_normalized)` (coluna gerada) | users | I9 |
| CHECKs de domínio e de coerência | todas as tabelas | I3 (parcial), I4, I5, I8 |
| `pg_advisory_lock` do executor | migração e seed | I14 |

A tabela completa de invariantes e das provas está em [integridade-concorrencia.md](integridade-concorrencia.md).

## 6. Consultas de leitura de referência
Todas são **uma instrução** (um só instantâneo, sem trava) e não leem dado de módulo alheio por SQL; a combinação com dados de outro módulo é feita pela API do módulo (ADR 0008).

```sql
-- F03: vagas ocupadas por evento, em lote (vitrine, API de parceiros); F02 fornece capacity e state
SELECT event_id, count(*) AS occupied
  FROM tickets
 WHERE event_id = ANY($1) AND status IN ('pending', 'confirmed')
 GROUP BY event_id;                                  -- ausente = 0; disponíveis = capacity - occupied, 0 se cancelado

-- F03: números do painel e contagens (F03-A20, F09): seis valores em uma leitura
SELECT count(*) FILTER (WHERE status = 'confirmed')                      AS confirmed,
       count(*) FILTER (WHERE status = 'pending')                        AS pending,
       count(*) FILTER (WHERE status = 'confirmed' AND checked_in)       AS checked_in,
       count(*) FILTER (WHERE status = 'refunded')                       AS refunded,
       COALESCE(sum(paid_cents) FILTER (WHERE status = 'confirmed'), 0)  AS revenue_cents
  FROM tickets WHERE event_id = $1;                  -- ocupadas = confirmed + pending; disponíveis na camada de cima

-- F03: Meus ingressos (vínculo por conta, nunca por e-mail)
SELECT id, event_id, code, status, checked_in FROM tickets
 WHERE participant_id = $1 ORDER BY created_at DESC;

-- F03: busca por código dentro do evento (F08): distingue inexistente de outro evento
SELECT id, event_id, status, checked_in FROM tickets WHERE code = $1;
```
Limitação aceita: a vitrine e a API combinam **duas** leituras (eventos em F02, contagens em F03). Cada uma é consistente; entre as duas pode haver um commit. Efeito: a lista pode mostrar, por alguns milissegundos, uma vaga a mais ou a menos que o estado "agora", nunca uma contagem impossível. A leitura após escrita (F03-A24, F07-A01) vale porque a compra só responde depois do commit.

## 7. Migrações por feature sem conflito entre branches
- **Pasta própria por módulo**: duas branches de módulos diferentes (wave 1: F01, F02, F04; wave 3: F06 a F10) não tocam o mesmo arquivo. Nenhum arquivo central lista migrações (F00-A10).
- **Executor** (F00): conecta, toma `pg_advisory_lock(<chave fixa 'catraca:migrate'>)` em uma conexão dedicada (sessão; solta sozinho se o processo morrer), cria `schema_migrations` se faltar, ordena módulos por `dependsOn` (desempate por nome) e aplica, em cada módulo, as migrações cujo `(module, version)` ainda **não** está registrado, em ordem de versão. Cada arquivo roda em **uma transação** junto com o `INSERT` em `schema_migrations`: ou aplica inteiro e registra, ou nada. Essa conexão usa `lock_timeout` de 60 s e `statement_timeout` de 120 s (o `lock_timeout` de 5 s do pool também vale para esperar a trava consultiva).
- **Conjunto, não marca-d'água**: uma migração mais antiga que outra já aplicada (branch aberta cedo, integrada tarde) é aplicada normalmente; o critério é "não registrada", não "maior que a última".
- **Imutabilidade**: migração já na main nunca é editada. O executor compara o `checksum` e **recusa subir** se divergir (mensagem aponta o arquivo). Correção é uma nova migração. Enquanto a branch não foi integrada, o autor pode editar e usar `./catraca reset`.
- **Propriedade**: uma migração só cria ou altera tabelas do **próprio módulo**. Índice ou coluna em tabela alheia é pedido ao dono. FKs só para módulos de `dependsOn`.
- **Sem comandos fora de transação**: nada de `CREATE INDEX CONCURRENTLY`, que não roda dentro de transação; as tabelas são pequenas.
- **Gate de lint de migração** (sugestão ao engenheiro, junto do gate de imports do ADR 0008): nome `^\d{14}_[a-z0-9_]+\.sql$`; versão única por módulo; todo `CREATE/ALTER/DROP TABLE|INDEX` nomeia tabela criada no mesmo módulo; nenhum `DROP` fora de migração que renomeia o próprio módulo; nenhuma migração da wave toca `schema_migrations`.
- **Sem edição de arquivo comum**: a regra se mantém mesmo quando F03 entra depois: sua migração referencia tabelas de F01, F02 e F04, que a ordem topológica garante já criadas.
- **Estratégia de evolução**: mudanças compatíveis para a frente (expandir antes de contrair) só se houver mais de uma versão do código em execução; no MVP há uma. Se uma coluna nova NOT NULL for necessária, a mesma migração a adiciona com `DEFAULT` e remove o padrão depois, em duas instruções na mesma transação.

## 8. Seed idempotente e segura sob concorrência
- **Executor** (F00, ADR 0007): depois das migrações, abre uma transação e toma `pg_advisory_xact_lock(hashtext('catraca:seed'))`; percorre os módulos na ordem topológica e chama cada `seed(db)` **dentro dessa mesma transação**. Para esperar a trava usa `SET LOCAL lock_timeout = '60s'` e `statement_timeout = 0` (a fila não pode ser cortada pelos 10 s da sessão, [ADR 0013](../adr/0013-relogio-de-parede.md)); obtida a trava, `statement_timeout` volta ao da sessão. Se qualquer seed falha, tudo desfaz e o app não abre a porta. A trava é por transação (não de sessão) para não vazar entre conexões do pool.
- **Cada registro**: `INSERT ... ON CONFLICT <alvo natural> DO NOTHING`. Contas usam `ON CONFLICT ON CONSTRAINT users_email_normalized_key DO NOTHING`. Mesmo se a trava fosse esquecida, duas seeds simultâneas convergem para o mesmo estado, sem erro e sem duplicata (cinto e suspensório).
- **Nunca apaga nem sobrescreve**: `DO NOTHING`, jamais `DO UPDATE`, e nenhum `DELETE`/`TRUNCATE` em seed. Dado que não é da seed (eventos, ingressos, contas criadas pela interface) não é tocado (F00-A05).
- **Verificação pós-seed** (F01): depois do insert, relê as três contas pelo e-mail normalizado e **falha alto**, pedindo `./catraca reset`, se o papel não bater ou se a senha de `config/demo-credentials.json` não conferir com o hash gravado (verificação por `scrypt`, não comparação de hashes). Cobre e-mail ocupado por outra conta e credencial alterada depois da primeira subida. Sem isso, `DO NOTHING` esconderia um conflito.
- **Senha da seed**: usa o mesmo `scrypt` do cadastro; como o sal é aleatório, o hash muda a cada cálculo, então a seed **consulta antes** (`SELECT 1 ... WHERE email_normalized = ...`) e só calcula o hash se faltar a conta.
- **Mudar a credencial depois da primeira subida** não altera conta existente (seria sobrescrever): a subida falha pela verificação acima até um `./catraca reset`. O README documenta.
- **Ordem na subida**: migrar, semear, só então abrir a porta e responder `GET /healthz` (ADR 0001). Duas instâncias subindo juntas serializam em ambas as travas.
- **IDs da seed**: gerados no primeiro insert e então estáveis (o conflito preserva a linha existente).

## 9. Derrubar, limpar e o banco de testes
| Comando | Efeito nos dados | Observação |
|---|---|---|
| `./catraca down` | **Nada é apagado.** `docker compose down` sem `-v`; o volume nomeado do Postgres permanece (F00-A03). | Ingresso pendente continua pendente; ao subir, o laço retoma e aplica o que já venceu (`due_at` está no banco). Reinício longo pode resolver um 0003 ou 0004 logo ao subir: o resultado é o mesmo e já estava vencido |
| `./catraca up` | Migra o que falta, semeia o que falta, abre a porta | Idempotente: pode ser repetido sem erro |
| `./catraca reset` | **Apaga tudo**: `docker compose down -v` remove o volume; o próximo `up` recria o banco, migra e semeia (F00-A04) | É o único caminho que apaga dados do produto. Também descarta o banco de testes, que mora no mesmo servidor |
| `./catraca gates` | Cria `catraca_test` do zero (`DROP DATABASE IF EXISTS ... WITH (FORCE)`, depois `CREATE DATABASE`) e roda migrações e seed de teste nele | **Não toca** o banco do produto. O papel do banco precisa de `CREATEDB` (papel único de compose, credenciais de demonstração, banco sem porta publicada no host) |

Isolamento entre testes dentro do gate: cada teste cria **eventos novos** (ids aleatórios) e consulta só eles; nenhum teste usa `TRUNCATE` nem conta dados de outro evento. Os testes que contam contas da seed (XC-F01-F00) rodam em arquivo dedicado, que é o único a mexer em `users` por contagem global.

## 10. Alternativas descartadas
| Alternativa | Por que não |
|---|---|
| Contador `occupied` em `events` | dois lugares para manter coerentes; F03-A08 teria que provar que não divergem (ADR 0002) |
| `SERIALIZABLE` ou `REPEATABLE READ` | exige laço de repetição por erro `40001` em compra e edição; a trava explícita é mais simples e previsível |
| `CHECK` ou gatilho comparando `ocupadas <= lotação` | CHECK não vê outra tabela; gatilho (vetado, ADR 0011) também precisaria da trava do evento para ser correto em READ COMMITTED |
| FK `events.owner_id` para `users` | ver seção 2.3 |
| Tipo `ENUM` do Postgres | `ALTER TYPE` em migração e restrições de transação; `text` + CHECK é mais fácil de evoluir |
| `UPDATE` de coluna só por papel de banco (privilégio por coluna) para blindar `paid_cents` e `code` | um papel só no compose; ganho pequeno para o custo de duas credenciais. Fica como endurecimento futuro |
| Tabela de histórico de status | MVP; provas por matriz de transições e auditoria do estado final bastam (D8) |
