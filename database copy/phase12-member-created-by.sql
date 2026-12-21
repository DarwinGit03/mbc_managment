-- Phase 12: run once after Phase 11 in phpMyAdmin or the XAMPP MySQL console.
-- Stores a snapshot of the signed-in staff member who created each new People record.
USE chms_db;

ALTER TABLE members
  ADD COLUMN IF NOT EXISTS created_by_user_id INT UNSIGNED NULL AFTER invited_by_member_id,
  ADD COLUMN IF NOT EXISTS created_by_name VARCHAR(160) NULL AFTER created_by_user_id,
  ADD KEY idx_members_created_by_user (created_by_user_id);
