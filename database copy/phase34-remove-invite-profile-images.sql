-- Phase 34: run after Phase 33 in phpMyAdmin or the XAMPP MySQL console.
-- Removes invite profile image references when Phase 33 has been applied.
USE chms_db;

SET @invite_photo_column_exists := (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'invite_registrations'
    AND COLUMN_NAME = 'profile_image_key'
);

SET @invite_photo_drop_sql := IF(
  @invite_photo_column_exists > 0,
  'ALTER TABLE invite_registrations DROP COLUMN profile_image_key',
  'SELECT 1'
);

PREPARE invite_photo_drop_statement FROM @invite_photo_drop_sql;
EXECUTE invite_photo_drop_statement;
DEALLOCATE PREPARE invite_photo_drop_statement;
