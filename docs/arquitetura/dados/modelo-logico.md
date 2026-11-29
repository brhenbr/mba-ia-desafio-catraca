# Modelo lógico de dados

Dono: arquiteto-dados. Conceitos em [modelo-conceitual.md](modelo-conceitual.md); tipos, constraints e DDL em [modelo-fisico.md](modelo-fisico.md); garantias de concorrência em [integridade-concorrencia.md](integridade-concorrencia.md).

## 1. Diagrama
```mermaid
erDiagram
  users ||--o{ sessions : "user_id"
  users |o--o{ tickets : "participant_id (nulo no canal partner)"
  events ||--o{ tickets : "event_id"
  gateway_authorizations ||--|| tickets : "authorization_id (UNIQUE)"
  users {
    text id PK
    text name
    text email
    text email_normalized UK
    text password_hash
    text role
    timestamptz created_at
  }
  sessions {
    bytea token_hash PK
    text user_id FK
    timestamptz created_at
    timestamptz expires_at
  }
  events {
    text id PK
    text owner_id "sem FK (ver fisico, secao 2)"
    text name
    text venue
    timestamptz starts_at
    int capacity
    int price_cents
    text state
    timestamptz published_at
    timestamptz cancelled_at
    timestamptz created_at
    timestamptz updated_at
  }
  gateway_authorizations {
    text id PK
    text outcome
    text last4
    timestamptz due_at
    timestamptz created_at
  }
  tickets {
    text id PK
    text event_id FK
    text code UK
    text channel
    text participant_id FK
    text buyer_email
    text authorization_id FK, UK
    text status
    int paid_cents
    bool checked_in
    timestamptz checked_in_at
    timestamptz created_at
    timestamptz status_changed_at
  }
```
A relação `events.owner_id` para `users` existe no domínio, mas não como chave estrangeira; por isso não há linha no diagrama.

## 2. Entidades e atributos
Convenções: identificadores públicos são texto opaco com prefixo e 10 caracteres `[a-z0-9]` de fonte criptográfica (ADR 0009); dinheiro em centavos inteiros; instantes em `timestamptz` (UTC); status e papéis são texto com domínio fechado por CHECK (sem tipo enumerado, para que a evolução do domínio seja uma migração simples).

### users (F01)
| Atributo | Domínio | Regra |
|---|---|---|
| id | `usr_` + 10 | PK |
| name | texto 1 a 120, sem só espaços | obrigatório |
| email | texto <= 254, formato simples, **sem espaços nas pontas** | obrigatório; guardado como digitado (já aparado) |
| email_normalized | `lower(btrim(email))`, **coluna gerada** | UNIQUE; impossível divergir de `email` |
| password_hash | texto (scrypt, sal por conta, formato definido por F01) | nunca a senha; não vazio |
| role | `participant` ou `organizer` | obrigatório |
| created_at | instante | padrão do banco |

Chave natural: `email_normalized`. A seed usa-a como alvo do `ON CONFLICT`.

### sessions (F01)
| Atributo | Domínio | Regra |
|---|---|---|
| token_hash | SHA-256 do token do cookie (32 bytes) | PK; o token em si nunca é guardado |
| user_id | FK para users | obrigatório |
| created_at, expires_at | instantes | `expires_at > created_at`; válida enquanto `expires_at > now()` |

### events (F02)
| Atributo | Domínio | Regra |
|---|---|---|
| id | `evt_` + 10 | PK, opaco (F02-A10) |
| owner_id | id de conta organizadora, 1 a 64 caracteres | obrigatório; sem FK (decisão registrada) |
| name, venue | texto 1 a 200, não só espaços | obrigatórios (R01) |
| starts_at | `timestamptz` | obrigatório; "no futuro" é regra de aplicação com `Clock`, não CHECK (não é imutável) |
| capacity | inteiro 1 a 100000 | R01 |
| price_cents | inteiro 1 a 100000000 | R01, ADR 0009; mudança não toca ingressos |
| state | `draft`, `published`, `cancelled` | R02, R11 |
| published_at, cancelled_at | instantes anuláveis | coerentes com `state` (CHECK): rascunho sem nenhum; publicado só `published_at`; cancelado com os dois. Torna impossível `draft` para `cancelled` e a volta de `cancelled` |
| created_at, updated_at | instantes | `updated_at` atualizado em toda edição |

### gateway_authorizations (F04)
| Atributo | Domínio | Regra |
|---|---|---|
| id | `gwa_` + 10 | PK; opaco para quem consulta |
| outcome | `approved` ou `declined` | decidido no ato, pelo final do cartão |
| last4 | 4 dígitos | único resquício do cartão; nenhuma outra coluna de texto |
| due_at | instante | quando o resultado fica visível; relógio do banco |
| created_at | instante | |

