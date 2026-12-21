-- Phase 15: run after Phase 14 in phpMyAdmin or the XAMPP MySQL console.
-- Optional demographic and ministry fields used by the staff dashboard.
USE chms_db;

ALTER TABLE members
  ADD COLUMN IF NOT EXISTS member_group ENUM('youth', 'adult') NULL AFTER status,
  ADD COLUMN IF NOT EXISTS gender ENUM('female', 'male', 'prefer_not_to_say') NULL AFTER member_group,
  ADD COLUMN IF NOT EXISTS church_position VARCHAR(120) NULL AFTER gender,
  ADD KEY idx_members_group_status (member_group, status);
