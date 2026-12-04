import { z } from "zod";
import { ROLES } from "@/lib/domain";

export const userCreateSchema = z.object({
  memberId: z.number().int().positive(),
  username: z
    .string()
    .trim()
    .min(3)
    .max(80)
    .regex(/^[A-Za-z0-9._-]+$/),
  role: z.enum(ROLES),
  password: z.string().min(12).max(72),
});

export const userUpdateSchema = z
  .object({
    displayName: z.string().trim().min(1).max(160).optional(),
    role: z.enum(ROLES).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one field to update.",
  });