### tickets (F03)
| Atributo | Domínio | Regra |
|---|---|---|
| id | `tkt_` + 10 | PK, opaco |
| event_id | FK para events | obrigatório, imutável |
| code | 8 caracteres `[A-Z0-9]` | UNIQUE global (R09; F08 busca por código dentro do evento) |
| channel | `storefront` ou `partner` | obrigatório |
| participant_id | FK para users, anulável | obrigatório no canal `storefront`; nulo no `partner` (CHECK) |
| buyer_email | texto anulável | obrigatório no `partner`; só informativo, nunca vínculo |
| authorization_id | FK para gateway_authorizations | UNIQUE e obrigatório: uma tentativa de pagamento por ingresso |
| status | `pending`, `confirmed`, `declined`, `cancelled`, `refunded` | nasce `pending`; só muda por UPDATE condicional |
| paid_cents | inteiro 1 a 100000000 | copiado do evento sob a trava, na compra; **nunca atualizado** |
| checked_in, checked_in_at | booleano e instante | `checked_in` coerente com `checked_in_at`; só verdadeiro em confirmado ou estornado; nunca volta a falso |
| created_at | instante | |
| status_changed_at | instante anulável | nulo enquanto `pending`; preenchido a cada mudança de status (CHECK) |

## 3. Quem escreve o quê (dono de escrita por feature)
Regra do PRD: escritor único. "Operação" é a função do contrato do módulo dono (nomes finais em `software/contratos.md`, arquiteto-software).

| Dado | Escritor | Operações que escrevem | Leitores |
|---|---|---|---|
| users | F01 | cadastro (INSERT), seed de F01 (INSERT idempotente) | F01 (login, sessão), F03 (só o id, como dado), F05 |
| sessions | F01 | login (INSERT), logout e expiração (DELETE) | F01 |
| events: criação e campos | F02 | criar; editar (nome, data, local, lotação, preço) sob `lockEvent` | F03, F05, F06, F07, F08, F09, F10 por operação de F02 |
| events: `state`, `published_at`, `cancelled_at` | F02 | publicar; cancelar (sob `lockEvent`, chama o gancho) | idem |
| gateway_authorizations | F04 | `authorize` (INSERT, na transação do chamador) | F04 (`resultsFor`) |
| tickets: criação (id, código, canal, comprador, `paid_cents`, `authorization_id`) | F03 | compra (INSERT sob a trava do evento) | F06, F07, F08, F09 por operação de F03 |
| tickets: `pending` para `confirmed` ou `declined` | F03 | laço de resolução (UPDATE condicional) | idem |
| tickets: `pending` para `cancelled`, `confirmed` para `refunded` | F03 | tratador de cancelamento (um UPDATE, mesma transação de F02) | idem |
| tickets: `checked_in`, `checked_in_at` | F03 | marcação de check-in (UPDATE condicional); F08 só chama | F08, F09 |
| schema_migrations | F00 | executor de migrações | F00 |
| Registros da seed | cada módulo, via executor de F00 | seed idempotente do módulo dono da tabela | |

F05, F06, F07, F08, F09 e F10 **não têm tabela**. Se precisarem de índice ou coluna em tabela alheia, pedem ao dono, que a cria em migração própria (ADR 0008).

## 4. Derivados (nunca armazenados)
| Derivado | Definição | Onde sai |
|---|---|---|
| Ocupadas | `COUNT` de ingressos do evento com status `pending` ou `confirmed` | F03 |
| Disponíveis | `capacity - ocupadas`; **0 se o evento estiver cancelado** (R05) | F03 (conta) combinada com F02 (lotação e estado) |
| Confirmados, Pendentes, Estornados | contagem por status | F03, uma instrução |
| Check-ins | confirmados com `checked_in` verdadeiro (não conta estornado) | F03, mesma instrução |
| Receita | `SUM(paid_cents)` dos confirmados (nunca o preço atual; nunca estornado) | F03, mesma instrução |

As consultas de referência estão em [modelo-fisico.md](modelo-fisico.md), seção 6.

## 5. Dependências entre tabelas e ordem de criação
Chaves estrangeiras só na direção das dependências do grafo (ADR 0008, 0011): `sessions -> users`; `tickets -> events`, `tickets -> users`, `tickets -> gateway_authorizations`. Ordem topológica das migrações: F00 (executor), F01, F02, F04, F03; F05 a F10 não migram.

## 6. Decisões do modelo
| # | Decisão | Motivo |
|---|---|---|
| D1 | Ocupadas derivadas por contagem, sem contador (ADR 0002) | um só lugar da verdade; F03-A08 compara com contagem direta |
| D2 | `events.owner_id` sem FK | F02 não depende de F01 no grafo; com FK a wave 1 deixaria de ser paralela e F02 não seria verificável isolado (ver físico, seção 2) |
| D3 | `email_normalized` como coluna gerada | a normalização não pode ser esquecida por nenhum caminho (cadastro, seed, SQL manual) |
| D4 | CHECK ligando `state` e `published_at`/`cancelled_at` | o banco recusa `draft` para `cancelled` e a reabertura de evento cancelado |
| D5 | CHECK ligando `channel`, `participant_id` e `buyer_email` | vínculo por conta, nunca por e-mail (F03-A23); canal parceiro nunca vira participante |
| D6 | `status_changed_at` nulo só em `pending` | permite medir latência de resolução e cancelamento; qualquer ingresso resolvido sem registro é defeito visível |
| D7 | `last4` como única coluna ligada ao cartão | "nenhuma coluna capaz de guardar 16 dígitos" é verificável por varredura do esquema |
| D8 | Sem tabela de histórico de status | MVP; a legalidade das transições é provada por teste de matriz (integridade-concorrencia.md, I3), não por auditoria posterior |
| D9 | Sem exclusão física em nenhuma tabela de domínio | fora de escopo no PRD; sessões expiradas podem ser apagadas por F01 |
