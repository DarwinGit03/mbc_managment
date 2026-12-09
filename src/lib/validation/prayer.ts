import { z } from "zod";
import { uppercaseText } from "@/lib/text-format";

export const prayerCreateSchema = z.object({
  message: z.string().trim().min(3).max(3000),
  visibility: z.enum(["private", "public"]).default("private"),
});

export const publicPrayerCreateSchema = z.object({
  name: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? null : value),
    z.union([z.string().trim().max(160).transform(uppercaseText), z.null()]).optional(),
  ),
  message: z.string().trim().min(3).max(3000),
  visibility: z.enum(["private", "public"]).default("private"),
  website: z.string().max(300).optional().default(""),
});

export const prayerStatusSchema = z.object({
  status: z.enum(["new", "praying", "answered"]),
});

export const prayerListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  q: z.string().trim().max(120).default(""),
  bucket: z.enum(["active", "answered"]).default("active"),
});

export const publicPrayerCommentSchema = z.object({
  name: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? null : value),
    z.union([z.string().trim().max(120).transform(uppercaseText), z.null()]).optional(),
  ),
  message: z.string().trim().min(2).max(1200),
  website: z.string().max(300).optional().default(""),
});

export const prayerCommentRemovalSchema = z.object({
  id: z.number().int().positive(),
});
