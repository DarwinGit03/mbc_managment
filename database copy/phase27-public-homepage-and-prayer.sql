-- Phase 27: run once after Phase 26 in phpMyAdmin or the XAMPP MySQL console.
-- Publishes selected events on the public homepage and supports visitor prayer requests.
USE chms_db;

ALTER TABLE events
  ADD COLUMN is_public TINYINT(1) NOT NULL DEFAULT 0 AFTER status;

ALTER TABLE prayer_requests
  MODIFY COLUMN user_id INT UNSIGNED NULL,
  ADD COLUMN guest_name VARCHAR(160) NULL AFTER user_id;
