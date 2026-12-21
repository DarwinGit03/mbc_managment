-- Phase 10: run after Phase 9 in phpMyAdmin or the XAMPP MySQL console.
-- Date saved is selected manually and remains blank until staff records it.
USE chms_db;

ALTER TABLE members
  ADD COLUMN IF NOT EXISTS saved_date DATE NULL AFTER member_since_date;
