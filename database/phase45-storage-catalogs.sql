-- Phase 45: add video folders and sermon topic classifications to Storage.
-- Run once after Phase 44 in phpMyAdmin or the XAMPP MySQL console.
USE chms_db;

CREATE TABLE IF NOT EXISTS storage_collections (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  collection_type ENUM('folder', 'series') NOT NULL,
  name VARCHAR(120) NOT NULL,
  created_by_user_id INT UNSIGNED NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_storage_collections_type_name (collection_type, name),
  CONSTRAINT fk_storage_collections_created_by
    FOREIGN KEY (created_by_user_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE storage_items
  ADD COLUMN singers VARCHAR(500) NULL AFTER title,
  ADD COLUMN sermon_type ENUM('prayer_meeting', 'sunday_service', 'gospel_hour') NULL AFTER singers,
  ADD COLUMN folder_id INT UNSIGNED NULL AFTER sermon_type,
  ADD COLUMN series_id INT UNSIGNED NULL AFTER folder_id,
  ADD KEY idx_storage_items_folder (folder_id),
  ADD KEY idx_storage_items_series (series_id),
  ADD CONSTRAINT fk_storage_items_folder
    FOREIGN KEY (folder_id) REFERENCES storage_collections (id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_storage_items_series
    FOREIGN KEY (series_id) REFERENCES storage_collections (id) ON DELETE SET NULL;
