  -- Phase 22: run once after Phase 21 in phpMyAdmin or the XAMPP MySQL console.
  -- Stores invite registrations separately until staff review them.
  USE chms_db;

  CREATE TABLE IF NOT EXISTS invite_registrations (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    name VARCHAR(160) NOT NULL,
    invited_by VARCHAR(160) NULL,
    facebook_info VARCHAR(500) NULL,
    birthday DATE NULL,
    address VARCHAR(1000) NULL,
    contact_number VARCHAR(64) NULL,
    email VARCHAR(254) NULL,
    contact_person VARCHAR(160) NULL,
    contact_person_number VARCHAR(64) NULL,
    created_by_user_id INT UNSIGNED NOT NULL,
    created_by_name VARCHAR(160) NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    KEY idx_invite_registrations_created (created_at, id),
    KEY idx_invite_registrations_email (email),
    KEY idx_invite_registrations_name (name),
    CONSTRAINT fk_invite_registrations_user FOREIGN KEY (created_by_user_id)
      REFERENCES users (id) ON DELETE RESTRICT
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
