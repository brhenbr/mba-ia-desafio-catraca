-- F03: ingressos (modelo físico §2.5). Não há contador de vagas: ocupadas são derivadas.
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
CREATE INDEX tickets_event_status_idx ON tickets (event_id, status);
CREATE INDEX tickets_pending_idx      ON tickets (created_at) WHERE status = 'pending';
CREATE INDEX tickets_participant_idx  ON tickets (participant_id, created_at DESC)
                                       WHERE participant_id IS NOT NULL;
