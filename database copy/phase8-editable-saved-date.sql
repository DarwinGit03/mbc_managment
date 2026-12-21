-- Phase 8: run once after Phase 7 in phpMyAdmin or the XAMPP MySQL console.
-- Backfills the editable saved date from the existing automatic creation timestamp.
USE chms_db;

ALTER TABLE members
  ADD COLUMN IF NOT EXISTS saved_date DATE NULL AFTER created_at;

UPDATE members
SET saved_date = DATE(created_at)
WHERE saved_date IS NULL;

ALTER TABLE members
  MODIFY COLUMN saved_date DATE NOT NULL DEFAULT (CURRENT_DATE);
