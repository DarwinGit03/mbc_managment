import { z } from "zod";
import { EVENT_STATUSES } from "@/lib/domain";

const nullableText = (max: number) =>
  z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? null : value),
    z.union([z.string().trim().max(max), z.null()]).optional(),
  );

const nullableWebUrl = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? null : value),
  z
    .union([
      z
        .string()
        .trim()
        .max(2048)
        .url()
        .refine((value) => value.startsWith("https://") || value.startsWith("http://"), {
          message: "Enter a valid http or https registration link.",
        }),
      z.null(),
    ])
    .optional(),
);

export const eventCreateSchema = z
  .object({
    title: z.string().trim().min(1).max(160),
    description: nullableText(5000),
    startsAt: z.iso.datetime({ offset: true }),
    endsAt: z.union([z.iso.datetime({ offset: true }), z.null()]).optional(),
    location: nullableText(200),
    registrationUrl: nullableWebUrl,
    status: z.enum(EVENT_STATUSES).default("draft"),
    isPublic: z.boolean().default(false),
  })
  .refine((event) => !event.endsAt || new Date(event.endsAt) > new Date(event.startsAt), {
    path: ["endsAt"],
    message: "End time must be after start time.",
  });

export const eventUpdateSchema = z
  .object({
    title: z.string().trim().min(1).max(160).optional(),
    description: nullableText(5000),
    startsAt: z.iso.datetime({ offset: true }).optional(),
    endsAt: z.union([z.iso.datetime({ offset: true }), z.null()]).optional(),
    location: nullableText(200),
    registrationUrl: nullableWebUrl,
    status: z.enum(EVENT_STATUSES).optional(),
    isPublic: z.boolean().optional(),
  })
  .refine((event) => Object.keys(event).length > 0, {
    message: "Provide at least one field to update.",
  });

export const eventListQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(EVENT_STATUSES).optional(),
});
