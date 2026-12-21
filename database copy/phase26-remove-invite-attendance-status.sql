-- Phase 26: run once after Phase 25 in phpMyAdmin or the XAMPP MySQL console.
-- Invite history records invitations and follow-ups; it does not store attendance.
USE chms_db;

ALTER TABLE invite_registration_history
  DROP COLUMN attendance_status;
