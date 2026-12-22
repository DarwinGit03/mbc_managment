-- Phase 41: run once after Phase 40 in phpMyAdmin or the XAMPP MySQL console.
-- Tracks invitee record edits so recently changed records appear first in the directory.
USE chms_db;

ALTER TABLE invite_registrations
  ADD COLUMN updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ON UPDATE CURRENT_TIMESTAMP(3)
    AFTER created_at;

CREATE INDEX idx_invite_registrations_updated
  ON invite_registrations (updated_at, id);
