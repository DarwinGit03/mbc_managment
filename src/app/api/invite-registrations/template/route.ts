import * as XLSX from "xlsx";
import { requireSession } from "@/lib/server/session";

export async function GET() {
  const auth = await requireSession(undefined, "invite_registrations");
  if ("response" in auth) return auth.response;

  const workbook = XLSX.utils.book_new();
  const registrations = XLSX.utils.aoa_to_sheet([
    [
      "First name*",
      "Surname",
      "Invited by",
      "FB link/name",
      "Birthday",
      "Address",
      "Contact no",
      "Email",
      "Contact person",
      "Contact person contact no",
    ],
  ]);
  registrations["!cols"] = [
    { wch: 24 },
    { wch: 22 },
    { wch: 24 },
    { wch: 16 },
    { wch: 32 },
    { wch: 18 },
    { wch: 30 },
    { wch: 24 },
    { wch: 28 },
    { wch: 28 },
  ];
  XLSX.utils.book_append_sheet(workbook, registrations, "Invites");

  const instructions = XLSX.utils.aoa_to_sheet([
    ["Invite registration template"],
    ["First name is the only required field. Surname is optional."],
    ["Leave optional fields blank when information is unavailable."],
    ["Enter birthdays as YYYY-MM-DD (for example, 2000-01-15)."],
    ["Contact number fields must contain digits only."],
    ["Set contact number columns to Plain text in Google Sheets to preserve a leading zero."],
    ["Email must be a valid email address when provided."],
    ["Keep the header row unchanged. Add one invitee per row."],
    [
      "You can open this workbook in Google Sheets, then download it as Microsoft Excel (.xlsx) to upload.",
    ],
  ]);
  instructions["!cols"] = [{ wch: 100 }];
  XLSX.utils.book_append_sheet(workbook, instructions, "Instructions");

  const bytes = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
  return new Response(bytes, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="mbc-invite-registration-template.xlsx"',
      "Cache-Control": "private, no-store",
    },
  });
}
