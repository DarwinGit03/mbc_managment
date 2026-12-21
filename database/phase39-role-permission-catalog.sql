-- Phase 39: run once after Phase 38 in phpMyAdmin or the XAMPP MySQL console.
-- Adds named access roles, a permission catalog, role grants, and user assignment.
USE chms_db;

CREATE TABLE IF NOT EXISTS access_roles (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  system_key VARCHAR(40) NULL,
  name VARCHAR(80) NOT NULL,
  description VARCHAR(500) NOT NULL DEFAULT '',
  base_role ENUM('admin', 'leader', 'member') NOT NULL,
  is_system TINYINT(1) NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_access_roles_system_key (system_key),
  UNIQUE KEY uq_access_roles_name (name),
  KEY idx_access_roles_active (is_active, base_role)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO access_roles (system_key, name, description, base_role, is_system)
VALUES
  ('admin', 'Administrator', 'Unrestricted system administration access.', 'admin', 1),
  ('leader', 'Leader', 'Staff access for church ministry leaders.', 'leader', 1),
  ('member', 'Member', 'Member access to gatherings and prayer support.', 'member', 1)
ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id);

ALTER TABLE users
  ADD COLUMN access_role_id INT UNSIGNED NULL AFTER role;

UPDATE users AS user_account
INNER JOIN access_roles AS access_role
  ON access_role.system_key = user_account.role
SET user_account.access_role_id = access_role.id;

ALTER TABLE users
  MODIFY COLUMN access_role_id INT UNSIGNED NOT NULL,
  ADD KEY idx_users_access_role (access_role_id),
  ADD CONSTRAINT fk_users_access_role
    FOREIGN KEY (access_role_id) REFERENCES access_roles (id) ON DELETE RESTRICT;

CREATE TABLE IF NOT EXISTS role_module_permissions (
  role_id INT UNSIGNED NOT NULL,
  module_key VARCHAR(40) NOT NULL,
  permission_key ENUM('view', 'create', 'update', 'delete') NOT NULL,
  is_allowed TINYINT(1) NOT NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (role_id, module_key, permission_key),
  CONSTRAINT fk_role_module_permissions_role
    FOREIGN KEY (role_id) REFERENCES access_roles (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO role_module_permissions (role_id, module_key, permission_key, is_allowed)
SELECT
  access_role.id,
  module_list.module_key,
  permission_list.permission_key,
  CASE
    WHEN access_role.base_role = 'admin' THEN 1
    WHEN permission_list.permission_key = 'view' AND access_role.base_role = 'leader'
      AND module_list.module_key <> 'accounts' THEN 1
    WHEN permission_list.permission_key = 'view' AND access_role.base_role = 'member'
      AND module_list.module_key IN ('events', 'prayers') THEN 1
    WHEN access_role.base_role = 'leader' AND permission_list.permission_key IN ('create', 'update')
      AND module_list.module_key <> 'accounts' THEN 1
    WHEN access_role.base_role = 'leader' AND permission_list.permission_key = 'delete'
      AND module_list.module_key IN ('sunday_school', 'invite_registrations', 'prayers') THEN 1
    WHEN access_role.base_role = 'member' AND permission_list.permission_key = 'create'
      AND module_list.module_key = 'prayers' THEN 1
    ELSE 0
  END
FROM access_roles AS access_role
CROSS JOIN (
  SELECT 'members' AS module_key
  UNION ALL SELECT 'attendance'
  UNION ALL SELECT 'sunday_school'
  UNION ALL SELECT 'ministries'
  UNION ALL SELECT 'events'
  UNION ALL SELECT 'invitations'
  UNION ALL SELECT 'invite_registrations'
  UNION ALL SELECT 'prayers'
  UNION ALL SELECT 'accounts'
) AS module_list
CROSS JOIN (
  SELECT 'view' AS permission_key
  UNION ALL SELECT 'create'
  UNION ALL SELECT 'update'
  UNION ALL SELECT 'delete'
) AS permission_list
WHERE access_role.is_system = 1
ON DUPLICATE KEY UPDATE is_allowed = VALUES(is_allowed);
