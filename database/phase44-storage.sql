-- Phase 44: media library for Special Number videos and sermon topics.
-- Run once after Phase 43 in phpMyAdmin or the XAMPP MySQL console.
USE chms_db;

CREATE TABLE IF NOT EXISTS storage_items (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  item_type ENUM('video', 'sermon_topic') NOT NULL,
  title VARCHAR(200) NOT NULL,
  description TEXT NULL,
  speaker VARCHAR(160) NULL,
  item_date DATE NULL,
  external_url VARCHAR(2048) NULL,
  file_key VARCHAR(80) NULL,
  file_mime VARCHAR(80) NULL,
  file_size BIGINT UNSIGNED NULL,
  created_by_user_id INT UNSIGNED NULL,
  updated_by_user_id INT UNSIGNED NULL,
  deleted_at DATETIME(3) NULL,
  deleted_by_user_id INT UNSIGNED NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_storage_items_type_updated (item_type, deleted_at, updated_at),
  KEY idx_storage_items_deleted_at (deleted_at),
  CONSTRAINT fk_storage_items_created_by
    FOREIGN KEY (created_by_user_id) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_storage_items_updated_by
    FOREIGN KEY (updated_by_user_id) REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_storage_items_deleted_by
    FOREIGN KEY (deleted_by_user_id) REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO role_module_permissions (role_id, module_key, permission_key, is_allowed)
SELECT access_role.id, 'storage', permission_list.permission_key,
       CASE
         WHEN access_role.base_role = 'admin' THEN 1
         WHEN access_role.base_role = 'leader' THEN 1
         WHEN access_role.base_role = 'member' AND permission_list.permission_key = 'view' THEN 1
         ELSE 0
       END
FROM access_roles AS access_role
CROSS JOIN (
  SELECT 'view' AS permission_key
  UNION ALL SELECT 'create'
  UNION ALL SELECT 'update'
  UNION ALL SELECT 'delete'
) AS permission_list
WHERE access_role.is_system = 1
ON DUPLICATE KEY UPDATE is_allowed = VALUES(is_allowed);
