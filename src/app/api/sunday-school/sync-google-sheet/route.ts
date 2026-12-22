import * as XLSX from "xlsx";
import { jsonError, jsonOk } from "@/lib/server/http";
import { GoogleSheetsError, readGoogleSheetValues } from "@/lib/server/google-sheets";
import { hasModuleActionAccess } from "@/lib/server/module-access";
import { importSundaySchoolSpreadsheet } from "@/lib/server/sunday-school-import";
import { requireSession } from "@/lib/server/session";

const MAX_ROWS = 500;

export async function POST() {
  const auth = await requireSession(["admin", "leader"], "sunday_school");
  if ("response" in auth) return auth.response;
  for (const action of ["create", "update"] as const) {
    if (
      !hasModuleActionAccess(
        auth.user.role,
        auth.user.moduleOverrides,
        auth.user.moduleActionOverrides,
        "sunday_school",
        action,
      )
    ) {
      return jsonError("forbidden", 403);
    }
  }

  const spreadsheetId = process.env.SUNDAY_SCHOOL_GOOGLE_SPREADSHEET_ID?.trim();
  const range = process.env.SUNDAY_SCHOOL_GOOGLE_SHEET_RANGE?.trim() || "Form Responses 1!A:Z";
  if (
    !spreadsheetId ||
    !process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim() ||
    !process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.trim()
  ) {
    return jsonError("sunday_school_google_not_configured", 503);
  }

  try {
    const values = await readGoogleSheetValues(spreadsheetId, range);
    if (values.length < 2) return jsonOk({ imported: 0, updated: 0, skipped: 0 });
    if (values.length - 1 > MAX_ROWS) return jsonError("sunday_school_file_rows", 400);

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      workbook,
      XLSX.utils.aoa_to_sheet(values),
      "Google Form responses",
    );
    const csv = XLSX.write(workbook, { type: "buffer", bookType: "csv" });
    const result = await importSundaySchoolSpreadsheet(csv, auth.user.id, "upsert");
    if (!result.ok) return jsonError(result.error, result.status, result.details);
    return jsonOk({ imported: result.imported, updated: result.updated, skipped: result.skipped });
  } catch (error) {
    if (error instanceof GoogleSheetsError) {
      if (error.status === 404) return jsonError("sunday_school_google_sheet_not_found", 502);
      if (error.status === 403) return jsonError("sunday_school_google_access_denied", 502);
      if (error.status === 400) return jsonError("sunday_school_google_range_invalid", 502);
    }
    return jsonError("sunday_school_google_sync_failed", 502);
  }
}
