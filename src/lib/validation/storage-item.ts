import { z } from "zod";

const nullableText = (maximum: number) =>
  z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? null : value),
    z.union([z.string().trim().max(maximum), z.null()]).optional(),
  );

const nullableHttpsUrl = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? null : value),
  z
    .union([
      z
        .string()
        .trim()
        .max(2048)
        .url()
        .refine((value) => {
          try {
            const url = new URL(value);
            return url.protocol === "https:" && !url.username && !url.password;
          } catch {
            return false;
          }
        }, "Enter a valid HTTPS link."),
      z.null(),
    ])
    .optional(),
);

const nullableId = z.preprocess(
  (value) => {
    if (value === "" || value === null || value === undefined) return null;
    if (typeof value === "string" && /^[1-9]\d*$/.test(value)) return Number(value);
    return value;
  },
  z.union([z.number().int().positive(), z.null()]).optional(),
);

export const storageItemSchema = z.object({
  itemType: z.enum(["video", "sermon_topic"]),
  title: z.string().trim().min(1).max(200),
  singers: nullableText(500),
  sermonTypeId: nullableId,
  folderId: nullableId,
  seriesId: nullableId,
  description: nullableText(5000),
  speaker: nullableText(160),
  itemDate: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? null : value),
    z.union([z.iso.date(), z.null()]).optional(),
  ),
  externalUrl: nullableHttpsUrl,
});

export const storageItemUpdateSchema = z.object({
  title: z.string().trim().min(1).max(200),
  singers: nullableText(500),
  sermonTypeId: nullableId,
  folderId: nullableId,
  seriesId: nullableId,
  description: nullableText(5000),
  speaker: nullableText(160),
  itemDate: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? null : value),
    z.union([z.iso.date(), z.null()]).optional(),
  ),
  externalUrl: nullableHttpsUrl,
});

export const storageCollectionSchema = z.object({
  collectionType: z.enum(["folder", "series", "sermon_type"]),
  name: z.string().trim().min(1).max(120),
});
