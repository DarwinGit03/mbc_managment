import type { RowDataPacket } from "mysql2";
import type { MemberStatus } from "@/lib/domain";
import { db } from "@/lib/db";
import type { Member } from "@/types/chms";

export interface MemberRow extends RowDataPacket {
  id: number;
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  profile_image_key?: string | null;
  status: MemberStatus;
  member_group: "youth" | "adult" | null;
  gender: "female" | "male" | "prefer_not_to_say" | null;
  church_position: string | null;
  church_position_id: number | null;
  preferred_name: string | null;
  birth_date: string | null;
  address: string | null;
  emergency_contact_name: string | null;
  emergency_contact_relationship: string | null;
  emergency_contact_phone: string | null;
  staff_notes: string | null;
  member_since_year: number | null;
  saved_date: string | null;
  baptism_date: string | null;
  invited_by_member_id: number | null;
  invited_by_name?: string | null;
  created_by_name: string | null;
  created_at: Date;
  updated_at: Date;
}

export function toMember(row: MemberRow): Member {
  return {
    id: row.id,
    firstName: row.first_name,
    lastName: row.last_name,
    email: row.email,
    phone: row.phone,
    profileImageUrl: row.profile_image_key ? `/api/members/${row.id}/photo` : null,
    status: row.status,
    memberGroup: row.member_group ?? null,
    gender: row.gender ?? null,
    churchPositionId: row.church_position_id ?? null,
    churchPosition: row.church_position ?? null,
    preferredName: row.preferred_name ?? null,
    birthDate: row.birth_date ?? null,
    address: row.address ?? null,
    emergencyContactName: row.emergency_contact_name ?? null,
    emergencyContactRelationship: row.emergency_contact_relationship ?? null,
    emergencyContactPhone: row.emergency_contact_phone ?? null,
    staffNotes: row.staff_notes ?? null,
    memberSinceYear: row.member_since_year === null ? null : Number(row.member_since_year),
    savedDate: row.saved_date ?? null,
    baptismDate: row.baptism_date ?? null,
    invitedByMemberId: row.invited_by_member_id ?? null,
    invitedByName: row.invited_by_name ?? null,
    createdByName: row.created_by_name ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function findMember(id: number): Promise<Member | null> {
  const [rows] = await db.execute<MemberRow[]>(
    `SELECT m.id, m.first_name, m.last_name, m.email, m.phone, m.profile_image_key, m.status,
            m.member_group, m.gender, p.name AS church_position,
            m.church_position_id,
            m.preferred_name,
            DATE_FORMAT(m.birth_date, '%Y-%m-%d') AS birth_date, m.address,
            m.emergency_contact_name, m.emergency_contact_relationship,
            m.emergency_contact_phone, m.staff_notes,
            CAST(m.member_since_date AS UNSIGNED) AS member_since_year,
            DATE_FORMAT(m.saved_date, '%Y-%m-%d') AS saved_date,
            DATE_FORMAT(m.baptism_date, '%Y-%m-%d') AS baptism_date,
            m.invited_by_member_id,
            CONCAT(i.first_name, ' ', i.last_name) AS invited_by_name,
            m.created_by_name,
            m.created_at, m.updated_at
     FROM members AS m
     LEFT JOIN members AS i ON i.id = m.invited_by_member_id AND i.deleted_at IS NULL
     LEFT JOIN church_positions AS p ON p.id = m.church_position_id
     WHERE m.id = ? AND m.deleted_at IS NULL
     LIMIT 1`,
    [id],
  );
  return rows[0] ? toMember(rows[0]) : null;
}

export function isDuplicateEmail(error: unknown): boolean {
  return (
    typeof error === "object" && error !== null && "code" in error && error.code === "ER_DUP_ENTRY"
  );
}
