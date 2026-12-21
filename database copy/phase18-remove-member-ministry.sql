-- Phase 18: run once after Phase 17 in phpMyAdmin or the XAMPP MySQL console.
-- Ministries keep their designated leader, but member profiles no longer carry a ministry assignment.
USE chms_db;

ALTER TABLE members
  DROP FOREIGN KEY fk_members_ministry,
  DROP INDEX idx_members_ministry,
  DROP COLUMN ministry_id;
