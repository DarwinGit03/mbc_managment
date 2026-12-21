import { z } from "zod";
import { isIsoDate } from "@/lib/server/attendance";
import { uppercaseText } from "@/lib/text-format";

function optionalText(maximum: number) {
  return z
    .union([z.string(), z.null(), z.undefined()])
    .transform((value) => (typeof value === "string" ? value.trim() : ""))
    .pipe(z.string().max(maximum))
    .transform((value) => (value ? uppercaseText(value) : null));
}

function optionalPhone() {
  return z
    .union([z.string(), z.null(), z.undefined()])
    .transform((value) => (typeof value === "string" ? value.trim() : ""))
    .pipe(z.string().regex(/^\d*$/, "Numbers only."))
    .transform((value) => value || null);
}

export const inviteRegistrationSchema = z.object({
  firstName: z.string().trim().min(1, "Enter a first name.").max(100).transform(uppercaseText),
  surname: optionalText(100),
  invitedBy: optionalText(160),
  facebookInfo: z
    .union([z.string(), z.null(), z.undefined()])
    .transform((value) => (typeof value === "string" ? value.trim() : ""))
    .pipe(z.string().max(500))
    .transform((value) => {
      if (!value) return null;
      return /^https?:\/\//i.test(value) ? value : uppercaseText(value);
    }),
  birthday: z
    .union([z.string(), z.null(), z.undefined()])
    .transform((value) => value?.trim() || null)
    .refine((value) => value === null || /^\d{4}-\d{2}-\d{2}$/.test(value), {
      message: "Use YYYY-MM-DD for the birthday.",
    })
    .refine((value) => value === null || isIsoDate(value), "Enter a valid birthday."),
  address: optionalText(1000),
  contactNumber: optionalPhone(),
  email: z
    .union([z.string(), z.null(), z.undefined()])
    .transform((value) => (typeof value === "string" ? value.trim() : ""))
    .pipe(z.string().max(254))
    .transform((value) => value || null)
    .refine((value) => value === null || z.email().safeParse(value).success, {
      message: "Enter a valid email address.",
    }),
  contactPerson: optionalText(160),
  contactPersonNumber: optionalPhone(),
});

export const inviteRegistrationImportSchema = z
  .object({
    records: z.array(inviteRegistrationSchema).min(1).max(1000),
    eventId: z.number().int().positive(),
  })
  .superRefine(({ records }, context) => {
    const emails = new Set<string>();
    records.forEach((record, index) => {
      const email = record.email?.toLocaleLowerCase();
      if (!email) return;
      if (emails.has(email)) {
        context.addIssue({
          code: "custom",
          path: ["records", index, "email"],
          message: "Email is repeated in this file.",
        });
      }
      emails.add(email);
    });
  });

const activityFields = {
  activityType: z.enum(["event_invitation", "personal_follow_up", "discipleship"]),
  eventId: z.number().int().positive().nullable().optional(),
  discipleshipActivityId: z.number().int().positive().nullable().optional(),
  activityName: z
    .string()
    .trim()
    .max(200)
    .optional()
    .transform((value) => (value ? uppercaseText(value) : value)),
  activityDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine(isIsoDate, "Enter a valid activity date.")
    .nullable()
    .optional(),
  notes: z
    .string()
    .trim()
    .max(4000)
    .optional()
    .transform((value) => (value ? uppercaseText(value) : value)),
};

export const inviteActivitySchema = z.object(activityFields).superRefine((activity, context) => {
  if (activity.activityType === "event_invitation" && !activity.eventId) {
    context.addIssue({ code: "custom", path: ["eventId"], message: "Choose a gathering." });
  }
  if (activity.activityType === "personal_follow_up" && !activity.activityName?.trim()) {
    context.addIssue({
      code: "custom",
      path: ["activityName"],
      message: "Enter the follow-up activity, such as Bible study.",
    });
  }
  if (activity.activityType === "discipleship" && !activity.discipleshipActivityId) {
    context.addIssue({
      code: "custom",
      path: ["discipleshipActivityId"],
      message: "Choose a discipleship activity.",
    });
  }
});

export const manualInviteRegistrationSchema = inviteRegistrationSchema
  .extend(activityFields)
  .superRefine((record, context) => {
    if (record.activityType === "event_invitation" && !record.eventId) {
      context.addIssue({ code: "custom", path: ["eventId"], message: "Choose a gathering." });
    }
    if (record.activityType === "personal_follow_up" && !record.activityName?.trim()) {
      context.addIssue({
        code: "custom",
        path: ["activityName"],
        message: "Enter the follow-up activity, such as Bible study.",
      });
    }
    if (record.activityType === "discipleship" && !record.discipleshipActivityId) {
      context.addIssue({
        code: "custom",
        path: ["discipleshipActivityId"],
        message: "Choose a discipleship activity.",
      });
    }
  });

export type InviteRegistrationInput = z.infer<typeof inviteRegistrationSchema>;
