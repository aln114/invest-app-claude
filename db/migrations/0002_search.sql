-- M1 T1.6: fuzzy instrument search (trigram similarity on symbol and name).
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS instruments_symbol_trgm ON instruments USING gin (upper(symbol) gin_trgm_ops);
CREATE INDEX IF NOT EXISTS instruments_name_trgm ON instruments USING gin (upper(name) gin_trgm_ops);
