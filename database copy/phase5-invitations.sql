-- Phase 5: run this in phpMyAdmin or the XAMPP MySQL console.
USE chms_db;

CREATE TABLE IF NOT EXISTS event_invites (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  event_id INT UNSIGNED NOT NULL,
  guest_name VARCHAR(160) NOT NULL,
  guest_email VARCHAR(254) NULL,
  status ENUM('pending', 'accepted', 'declined', 'attended') NOT NULL DEFAULT 'pending',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_event_invite_email (event_id, guest_email),
  KEY idx_event_invites_event_status (event_id, status),
  CONSTRAINT fk_event_invites_event FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE
) ENGINE=InnoDB;

ALTER TABLE event_invites
  ADD COLUMN IF NOT EXISTS token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL;

UPDATE event_invites
SET token_hash = SHA2(CONCAT(id, UUID(), RAND()), 256)
WHERE token_hash IS NULL OR token_hash = '';

ALTER TABLE event_invites
  MODIFY COLUMN token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL;

ALTER TABLE event_invites
  ADD UNIQUE INDEX IF NOT EXISTS uq_event_invite_token_hash (token_hash);
