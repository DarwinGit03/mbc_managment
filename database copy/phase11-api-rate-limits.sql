-- Phase 11: run once after Phase 10 in phpMyAdmin or the XAMPP MySQL console.
-- Stores hashed rate-limit keys only; raw IP addresses and account identifiers are not stored.
USE chms_db;

CREATE TABLE IF NOT EXISTS api_rate_limits (
  bucket_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  window_started_at DATETIME NOT NULL,
  request_count INT UNSIGNED NOT NULL DEFAULT 0,
  expires_at DATETIME NOT NULL,
  PRIMARY KEY (bucket_hash),
  KEY idx_api_rate_limits_expires (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
