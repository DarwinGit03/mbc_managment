-- Phase 25: run once after Phase 24 in phpMyAdmin or the XAMPP MySQL console.
-- Links an invite registration to its member record after conversion.
USE chms_db;

ALTER TABLE invite_registrations
  ADD COLUMN member_id INT UNSIGNED NULL AFTER contact_person_number,
  ADD UNIQUE KEY uq_invite_registrations_member (member_id),
  ADD CONSTRAINT fk_invite_registrations_member
    FOREIGN KEY (member_id) REFERENCES members (id) ON DELETE SET NULL;
