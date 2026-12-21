-- Phase 40: run once after Phase 39 in phpMyAdmin or the XAMPP MySQL console.
-- Stores only a password-hashed, short-lived recovery code for each account.
USE chms_db;

CREATE TABLE IF NOT EXISTS password_reset_codes (
  user_id INT UNSIGNED NOT NULL,
  code_hash VARCHAR(60) NOT NULL,
  attempt_count TINYINT UNSIGNED NOT NULL DEFAULT 0,
  expires_at DATETIME(3) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id),
  KEY idx_password_reset_expiry (expires_at),
  CONSTRAINT fk_password_reset_codes_user
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
