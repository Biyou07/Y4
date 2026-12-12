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
