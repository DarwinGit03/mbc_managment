-- Phase 35: run once after Phase 34 in phpMyAdmin or the XAMPP MySQL console.
-- Adds a managed discipleship activity list and links invite history to it.
USE chms_db;

CREATE TABLE IF NOT EXISTS invite_discipleship_activities (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(200) NOT NULL,
  created_by_user_id INT UNSIGNED NOT NULL,
  created_by_name VARCHAR(160) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_invite_discipleship_activities_name (name),
  CONSTRAINT fk_invite_discipleship_activities_user
    FOREIGN KEY (created_by_user_id) REFERENCES users (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE invite_registration_history
  MODIFY COLUMN activity_type ENUM('event_invitation', 'personal_follow_up', 'discipleship') NOT NULL,
  ADD COLUMN discipleship_activity_id INT UNSIGNED NULL AFTER event_id,
  ADD KEY idx_invite_history_discipleship_activity (discipleship_activity_id),
  ADD CONSTRAINT fk_invite_history_discipleship_activity
    FOREIGN KEY (discipleship_activity_id)
    REFERENCES invite_discipleship_activities (id) ON DELETE SET NULL;
