-- Phase 33: run once after Phase 32 in phpMyAdmin or the XAMPP MySQL console.
-- Adds private profile image references for invite registrations.
USE chms_db;

ALTER TABLE invite_registrations
  ADD COLUMN profile_image_key VARCHAR(80) NULL AFTER contact_person_number;
