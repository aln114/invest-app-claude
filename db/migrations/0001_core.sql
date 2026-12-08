-- M0 core schema. Conventions: money NUMERIC(18,4); quantities BIGINT CHECK >= 0;
-- timestamps timestamptz (UTC); every market row has source + as_of. PII stored as HMAC (lookup)
-- + AES-GCM ciphertext (use), never in plain text (D-016).

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone_hmac    bytea UNIQUE,
  phone_enc     bytea,
  email_hmac    bytea UNIQUE,
  email_enc     bytea,
  google_sub_hmac bytea UNIQUE,
  locale        text NOT NULL DEFAULT 'en' CHECK (locale IN ('en','hi')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz,
  CHECK (phone_hmac IS NOT NULL OR email_hmac IS NOT NULL OR google_sub_hmac IS NOT NULL)
);

CREATE TABLE consents (
  id           bigserial PRIMARY KEY,
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose      text NOT NULL,
  notice_version text NOT NULL,
  granted      boolean NOT NULL,
  recorded_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX consents_user ON consents(user_id, purpose, recorded_at DESC);

CREATE TABLE refresh_sessions (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  family_id     uuid NOT NULL,
  token_hash    bytea NOT NULL UNIQUE,
  issued_at     timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL,
  rotated_at    timestamptz,
  revoked_at    timestamptz,
  revoke_reason text
);
CREATE INDEX refresh_sessions_family ON refresh_sessions(family_id);

CREATE TABLE config_versions (
  name           text NOT NULL,
  effective_from date NOT NULL,
  stamp          text NOT NULL,
  source         text NOT NULL,
  loaded_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (name, effective_from)
);

CREATE TABLE instruments (
  key          text PRIMARY KEY,               -- "<NSE|BSE|IDX>:<SYMBOL>"
  token        text NOT NULL,
  symbol       text NOT NULL,
  name         text NOT NULL,
  exchange     text NOT NULL CHECK (exchange IN ('NSE','BSE')),
  segment      text NOT NULL CHECK (segment IN ('EQ','INDEX','ETF','SME')),
  isin         text,
  lot_size     integer NOT NULL CHECK (lot_size > 0),
  tick_size    NUMERIC(18,4) NOT NULL,
  sector       text,
  active       boolean NOT NULL DEFAULT true,
  source       text NOT NULL,
  as_of        timestamptz NOT NULL,
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX instruments_symbol ON instruments(symbol);

CREATE TABLE quotes_latest (
  key          text PRIMARY KEY REFERENCES instruments(key),
  ltp          NUMERIC(18,4) NOT NULL,
  prev_close   NUMERIC(18,4) NOT NULL,
  open         NUMERIC(18,4),
  high         NUMERIC(18,4),
  low          NUMERIC(18,4),
  volume       bigint NOT NULL DEFAULT 0 CHECK (volume >= 0),
  source       text NOT NULL,
  as_of        timestamptz NOT NULL
);

CREATE TABLE candles_1m (
  key     text NOT NULL REFERENCES instruments(key),
  ts      timestamptz NOT NULL,
  open    NUMERIC(18,4) NOT NULL,
  high    NUMERIC(18,4) NOT NULL,
  low     NUMERIC(18,4) NOT NULL,
  close   NUMERIC(18,4) NOT NULL,
  volume  bigint NOT NULL CHECK (volume >= 0),
  source  text NOT NULL,
  as_of   timestamptz NOT NULL,
  PRIMARY KEY (key, ts),
  CHECK (low <= open AND low <= close AND high >= open AND high >= close)
);

-- TimescaleDB only where available (compose/CI image); native PG16 fallback skips it (D-005).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'timescaledb') THEN
    CREATE EXTENSION IF NOT EXISTS timescaledb;
    PERFORM create_hypertable('candles_1m', 'ts', if_not_exists => true);
  END IF;
END $$;
