-- Phase 24: run once after Phase 23 in phpMyAdmin or the XAMPP MySQL console.
-- Removes the legacy full-name field and tracks whether an invited guest attended.
USE chms_db;

ALTER TABLE invite_registrations
  DROP INDEX idx_invite_registrations_name,
  DROP COLUMN name;

ALTER TABLE invite_registration_history
  ADD COLUMN attendance_status ENUM('pending', 'attended', 'did_not_attend')
    NOT NULL DEFAULT 'pending' AFTER activity_date;
