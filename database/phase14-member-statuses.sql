-- Phase 14: run once after Phase 13 in phpMyAdmin or the XAMPP MySQL console.
-- Replaces the old visitor status with the new member statuses.
USE chms_db;

ALTER TABLE members
  MODIFY COLUMN status ENUM('active', 'visitor', 'inactive', 'abroad', 'other') NOT NULL DEFAULT 'active';

UPDATE members SET status = 'other' WHERE status = 'visitor';

ALTER TABLE members
  MODIFY COLUMN status ENUM('active', 'inactive', 'abroad', 'other') NOT NULL DEFAULT 'active';
