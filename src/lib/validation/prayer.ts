import { z } from "zod";

export const prayerCreateSchema = z.object({
  message: z.string().trim().min(3).max(3000),
});

export const prayerStatusSchema = z.object({
  status: z.enum(["new", "praying", "answered"]),
});
