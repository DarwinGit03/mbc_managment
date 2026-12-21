-- Phase 28: run once after Phase 27 in phpMyAdmin or the XAMPP MySQL console.
-- Adds event poster paths and sharing options for prayer requests.
USE chms_db;

ALTER TABLE events
  ADD COLUMN image_path VARCHAR(255) NULL AFTER is_public;

ALTER TABLE prayer_requests
  ADD COLUMN visibility ENUM('private', 'public') NOT NULL DEFAULT 'private' AFTER message,
  ADD COLUMN is_public_approved TINYINT(1) NOT NULL DEFAULT 0 AFTER visibility,
  ADD KEY idx_prayer_public_feed (visibility, is_public_approved, created_at);
