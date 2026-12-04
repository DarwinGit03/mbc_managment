-- Phase 13: run once after Phase 12 in phpMyAdmin or the XAMPP MySQL console.
-- Attendance tracking begins when these tables are introduced; no sessions are backfilled.
USE chms_db;

CREATE TABLE IF NOT EXISTS attendance_sessions (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  meeting_type ENUM('prayer_meeting', 'sunday_service', 'gospel_hour') NOT NULL,
  service_date DATE NOT NULL,
  status ENUM('draft', 'finalized') NOT NULL DEFAULT 'draft',
  created_by_user_id INT UNSIGNED NOT NULL,
  created_by_name VARCHAR(160) NOT NULL,
  finalized_by_user_id INT UNSIGNED NULL,
  finalized_by_name VARCHAR(160) NULL,
  finalized_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_attendance_service_date (meeting_type, service_date),
  KEY idx_attendance_sessions_date (service_date, status),
  CONSTRAINT fk_attendance_created_by FOREIGN KEY (created_by_user_id) REFERENCES users (id),
  CONSTRAINT fk_attendance_finalized_by FOREIGN KEY (finalized_by_user_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS attendance_present (
  session_id INT UNSIGNED NOT NULL,
  member_id INT UNSIGNED NOT NULL,
  marked_by_user_id INT UNSIGNED NOT NULL,
  marked_by_name VARCHAR(160) NOT NULL,
  marked_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (session_id, member_id),
  KEY idx_attendance_present_member (member_id, session_id),
  CONSTRAINT fk_attendance_present_session FOREIGN KEY (session_id) REFERENCES attendance_sessions (id) ON DELETE CASCADE,
  CONSTRAINT fk_attendance_present_member FOREIGN KEY (member_id) REFERENCES members (id) ON DELETE CASCADE,
  CONSTRAINT fk_attendance_present_user FOREIGN KEY (marked_by_user_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS member_followups (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  member_id INT UNSIGNED NOT NULL,
  action_note TEXT NOT NULL,
  next_follow_up_date DATE NULL,
  created_by_user_id INT UNSIGNED NOT NULL,
  created_by_name VARCHAR(160) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_member_followups_history (member_id, created_at, id),
  KEY idx_member_followups_next_date (next_follow_up_date),
  CONSTRAINT fk_member_followups_member FOREIGN KEY (member_id) REFERENCES members (id) ON DELETE CASCADE,
  CONSTRAINT fk_member_followups_user FOREIGN KEY (created_by_user_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
