-- Partial indexes: only rows waiting in a review queue (or relabelled) get an entry, so they cost
-- almost no writes, and queue pages read ~one page of rows instead of scanning + sorting the table.
-- The WHERE clauses must stay identical to the review-queue queries in src/worker.ts.
CREATE INDEX IF NOT EXISTS idx_queue_low ON samples(confidence, id)
  WHERE status = 'accepted' AND reviewed = 0 AND confidence < 0.5;
CREATE INDEX IF NOT EXISTS idx_queue_rejected ON samples(confidence DESC, id)
  WHERE status = 'rejected' AND reviewed = 0;
CREATE INDEX IF NOT EXISTS idx_relabelled ON samples(original_label, label)
  WHERE review_action = 'relabel';
