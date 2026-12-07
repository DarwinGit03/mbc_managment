import { z } from "zod";
import { MEMBER_STATUSES } from "@/lib/domain";
import { uppercaseText } from "@/lib/text-format";

const optionalEmail = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? null : value),
  z.union([z.email().max(254), z.null()]).optional(),
);

const optionalPhone = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? null : value),
  z.union([z.string().trim().regex(/^\d+$/, "Numbers only."), z.null()]).optional(),
);

const optionalText = (max: number) =>
  z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? null : value),
    z.union([z.string().trim().max(max), z.null()]).optional(),
  );

const optionalName = (max: number) =>
  z.preprocess(
    (value) => (typeof value === "string" ? uppercaseText(value) : value),
    optionalText(max),
  );

const optionalDate = z.preprocess(
  (value) => (value === "" ? null : value),
  z.union([z.iso.date(), z.null()]).optional(),
);

const optionalInviterId = z.preprocess(
  (value) => (value === "" ? null : value),
  z.union([z.number().int().positive(), z.null()]).optional(),
);
const optionalCatalogId = z.preprocess(
  (value) => (value === "" ? null : value),
  z.union([z.number().int().positive(), z.null()]).optional(),
);

const optionalYear = z.preprocess(
  (value) => (value === "" ? null : value),
  z.union([z.number().int().min(1901).max(new Date().getFullYear()), z.null()]).optional(),
);

export const memberCreateSchema = z.object({
  firstName: z.string().trim().min(1).max(80).transform(uppercaseText),
  lastName: z.string().trim().min(1).max(80).transform(uppercaseText),
  email: optionalEmail,
  phone: optionalPhone,
  status: z.enum(MEMBER_STATUSES).default("active"),
  memberGroup: z.enum(["youth", "adult"]).nullable().optional(),
  gender: z.enum(["female", "male", "prefer_not_to_say"]).nullable().optional(),
  churchPositionId: optionalCatalogId,
  preferredName: optionalName(80),
  birthDate: optionalDate,
  address: optionalText(1000),
  emergencyContactName: optionalName(160),
  emergencyContactRelationship: optionalText(80),
  emergencyContactPhone: optionalPhone,
  staffNotes: optionalText(5000),
  memberSinceYear: optionalYear,
  savedDate: optionalDate,
  baptismDate: optionalDate,
  invitedByMemberId: optionalInviterId,
});

export const memberUpdateSchema = memberCreateSchema
  .partial()
  .refine((member) => Object.keys(member).length > 0, {
    message: "Provide at least one field to update.",
  });

export const memberListQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(MEMBER_STATUSES).optional(),
});

export type MemberCreateInput = z.infer<typeof memberCreateSchema>;
export type MemberUpdateInput = z.infer<typeof memberUpdateSchema>;
