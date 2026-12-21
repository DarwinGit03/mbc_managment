-- Phase 36: run once after Phase 35 in phpMyAdmin or the XAMPP MySQL console.
-- Adds managed shepherding categories to member follow-up history.
USE chms_db;

CREATE TABLE IF NOT EXISTS member_shepherding_types (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL,
  created_by_user_id INT UNSIGNED NOT NULL,
  created_by_name VARCHAR(160) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_member_shepherding_types_name (name),
  CONSTRAINT fk_member_shepherding_types_user
    FOREIGN KEY (created_by_user_id) REFERENCES users (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE member_followups
  ADD COLUMN shepherding_type_id INT UNSIGNED NULL AFTER member_id,
  ADD COLUMN shepherding_type_name VARCHAR(120) NULL AFTER shepherding_type_id,
  ADD KEY idx_member_followups_shepherding_type (shepherding_type_id),
  ADD CONSTRAINT fk_member_followups_shepherding_type
    FOREIGN KEY (shepherding_type_id)
    REFERENCES member_shepherding_types (id) ON DELETE SET NULL;
