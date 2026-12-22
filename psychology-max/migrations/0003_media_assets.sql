CREATE TABLE IF NOT EXISTS media_assets (
  asset_key TEXT PRIMARY KEY,
  image BLOB NOT NULL,
  created_at TEXT NOT NULL
);
