import { z } from "zod";
import { apiErrorText, apiFieldLabel } from "@/lib/api-messages";

export function jsonOk<T>(data: T, status = 200): Response {
  return Response.json(data, { status });
}

export function jsonError(
  error: string,
  status: number,
  details?: { field: string; message: string }[],
): Response {
  const message = details?.length
    ? details
        .map(({ field, message: detail }) =>
          field ? `${apiFieldLabel(field)}: ${detail}` : detail,
        )
        .join(" ")
    : apiErrorText(
        error,
        "The request could not be completed. Please review your information and try again.",
      );
  return Response.json({ error, message, ...(details ? { details } : {}) }, { status });
}

function validationMessage(issue: z.core.$ZodIssue): string {
  if (issue.code === "invalid_type")
    return issue.input === undefined ? "is required." : "has an invalid value.";
  if (issue.code === "too_small") {
    if (issue.origin === "string")
      return `must contain at least ${issue.minimum} character${issue.minimum === 1 ? "" : "s"}.`;
    if (issue.origin === "array")
      return `must include at least ${issue.minimum} item${issue.minimum === 1 ? "" : "s"}.`;
    return `must be at least ${issue.minimum}.`;
  }
  if (issue.code === "too_big") {
    if (issue.origin === "string") return `must contain no more than ${issue.maximum} characters.`;
    return `must be no more than ${issue.maximum}.`;
  }
  if (issue.code === "invalid_format" && issue.format === "email")
    return "must be a valid email address.";
  if (issue.code === "custom") return issue.message;
  if (issue.code === "invalid_format") return "must use a valid format.";
  return "is invalid. Please review this value.";
}

export function jsonValidationError(error: z.ZodError, code = "invalid_request"): Response {
  return jsonError(
    code,
    400,
    error.issues.map((issue) => ({
      field: issue.path.join("."),
      message: validationMessage(issue),
    })),
  );
}

export async function parseJson<TSchema extends z.ZodType>(
  request: Request,
  schema: TSchema,
): Promise<{ success: true; data: z.infer<TSchema> } | { success: false; response: Response }> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return { success: false, response: jsonError("invalid_json", 400) };
  }

  const result = schema.safeParse(body);
  if (!result.success) {
    return { success: false, response: jsonValidationError(result.error) };
  }

  return { success: true, data: result.data };
}
