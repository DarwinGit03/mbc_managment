-- Phase 32: run once after Phase 31 in phpMyAdmin or the XAMPP MySQL console.
-- Adds private profile image references for members and Sunday School students.
USE chms_db;

ALTER TABLE members
  ADD COLUMN profile_image_key VARCHAR(80) NULL AFTER phone;

ALTER TABLE sunday_school_students
  ADD COLUMN profile_image_key VARCHAR(80) NULL AFTER contact_number;
