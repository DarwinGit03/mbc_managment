-- Phase 23: run once after Phase 22 in phpMyAdmin or the XAMPP MySQL console.
-- Splits invitee names and adds an event and personal follow-up history timeline.
USE chms_db;

ALTER TABLE invite_registrations
  ADD COLUMN first_name VARCHAR(100) NULL AFTER name,
  ADD COLUMN surname VARCHAR(100) NULL AFTER first_name;

UPDATE invite_registrations
SET first_name = SUBSTRING_INDEX(TRIM(name), ' ', 1),
    surname = NULLIF(
      TRIM(SUBSTRING(TRIM(name), CHAR_LENGTH(SUBSTRING_INDEX(TRIM(name), ' ', 1)) + 1)),
      ''
    );

ALTER TABLE invite_registrations
  MODIFY COLUMN first_name VARCHAR(100) NOT NULL,
  MODIFY COLUMN contact_number VARCHAR(255) NULL,
  MODIFY COLUMN contact_person_number VARCHAR(255) NULL;

CREATE TABLE IF NOT EXISTS invite_registration_history (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  invite_registration_id INT UNSIGNED NOT NULL,
  activity_type ENUM('event_invitation', 'personal_follow_up') NOT NULL,
  event_id INT UNSIGNED NULL,
  activity_name VARCHAR(200) NOT NULL,
  activity_date DATE NULL,
  notes TEXT NULL,
  created_by_user_id INT UNSIGNED NOT NULL,
  created_by_name VARCHAR(160) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_invite_registration_history_person (invite_registration_id, created_at, id),
  KEY idx_invite_registration_history_event (event_id, activity_date),
  CONSTRAINT fk_invite_registration_history_person
    FOREIGN KEY (invite_registration_id) REFERENCES invite_registrations (id) ON DELETE CASCADE,
  CONSTRAINT fk_invite_registration_history_event
    FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE SET NULL,
  CONSTRAINT fk_invite_registration_history_user
    FOREIGN KEY (created_by_user_id) REFERENCES users (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
