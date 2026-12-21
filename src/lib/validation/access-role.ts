import { z } from "zod";
import { MODULE_KEYS, PERMISSION_ACTIONS } from "@/lib/server/module-access";
import { uppercaseText } from "@/lib/text-format";

const rolePermissionSchema = z.object({
  moduleKey: z.enum(MODULE_KEYS),
  action: z.enum(PERMISSION_ACTIONS),
  allowed: z.boolean(),
});

export const roleCreateSchema = z.object({
  name: z.string().trim().min(2).max(80).transform(uppercaseText),
  description: z.string().trim().max(500).transform(uppercaseText).default(""),
  baseRole: z.enum(["leader", "member"]),
});

export const roleUpdateSchema = z
  .object({
    name: z.string().trim().min(2).max(80).transform(uppercaseText).optional(),
    description: z.string().trim().max(500).transform(uppercaseText).optional(),
    isActive: z.boolean().optional(),
    permissions: z
      .array(rolePermissionSchema)
      .max(MODULE_KEYS.length * PERMISSION_ACTIONS.length)
      .refine(
        (permissions) =>
          new Set(permissions.map(({ moduleKey, action }) => `${moduleKey}:${action}`)).size ===
          permissions.length,
        "Each permission can only be set once.",
      )
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one field to update.",
  });

export type RolePermissionInput = z.infer<typeof rolePermissionSchema>;
