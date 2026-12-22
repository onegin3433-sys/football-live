CREATE TABLE IF NOT EXISTS publications (
  publication_key TEXT PRIMARY KEY,
  local_date TEXT NOT NULL,
  slot TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('reserved','published','failed','unknown')),
  title TEXT,
  body TEXT,
  image_prompt TEXT,
  max_message_id TEXT,
  error TEXT,
  created_at TEXT NOT NULL,
  published_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_publications_date ON publications(local_date);
CREATE TABLE IF NOT EXISTS topic_history (
  topic_key TEXT PRIMARY KEY,
  used_at TEXT NOT NULL
);
\nCREATE TABLE IF NOT EXISTS settings (\n  setting_key TEXT PRIMARY KEY,\n  setting_value TEXT NOT NULL,\n  updated_at TEXT NOT NULL\n);\n