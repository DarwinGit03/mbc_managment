-- Phase 31: run once after Phase 30 in phpMyAdmin or the XAMPP MySQL console.
-- Makes prayer comments visible immediately and removes comment review metadata.
USE chms_db;

ALTER TABLE prayer_request_comments
  DROP FOREIGN KEY fk_prayer_comments_reviewer,
  DROP INDEX idx_prayer_comments_moderation,
  DROP INDEX idx_prayer_comments_prayer,
  DROP COLUMN status,
  DROP COLUMN reviewed_by_user_id,
  DROP COLUMN reviewed_at,
  ADD KEY idx_prayer_comments_prayer (prayer_request_id, created_at, id);
