CREATE TABLE IF NOT EXISTS matches (event_id TEXT PRIMARY KEY, league TEXT NOT NULL, home_team TEXT, away_team TEXT, home_score INTEGER, away_score INTEGER, status TEXT, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS published_events (event_key TEXT PRIMARY KEY, event_id TEXT NOT NULL, event_type TEXT NOT NULL, message_id INTEGER, published_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_published_events_match ON published_events(event_id);
CREATE TABLE IF NOT EXISTS news_posts (news_key TEXT PRIMARY KEY, title TEXT NOT NULL, day_key TEXT NOT NULL, message_id INTEGER, published_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_news_posts_day ON news_posts(day_key);
CREATE TABLE IF NOT EXISTS prediction_posts (day_key TEXT PRIMARY KEY, selected_match TEXT NOT NULL, prediction TEXT NOT NULL, message_id INTEGER, status TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_prediction_posts_status ON prediction_posts(status);

-- Cross-source editorial event clustering. One real-world event is tracked independently of RSS URLs.
CREATE TABLE IF NOT EXISTS news_event_clusters (
  event_key TEXT PRIMARY KEY,
  player_key TEXT NOT NULL,
  event_type TEXT NOT NULL,
  team_key TEXT NOT NULL,
  detail_key TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  published_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_news_event_clusters_lookup
ON news_event_clusters(player_key, event_type, team_key, detail_key, published_at);

-- Trace the exact RSS feed, article page and selected image for every news post.
CREATE TABLE IF NOT EXISTS news_source_audit (
  message_id INTEGER PRIMARY KEY,
  news_key TEXT NOT NULL,
  title TEXT NOT NULL,
  source_feed_url TEXT,
  article_url TEXT,
  image_url TEXT,
  published_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_news_source_audit_published
ON news_source_audit(published_at);
