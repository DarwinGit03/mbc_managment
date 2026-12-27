-- Phase 46: store sermon topic types as database-managed Storage options.
-- Run once after Phase 45 in phpMyAdmin or the XAMPP MySQL console.
USE chms_db;

ALTER TABLE storage_collections
  MODIFY COLUMN collection_type ENUM('folder', 'series', 'sermon_type') NOT NULL;

INSERT INTO storage_collections (collection_type, name)
VALUES
  ('sermon_type', 'Prayer Meeting'),
  ('sermon_type', 'Sunday Service'),
  ('sermon_type', 'Gospel Hour')
ON DUPLICATE KEY UPDATE name = VALUES(name);

ALTER TABLE storage_items
  ADD COLUMN sermon_type_id INT UNSIGNED NULL AFTER sermon_type,
  ADD KEY idx_storage_items_sermon_type (sermon_type_id),
  ADD CONSTRAINT fk_storage_items_sermon_type
    FOREIGN KEY (sermon_type_id) REFERENCES storage_collections (id) ON DELETE SET NULL;

UPDATE storage_items AS item
INNER JOIN storage_collections AS sermon_type
  ON sermon_type.collection_type = 'sermon_type'
 AND sermon_type.name = CASE item.sermon_type
   WHEN 'prayer_meeting' THEN 'Prayer Meeting'
   WHEN 'sunday_service' THEN 'Sunday Service'
   WHEN 'gospel_hour' THEN 'Gospel Hour'
   ELSE ''
 END
SET item.sermon_type_id = sermon_type.id
WHERE item.item_type = 'sermon_topic'
  AND item.sermon_type IS NOT NULL;
