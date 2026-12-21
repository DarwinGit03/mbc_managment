-- Phase 17: run after Phase 16 in phpMyAdmin or the XAMPP MySQL console.
-- Provides searchable position and ministry lists. Phase 18 removes the temporary member ministry field;
-- Phase 19 adds a many-to-many roster table for ministry membership.
USE chms_db;

CREATE TABLE IF NOT EXISTS church_positions (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_church_positions_name (name),
  KEY idx_church_positions_active (is_active, name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ministries (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL,
  description VARCHAR(1000) NULL,
  leader_member_id INT UNSIGNED NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_ministries_name (name),
  KEY idx_ministries_leader (leader_member_id),
  KEY idx_ministries_active (is_active, name),
  CONSTRAINT fk_ministries_leader FOREIGN KEY (leader_member_id) REFERENCES members (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO church_positions (name)
SELECT DISTINCT TRIM(church_position)
FROM members
WHERE church_position IS NOT NULL AND TRIM(church_position) <> ''
ON DUPLICATE KEY UPDATE name = VALUES(name);

ALTER TABLE members
  ADD COLUMN IF NOT EXISTS church_position_id INT UNSIGNED NULL AFTER church_position,
  ADD COLUMN IF NOT EXISTS ministry_id INT UNSIGNED NULL AFTER church_position_id,
  ADD KEY idx_members_position (church_position_id),
  ADD KEY idx_members_ministry (ministry_id);

UPDATE members m
INNER JOIN church_positions p ON p.name = TRIM(m.church_position)
SET m.church_position_id = p.id
WHERE m.church_position IS NOT NULL AND m.church_position_id IS NULL;

ALTER TABLE members
  ADD CONSTRAINT fk_members_church_position FOREIGN KEY (church_position_id) REFERENCES church_positions (id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_members_ministry FOREIGN KEY (ministry_id) REFERENCES ministries (id) ON DELETE SET NULL;
