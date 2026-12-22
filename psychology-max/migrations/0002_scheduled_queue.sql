-- Rebuild the publication ledger to track MAX's native scheduled queue.
CREATE TABLE IF NOT EXISTS publications_v2 (
  publication_key TEXT PRIMARY KEY,
  local_date TEXT NOT NULL,
  slot TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('reserved','scheduled','published','failed','unknown')),
  title TEXT,
  body TEXT,
  image_prompt TEXT,
  max_message_id TEXT,
  scheduled_at TEXT,
  error TEXT,
  created_at TEXT NOT NULL,
  published_at TEXT
);
INSERT OR IGNORE INTO publications_v2
  (publication_key, local_date, slot, status, title, body, image_prompt, max_message_id, error, created_at, published_at)
SELECT publication_key, local_date, slot, status, title, body, image_prompt, max_message_id, error, created_at, published_at
FROM publications;
DROP TABLE publications;
ALTER TABLE publications_v2 RENAME TO publications;
CREATE INDEX IF NOT EXISTS idx_publications_date ON publications(local_date);
