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
