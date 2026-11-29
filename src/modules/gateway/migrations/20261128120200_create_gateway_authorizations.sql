-- F04: autorizações do gateway simulado (modelo físico 2.4). Nunca guarda o número do cartão.
CREATE TABLE gateway_authorizations (
  id          text PRIMARY KEY CHECK (id ~ '^gwa_[a-z0-9]{10}$'),
  outcome     text NOT NULL CHECK (outcome IN ('approved', 'declined')),
  last4       text NOT NULL CHECK (last4 ~ '^[0-9]{4}$'),
  due_at      timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT clock_timestamp()
);
