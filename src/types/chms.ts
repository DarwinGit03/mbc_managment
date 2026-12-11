import type { EventStatus, InviteStatus, MemberStatus, Role } from "@/lib/domain";

export type UserRole = Role;

export interface Member {
  id: number;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  profileImageUrl: string | null;
  status: MemberStatus;
  memberGroup: "youth" | "adult" | null;
  gender: "female" | "male" | "prefer_not_to_say" | null;
  churchPositionId: number | null;
  churchPosition: string | null;
  preferredName: string | null;
  birthDate: string | null;
  address: string | null;
  emergencyContactName: string | null;
  emergencyContactRelationship: string | null;
  emergencyContactPhone: string | null;
  staffNotes: string | null;
  memberSinceYear: number | null;
  savedDate: string | null;
  baptismDate: string | null;
  invitedByMemberId: number | null;
  invitedByName?: string | null;
  createdByName: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ChurchEvent {
  id: number;
  title: string;
  description: string | null;
  startsAt: Date;
  endsAt: Date | null;
  location: string | null;
  registrationUrl: string | null;
  status: EventStatus;
  isPublic: boolean;
  imageUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface EventInvite {
  id: number;
  eventId: number;
  memberId: number | null;
  guestName: string | null;
  guestEmail: string | null;
  status: InviteStatus;
  createdAt: Date;
  updatedAt: Date;
}
