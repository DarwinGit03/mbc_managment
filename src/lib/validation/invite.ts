import { z } from "zod";
import { INVITE_STATUSES } from "@/lib/domain";

const optionalEmail = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? null : value),
  z.union([z.email().max(254), z.null()]).optional(),
);

export const inviteCreateSchema = z.object({
  eventId: z.number().int().positive(),
  guestName: z.string().trim().min(1).max(160),
  guestEmail: optionalEmail,
});

export const inviteUpdateSchema = z
  .object({
    guestName: z.string().trim().min(1).max(160).optional(),
    guestEmail: optionalEmail,
    status: z.enum(INVITE_STATUSES).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one field to update.",
  });

export const inviteListQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(INVITE_STATUSES).optional(),
});

export const guestRsvpSchema = z.object({
  status: z.enum(["accepted", "declined"]),
});
