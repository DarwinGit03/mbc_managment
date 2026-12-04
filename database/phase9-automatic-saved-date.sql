-- Phase 9: run once after Phase 8 in phpMyAdmin or the XAMPP MySQL console.
-- Date saved is shown from members.created_at and is not separately editable.
USE chms_db;

ALTER TABLE members
  DROP COLUMN IF EXISTS saved_date;
