CREATE TABLE IF NOT EXISTS matches (event_id TEXT PRIMARY KEY, league TEXT NOT NULL, home_team TEXT, away_team TEXT, home_score INTEGER, away_score INTEGER, status TEXT, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS published_events (event_key TEXT PRIMARY KEY, event_id TEXT NOT NULL, event_type TEXT NOT NULL, message_id INTEGER, published_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_published_events_match ON published_events(event_id);
CREATE TABLE IF NOT EXISTS news_posts (news_key TEXT PRIMARY KEY, title TEXT NOT NULL, day_key TEXT NOT NULL, message_id INTEGER, published_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_news_posts_day ON news_posts(day_key);
CREATE TABLE IF NOT EXISTS prediction_posts (day_key TEXT PRIMARY KEY, selected_match TEXT NOT NULL, prediction TEXT NOT NULL, message_id INTEGER, status TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_prediction_posts_status ON prediction_posts(status);
