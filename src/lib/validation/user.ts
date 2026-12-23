import { z } from "zod";
import { MODULE_KEYS } from "@/lib/server/module-access";
import { MODULE_ACTIONS } from "@/lib/server/module-access";
import { passwordSchema } from "@/lib/validation/password";

export const userCreateSchema = z.object({
  memberId: z.number().int().positive(),
  username: z
    .string()
    .trim()
    .min(3)
    .max(80)
    .regex(/^[A-Za-z0-9._-]+$/),
  accessRoleId: z.number().int().positive(),
  password: passwordSchema,
});

export const userUpdateSchema = z
  .object({
    displayName: z.string().trim().min(1).max(160).optional(),
    username: z
      .string()
      .trim()
      .min(3)
      .max(80)
      .regex(/^[A-Za-z0-9._-]+$/)
      .optional(),
    password: passwordSchema.optional(),
    accessRoleId: z.number().int().positive().optional(),
    isActive: z.boolean().optional(),
    moduleOverrides: z
      .array(
        z.object({
          moduleKey: z.enum(MODULE_KEYS),
          allowed: z.boolean().nullable(),
        }),
      )
      .max(MODULE_KEYS.length)
      .refine(
        (overrides) =>
          new Set(overrides.map((override) => override.moduleKey)).size === overrides.length,
        "Each module can only be set once.",
      )
      .optional(),
    moduleActionOverrides: z
      .array(
        z.object({
          moduleKey: z.enum(MODULE_KEYS),
          action: z.enum(MODULE_ACTIONS),
          allowed: z.boolean().nullable(),
        }),
      )
      .max(MODULE_KEYS.length * MODULE_ACTIONS.length)
      .refine(
        (overrides) =>
          new Set(overrides.map((override) => `${override.moduleKey}:${override.action}`)).size ===
          overrides.length,
        "Each module action can only be set once.",
      )
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one field to update.",
  });
