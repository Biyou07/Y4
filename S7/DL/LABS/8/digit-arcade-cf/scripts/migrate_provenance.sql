-- One-off migration (2026-12-11): add provenance columns and backfill them for existing rows.
ALTER TABLE samples ADD COLUMN original_label INTEGER;
ALTER TABLE samples ADD COLUMN original_status TEXT;
ALTER TABLE samples ADD COLUMN original_confidence REAL;
ALTER TABLE samples ADD COLUMN review_action TEXT;
ALTER TABLE samples ADD COLUMN reviewed_at TEXT;
-- The filename starts with the label asked at play time and is never renamed.
UPDATE samples SET original_label = CAST(substr(filename, 1, 1) AS INTEGER);
-- Play-time verdict: client rejects carry 'rejected|ai_X' in detail; the server also rejects below 8%.
UPDATE samples SET original_status = CASE
  WHEN id IN (458,770,771,1066,1637,1930,1971,2293,2297,2533,2536,2734,2876,2894,3010,3134,3137,3139,3144) THEN 'recovered'
  WHEN reviewed = 0 THEN status
  WHEN detail LIKE 'rejected|%' THEN 'rejected'
  ELSE 'accepted' END;
-- confidence was recomputed for the new label on relabel; read the original label's probability back from ai_probs.
UPDATE samples SET original_confidence = CASE WHEN ai_probs IS NULL THEN NULL
  ELSE json_extract(ai_probs, '$[' || original_label || ']') END;
UPDATE samples SET review_action = CASE WHEN label != original_label THEN 'relabel' ELSE 'keep' END WHERE reviewed = 1;
