import { z } from "zod";

export const passwordSchema = z
  .string()
  .min(8, "must contain at least 8 characters.")
  .max(72, "must contain no more than 72 characters.")
  .regex(/[a-z]/, "must contain a lowercase letter.")
  .regex(/[A-Z]/, "must contain an uppercase letter.")
  .regex(/[0-9]/, "must contain a number.")
  .regex(/[^A-Za-z0-9]/, "must contain a special character.")
  .refine((password) => Buffer.byteLength(password, "utf8") <= 72, {
    message: "must be no more than 72 UTF-8 bytes.",
  });

export const emailSchema = z.string().trim().email().max(254);
