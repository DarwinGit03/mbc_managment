-- Phase 21: run once after Phase 20 in phpMyAdmin or the XAMPP MySQL console.
-- Adds student enrollment, centers, and Sunday School attendance records.
USE chms_db;

CREATE TABLE IF NOT EXISTS sunday_school_centers (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_by_user_id INT UNSIGNED NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_sunday_school_centers_name (name),
  KEY idx_sunday_school_centers_active (is_active, name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sunday_school_students (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  first_name VARCHAR(100) NOT NULL,
  last_name VARCHAR(100) NOT NULL,
  birthday DATE NULL,
  center_id INT UNSIGNED NOT NULL,
  contact_person VARCHAR(160) NOT NULL,
  contact_number VARCHAR(40) NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_by_user_id INT UNSIGNED NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_sunday_school_students_center (center_id, is_active, last_name, first_name),
  CONSTRAINT fk_sunday_school_students_center FOREIGN KEY (center_id) REFERENCES sunday_school_centers (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sunday_school_sessions (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  service_date DATE NOT NULL,
  status ENUM('draft', 'finalized') NOT NULL DEFAULT 'finalized',
  created_by_user_id INT UNSIGNED NOT NULL,
  created_by_name VARCHAR(160) NOT NULL,
  finalized_at DATETIME(3) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_sunday_school_sessions_date (service_date),
  KEY idx_sunday_school_sessions_status_date (status, service_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sunday_school_attendance (
  session_id INT UNSIGNED NOT NULL,
  student_id INT UNSIGNED NOT NULL,
  marked_by_user_id INT UNSIGNED NOT NULL,
  marked_by_name VARCHAR(160) NOT NULL,
  PRIMARY KEY (session_id, student_id),
  KEY idx_sunday_school_attendance_student (student_id, session_id),
  CONSTRAINT fk_sunday_school_attendance_session FOREIGN KEY (session_id) REFERENCES sunday_school_sessions (id) ON DELETE CASCADE,
  CONSTRAINT fk_sunday_school_attendance_student FOREIGN KEY (student_id) REFERENCES sunday_school_students (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
