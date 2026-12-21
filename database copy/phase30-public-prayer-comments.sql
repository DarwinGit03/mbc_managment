-- Phase 30: run once after Phase 29 in phpMyAdmin or the XAMPP MySQL console.
-- Adds moderated comments for publicly shared prayer requests.
USE chms_db;

CREATE TABLE IF NOT EXISTS prayer_request_comments (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  prayer_request_id INT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NULL,
  display_name VARCHAR(120) NULL,
  message VARCHAR(1200) NOT NULL,
  status ENUM('pending', 'approved') NOT NULL DEFAULT 'pending',
  reviewed_by_user_id INT UNSIGNED NULL,
  reviewed_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_prayer_comments_moderation (status, created_at, id),
  KEY idx_prayer_comments_prayer (prayer_request_id, status, created_at),
  CONSTRAINT fk_prayer_comments_prayer
    FOREIGN KEY (prayer_request_id) REFERENCES prayer_requests (id) ON DELETE CASCADE,
  CONSTRAINT fk_prayer_comments_user
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_prayer_comments_reviewer
    FOREIGN KEY (reviewed_by_user_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
