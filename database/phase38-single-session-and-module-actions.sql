-- Phase 38: run once after Phase 37 in phpMyAdmin or the XAMPP MySQL console.
-- Limits accounts to one active browser/device session and adds per-account write-action overrides.
USE chms_db;

DELETE FROM sessions;

ALTER TABLE sessions
  ADD UNIQUE KEY uq_sessions_one_per_user (user_id);

CREATE TABLE IF NOT EXISTS user_module_action_permissions (
  user_id INT UNSIGNED NOT NULL,
  module_key VARCHAR(40) NOT NULL,
  action_key ENUM('create', 'update', 'delete') NOT NULL,
  is_allowed TINYINT(1) NOT NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, module_key, action_key),
  CONSTRAINT fk_user_module_action_permissions_user
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
