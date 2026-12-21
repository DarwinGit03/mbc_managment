import { z } from "zod";
import { emailSchema, passwordSchema } from "@/lib/validation/password";

export const passwordRecoveryRequestSchema = z.object({ email: emailSchema });

export const passwordRecoveryCodeSchema = z.object({
  email: emailSchema,
  code: z.string().regex(/^\d{6}$/),
});

export const passwordRecoveryResetSchema = passwordRecoveryCodeSchema.extend({
  password: passwordSchema,
});
