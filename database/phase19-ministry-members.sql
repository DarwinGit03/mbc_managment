-- Phase 19: run once after Phase 18 in phpMyAdmin or the XAMPP MySQL console.
-- Stores ministry rosters as relational records so members can join multiple ministries.
USE chms_db;

CREATE TABLE IF NOT EXISTS ministry_members (
  ministry_id INT UNSIGNED NOT NULL,
  member_id INT UNSIGNED NOT NULL,
  added_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (ministry_id, member_id),
  KEY idx_ministry_members_member (member_id, ministry_id),
  CONSTRAINT fk_ministry_members_ministry FOREIGN KEY (ministry_id) REFERENCES ministries (id) ON DELETE CASCADE,
  CONSTRAINT fk_ministry_members_member FOREIGN KEY (member_id) REFERENCES members (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
