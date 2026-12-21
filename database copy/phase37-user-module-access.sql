-- Phase 37: run once after Phase 36 in phpMyAdmin or the XAMPP MySQL console.
-- Stores per-account module overrides; accounts without a row inherit role defaults.
USE chms_db;

CREATE TABLE IF NOT EXISTS user_module_permissions (
  user_id INT UNSIGNED NOT NULL,
  module_key VARCHAR(40) NOT NULL,
  is_allowed TINYINT(1) NOT NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id, module_key),
  CONSTRAINT fk_user_module_permissions_user
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
