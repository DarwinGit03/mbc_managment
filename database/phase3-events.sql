-- Phase 3: run this in phpMyAdmin or the XAMPP MySQL console.
USE chms_db;

CREATE TABLE IF NOT EXISTS events (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  title VARCHAR(160) NOT NULL,
  description TEXT NULL,
  starts_at DATETIME(3) NOT NULL,
  ends_at DATETIME(3) NULL,
  location VARCHAR(200) NULL,
  status ENUM('draft', 'upcoming', 'ongoing', 'completed', 'cancelled') NOT NULL DEFAULT 'draft',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_events_status_start (status, starts_at),
  KEY idx_events_start (starts_at)
) ENGINE=InnoDB;
