import * as XLSX from "xlsx";
import { jsonError, jsonOk } from "@/lib/server/http";
import { requireSession } from "@/lib/server/session";
import {
  inviteRegistrationSchema,
  type InviteRegistrationInput,
} from "@/lib/validation/invite-registration";

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const HEADERS: Record<string, keyof InviteRegistrationInput> = {
  firstname: "firstName",
  surname: "surname",
  lastname: "surname",
  invitedby: "invitedBy",
  fblinkname: "facebookInfo",
  facebooklinkname: "facebookInfo",
  birthday: "birthday",
  address: "address",
  contactno: "contactNumber",
  contactnumber: "contactNumber",
  email: "email",
  contactperson: "contactPerson",
  contactpersoncontactno: "contactPersonNumber",
  contactpersoncontactnumber: "contactPersonNumber",
  contactpersonphone: "contactPersonNumber",
  contactno2: "contactPersonNumber",
};

function normalizeHeader(value: unknown): string {
  return String(value ?? "")
    .toLocaleLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

function birthdayText(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (!parsed) return String(value);
    return `${String(parsed.y).padStart(4, "0")}-${String(parsed.m).padStart(2, "0")}-${String(parsed.d).padStart(2, "0")}`;
  }

  const text = cellText(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const slashDate = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  if (slashDate) {
    return `${slashDate[3]}-${slashDate[1].padStart(2, "0")}-${slashDate[2].padStart(2, "0")}`;
  }
  return text;
}

export async function POST(request: Request) {
  const auth = await requireSession(["admin", "leader"], "invite_registrations");
  if ("response" in auth) return auth.response;

  try {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return jsonError("invite_file_required", 400);
    if (file.size === 0 || file.size > MAX_FILE_SIZE) return jsonError("invite_file_size", 400);
    if (!/\.(xlsx|xls|csv)$/i.test(file.name)) return jsonError("invite_file_type", 400);

    const workbook = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: false });
    const sheetName = workbook.SheetNames[0];
    if (!sheetName) return jsonError("invite_file_empty", 400);

    const rows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[sheetName], {
      header: 1,
      defval: "",
      raw: true,
    });
    if (rows.length < 2) return jsonError("invite_file_empty", 400);

    const headers = rows[0].map(normalizeHeader);
    const firstNameIndex = headers.indexOf("firstname");
    if (firstNameIndex < 0) return jsonError("invite_name_header_missing", 400);

    const columns = new Map<keyof InviteRegistrationInput, number>();
    headers.forEach((header, index) => {
      const mapped = HEADERS[header];
      if (!mapped) return;
      if (mapped === "contactNumber" && columns.has(mapped)) {
        columns.set("contactPersonNumber", index);
        return;
      }
      columns.set(mapped, index);
    });

    const preview = [] as {
      rowNumber: number;
      record: InviteRegistrationInput | null;
      errors: string[];
    }[];
    rows.slice(1).forEach((cells, offset) => {
      if (cells.every((cell) => cellText(cell) === "")) return;
      const getValue = (key: keyof InviteRegistrationInput) => cells[columns.get(key) ?? -1];
      const candidate = {
        firstName: cellText(cells[firstNameIndex]),
        surname: cellText(getValue("surname")),
        invitedBy: cellText(getValue("invitedBy")),
        facebookInfo: cellText(getValue("facebookInfo")),
        birthday: birthdayText(getValue("birthday")),
        address: cellText(getValue("address")),
        contactNumber: cellText(getValue("contactNumber")),
        email: cellText(getValue("email")),
        contactPerson: cellText(getValue("contactPerson")),
        contactPersonNumber: cellText(getValue("contactPersonNumber")),
      };
      const parsed = inviteRegistrationSchema.safeParse(candidate);
      preview.push({
        rowNumber: offset + 2,
        record: parsed.success ? parsed.data : null,
        errors: parsed.success
          ? []
          : parsed.error.issues.map((issue) => {
              const field = issue.path[0] ? `${String(issue.path[0])}: ` : "";
              return `${field}${issue.message}`;
            }),
      });
    });

    if (!preview.length) return jsonError("invite_file_empty", 400);

    const seenEmails = new Set<string>();
    for (const row of preview) {
      const email = row.record?.email?.toLocaleLowerCase();
      if (!email) continue;
      if (seenEmails.has(email)) row.errors.push("Email is repeated in this file.");
      seenEmails.add(email);
    }

    return jsonOk({ rows: preview, total: preview.length });
  } catch {
    return jsonError("invite_file_unreadable", 400);
  }
}
