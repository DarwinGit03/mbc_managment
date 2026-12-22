-- Phase 42: run once after Phase 41 in phpMyAdmin or the XAMPP MySQL console.
-- Stores gathering registrations imported for existing or newly enrolled members.
USE chms_db;

CREATE TABLE IF NOT EXISTS member_event_registrations (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  member_id INT UNSIGNED NOT NULL,
  event_id INT UNSIGNED NOT NULL,
  created_by_user_id INT UNSIGNED NULL,
  created_by_name VARCHAR(160) NOT NULL DEFAULT 'System import',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_member_event_registrations_member_event (member_id, event_id),
  KEY idx_member_event_registrations_event (event_id, created_at),
  CONSTRAINT fk_member_event_registrations_member
    FOREIGN KEY (member_id) REFERENCES members (id) ON DELETE CASCADE,
  CONSTRAINT fk_member_event_registrations_event
    FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE,
  CONSTRAINT fk_member_event_registrations_user
    FOREIGN KEY (created_by_user_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
