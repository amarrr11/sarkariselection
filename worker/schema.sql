CREATE TABLE IF NOT EXISTS followers (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL,
  exam_id TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE,
  confirmed INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  reminded_for TEXT,
  UNIQUE (email, exam_id)
);
-- Counters for rate limits and the daily email cap. Keys are hashes, never raw addresses.
CREATE TABLE IF NOT EXISTS hits (
  key TEXT NOT NULL,
  bucket TEXT NOT NULL,
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (key, bucket)
);
