CREATE TABLE IF NOT EXISTS samples (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  filename TEXT NOT NULL,
  label INTEGER NOT NULL CHECK(label >= 0 AND label <= 9),
  game TEXT NOT NULL,
  detail TEXT DEFAULT '',
  player_id TEXT NOT NULL,
  device TEXT DEFAULT 'unknown',
  split TEXT NOT NULL DEFAULT 'train_set1',
  stroke_width INTEGER DEFAULT 18,
  mean_intensity REAL DEFAULT 0,
  active_pct REAL DEFAULT 0,
  mnist_b64 TEXT NOT NULL,
  raw_b64 TEXT NOT NULL,
  created_at TEXT NOT NULL,
  ai_probs TEXT,        -- JSON array of the verifier's 10 class probabilities
  confidence REAL,       -- verifier probability for the current label (NULL = not checked)
  ai_top1 INTEGER,       -- verifier's top guess
  status TEXT NOT NULL DEFAULT 'accepted',  -- 'rejected' = verifier said no (or excluded in review); not in the dataset
  reviewed INTEGER NOT NULL DEFAULT 0,      -- 1 = a human decided in the admin review queue
  -- Provenance for dataset statistics (never changed after insert, except review_*):
  original_label INTEGER,        -- label the game asked for (label may be changed by a relabel)
  original_status TEXT,          -- verdict at play time: accepted | rejected (verifier P(original_label) >= 8%)
  original_confidence REAL,      -- verifier probability for original_label at play time
  review_action TEXT,            -- NULL (never reviewed) | keep | relabel  (last decision)
  reviewed_at TEXT               -- ISO time of the last review decision (NULL for decisions before 2026-12-11 ~10:00 UTC)
);

CREATE INDEX IF NOT EXISTS idx_samples_player ON samples(player_id);

CREATE TABLE IF NOT EXISTS scores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id TEXT NOT NULL,
  nickname TEXT NOT NULL,
  game TEXT NOT NULL,
  score INTEGER NOT NULL,
  metric TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_scores_game_player ON scores(game, player_id, score);

CREATE TABLE IF NOT EXISTS players (
  player_id TEXT PRIMARY KEY,
  nickname TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
-- Small summary tables kept up to date by triggers, so the game never has to scan samples/scores.
-- Triggers cover every write path (game saves, admin keep/relabel, re-scoring, merges).

-- Accepted samples per current label (10 rows). Used to pick which digit to ask for next.
CREATE TABLE IF NOT EXISTS label_counts (label INTEGER PRIMARY KEY, n INTEGER NOT NULL DEFAULT 0);
INSERT OR IGNORE INTO label_counts (label, n) VALUES (0,0),(1,0),(2,0),(3,0),(4,0),(5,0),(6,0),(7,0),(8,0),(9,0);
UPDATE label_counts SET n = (SELECT COUNT(*) FROM samples WHERE status = 'accepted' AND samples.label = label_counts.label);

CREATE TRIGGER IF NOT EXISTS trg_samples_count_ins AFTER INSERT ON samples WHEN NEW.status = 'accepted'
BEGIN
  UPDATE label_counts SET n = n + 1 WHERE label = NEW.label;
END;
CREATE TRIGGER IF NOT EXISTS trg_samples_count_del AFTER DELETE ON samples WHEN OLD.status = 'accepted'
BEGIN
  UPDATE label_counts SET n = n - 1 WHERE label = OLD.label;
END;
CREATE TRIGGER IF NOT EXISTS trg_samples_count_upd AFTER UPDATE OF label, status ON samples
-- Only when the sample enters/leaves the dataset or changes digit (a 'keep' on an accepted sample writes nothing).
WHEN (OLD.status = 'accepted') != (NEW.status = 'accepted') OR (NEW.status = 'accepted' AND OLD.label != NEW.label)
BEGIN
  UPDATE label_counts SET n = n - 1 WHERE OLD.status = 'accepted' AND label = OLD.label;
  UPDATE label_counts SET n = n + 1 WHERE NEW.status = 'accepted' AND label = NEW.label;
END;

-- Best score per (game, player). first_id = the score row that set it (ties: earliest first).
CREATE TABLE IF NOT EXISTS best_scores (
  game TEXT NOT NULL,
  player_id TEXT NOT NULL,
  nickname TEXT NOT NULL,
  score INTEGER NOT NULL,
  metric TEXT DEFAULT '',
  first_id INTEGER NOT NULL,
  PRIMARY KEY (game, player_id)
);
CREATE INDEX IF NOT EXISTS idx_best_scores_rank ON best_scores (game, score DESC, first_id);
INSERT OR IGNORE INTO best_scores (game, player_id, nickname, score, metric, first_id)
  SELECT s.game, s.player_id, s.nickname, s.score, s.metric, s.id FROM scores s
  WHERE s.id = (SELECT s2.id FROM scores s2 WHERE s2.game = s.game AND s2.player_id = s.player_id
                ORDER BY s2.score DESC, s2.id ASC LIMIT 1);

CREATE TRIGGER IF NOT EXISTS trg_scores_best AFTER INSERT ON scores
BEGIN
  INSERT INTO best_scores (game, player_id, nickname, score, metric, first_id)
  VALUES (NEW.game, NEW.player_id, NEW.nickname, NEW.score, NEW.metric, NEW.id)
  ON CONFLICT (game, player_id) DO UPDATE SET
    score = excluded.score, metric = excluded.metric, nickname = excluded.nickname, first_id = excluded.first_id
  WHERE excluded.score > best_scores.score;
END;
CREATE TRIGGER IF NOT EXISTS trg_scores_rename AFTER UPDATE OF nickname ON scores
BEGIN
  UPDATE best_scores SET nickname = NEW.nickname WHERE player_id = NEW.player_id AND nickname != NEW.nickname;
END;

-- Partial indexes: only rows waiting in a review queue (or relabelled) get an entry, so they cost
-- almost no writes, and queue pages read ~one page of rows instead of scanning + sorting the table.
-- The WHERE clauses must stay identical to the review-queue queries in src/worker.ts.
CREATE INDEX IF NOT EXISTS idx_queue_low ON samples(confidence, id)
  WHERE status = 'accepted' AND reviewed = 0 AND confidence < 0.5;
CREATE INDEX IF NOT EXISTS idx_queue_rejected ON samples(confidence DESC, id)
  WHERE status = 'rejected' AND reviewed = 0;
CREATE INDEX IF NOT EXISTS idx_relabelled ON samples(original_label, label)
  WHERE review_action = 'relabel';
