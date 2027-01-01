-- One row per batch makes retried writes atomic. The integer key supports
-- scanning a consistent export range while other runs are being saved.
CREATE TABLE session_batches (
  id INTEGER PRIMARY KEY,
  session_id TEXT NOT NULL,
  prototype TEXT NOT NULL,
  version TEXT NOT NULL,
  batch INTEGER NOT NULL,
  play_time_ms INTEGER NOT NULL,
  finished INTEGER NOT NULL CHECK (finished IN (0, 1)),
  events TEXT NOT NULL CHECK (json_valid(events)),
  UNIQUE (session_id, prototype, version, batch)
) STRICT;
