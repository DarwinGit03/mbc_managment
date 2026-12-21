-- Phase 7: run once after Phase 6 in phpMyAdmin or the XAMPP MySQL console.
-- Keeps membership year precision, removes first visit, and reuses created_at for date saved.
USE chms_db;

ALTER TABLE members
  ADD COLUMN IF NOT EXISTS member_since_year YEAR NULL AFTER staff_notes;

UPDATE members
SET member_since_year = YEAR(member_since_date)
WHERE member_since_date IS NOT NULL;

ALTER TABLE members
  DROP COLUMN IF EXISTS first_visit_date,
  DROP COLUMN member_since_date,
  CHANGE COLUMN member_since_year member_since_date YEAR NULL AFTER staff_notes;
