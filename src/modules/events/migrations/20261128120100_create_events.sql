-- F02: eventos (modelo físico §2.3). owner_id sem chave estrangeira (ADR 0011, decisão D2).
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
