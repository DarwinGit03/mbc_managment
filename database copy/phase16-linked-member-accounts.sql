-- Phase 16: run after Phase 15.
-- Adds username login and links each church login to one member profile.
USE chms_db;

ALTER TABLE users
  MODIFY COLUMN email VARCHAR(254) NULL,
  ADD COLUMN IF NOT EXISTS username VARCHAR(80) NULL AFTER email,
  ADD COLUMN IF NOT EXISTS member_id INT UNSIGNED NULL AFTER display_name;

UPDATE users SET username = CONCAT('user_', id) WHERE username IS NULL OR username = '';

ALTER TABLE users
  MODIFY COLUMN username VARCHAR(80) NOT NULL,
  ADD UNIQUE KEY uq_users_username (username),
  ADD UNIQUE KEY uq_users_member (member_id),
  ADD CONSTRAINT fk_users_member FOREIGN KEY (member_id) REFERENCES members (id) ON DELETE SET NULL;
