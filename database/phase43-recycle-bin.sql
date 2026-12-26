-- Phase 43: soft deletes and admin recycle bin.
-- Deleted records are retained for 30 days, then permanently purged on recycle-bin access.
USE chms_db;

ALTER TABLE members
  ADD COLUMN IF NOT EXISTS deleted_at DATETIME(3) NULL,
  ADD COLUMN IF NOT EXISTS deleted_by_user_id INT UNSIGNED NULL,
  ADD KEY idx_members_deleted_at (deleted_at),
  ADD CONSTRAINT fk_members_deleted_by
    FOREIGN KEY (deleted_by_user_id) REFERENCES users (id) ON DELETE SET NULL;

ALTER TABLE events
  ADD COLUMN IF NOT EXISTS deleted_at DATETIME(3) NULL,
  ADD COLUMN IF NOT EXISTS deleted_by_user_id INT UNSIGNED NULL,
  ADD KEY idx_events_deleted_at (deleted_at),
  ADD CONSTRAINT fk_events_deleted_by
    FOREIGN KEY (deleted_by_user_id) REFERENCES users (id) ON DELETE SET NULL;

ALTER TABLE invite_registrations
  ADD COLUMN IF NOT EXISTS deleted_at DATETIME(3) NULL,
  ADD COLUMN IF NOT EXISTS deleted_by_user_id INT UNSIGNED NULL,
  ADD KEY idx_invite_registrations_deleted_at (deleted_at),
  ADD CONSTRAINT fk_invite_registrations_deleted_by
    FOREIGN KEY (deleted_by_user_id) REFERENCES users (id) ON DELETE SET NULL;

ALTER TABLE invite_registration_history
  ADD COLUMN IF NOT EXISTS deleted_at DATETIME(3) NULL,
  ADD COLUMN IF NOT EXISTS deleted_by_user_id INT UNSIGNED NULL,
  ADD KEY idx_invite_history_deleted_at (deleted_at),
  ADD CONSTRAINT fk_invite_history_deleted_by
    FOREIGN KEY (deleted_by_user_id) REFERENCES users (id) ON DELETE SET NULL;

ALTER TABLE member_event_registrations
  ADD COLUMN IF NOT EXISTS deleted_at DATETIME(3) NULL,
  ADD COLUMN IF NOT EXISTS deleted_by_user_id INT UNSIGNED NULL,
  ADD KEY idx_member_event_registrations_deleted_at (deleted_at),
  ADD CONSTRAINT fk_member_event_registrations_deleted_by
    FOREIGN KEY (deleted_by_user_id) REFERENCES users (id) ON DELETE SET NULL;

ALTER TABLE prayer_requests
  ADD COLUMN IF NOT EXISTS deleted_at DATETIME(3) NULL,
  ADD COLUMN IF NOT EXISTS deleted_by_user_id INT UNSIGNED NULL,
  ADD KEY idx_prayer_requests_deleted_at (deleted_at),
  ADD CONSTRAINT fk_prayer_requests_deleted_by
    FOREIGN KEY (deleted_by_user_id) REFERENCES users (id) ON DELETE SET NULL;

ALTER TABLE ministries
  ADD COLUMN IF NOT EXISTS deleted_at DATETIME(3) NULL,
  ADD COLUMN IF NOT EXISTS deleted_by_user_id INT UNSIGNED NULL,
  ADD KEY idx_ministries_deleted_at (deleted_at),
  ADD CONSTRAINT fk_ministries_deleted_by
    FOREIGN KEY (deleted_by_user_id) REFERENCES users (id) ON DELETE SET NULL;

ALTER TABLE sunday_school_students
  ADD COLUMN IF NOT EXISTS deleted_at DATETIME(3) NULL,
  ADD COLUMN IF NOT EXISTS deleted_by_user_id INT UNSIGNED NULL,
  ADD KEY idx_sunday_school_students_deleted_at (deleted_at),
  ADD CONSTRAINT fk_sunday_school_students_deleted_by
    FOREIGN KEY (deleted_by_user_id) REFERENCES users (id) ON DELETE SET NULL;
