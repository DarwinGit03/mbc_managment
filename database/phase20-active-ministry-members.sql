-- Phase 20: run once after Phase 19 in phpMyAdmin or the XAMPP MySQL console.
-- Removes any roster entries for members who are not currently Active.
USE chms_db;

DELETE ministry_member
FROM ministry_members AS ministry_member
INNER JOIN members AS member ON member.id = ministry_member.member_id
WHERE member.status <> 'active';

UPDATE ministries AS ministry
INNER JOIN members AS leader ON leader.id = ministry.leader_member_id
SET ministry.leader_member_id = NULL
WHERE leader.status <> 'active';
