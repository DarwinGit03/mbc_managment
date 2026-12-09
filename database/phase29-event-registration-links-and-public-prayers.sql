-- Phase 29: run once after Phase 28 in phpMyAdmin or the XAMPP MySQL console.
-- Adds event registration links and makes opted-in public prayers visible immediately.
USE chms_db;

ALTER TABLE events
  ADD COLUMN registration_url VARCHAR(2048) NULL AFTER location;

ALTER TABLE prayer_requests
  DROP INDEX idx_prayer_public_feed,
  DROP COLUMN is_public_approved,
  ADD KEY idx_prayer_public_visibility_created (visibility, created_at);
