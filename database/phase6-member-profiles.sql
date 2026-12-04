-- Phase 6: run this once in phpMyAdmin or the XAMPP MySQL console.
-- Adds profile and follow-up details to existing People records.
USE chms_db;

ALTER TABLE members
  ADD COLUMN preferred_name VARCHAR(80) NULL AFTER last_name,
  ADD COLUMN birth_date DATE NULL AFTER phone,
  ADD COLUMN address VARCHAR(1000) NULL AFTER birth_date,
  ADD COLUMN emergency_contact_name VARCHAR(160) NULL AFTER address,
  ADD COLUMN emergency_contact_relationship VARCHAR(80) NULL AFTER emergency_contact_name,
  ADD COLUMN emergency_contact_phone VARCHAR(32) NULL AFTER emergency_contact_relationship,
  ADD COLUMN staff_notes TEXT NULL AFTER emergency_contact_phone,
  ADD COLUMN first_visit_date DATE NULL AFTER staff_notes,
  ADD COLUMN member_since_date DATE NULL AFTER first_visit_date,
  ADD COLUMN baptism_date DATE NULL AFTER member_since_date,
  ADD COLUMN invited_by_member_id INT UNSIGNED NULL AFTER baptism_date,
  ADD KEY idx_members_invited_by (invited_by_member_id),
  ADD CONSTRAINT fk_members_invited_by
    FOREIGN KEY (invited_by_member_id) REFERENCES members (id) ON DELETE SET NULL;
