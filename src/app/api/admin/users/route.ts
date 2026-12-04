import bcrypt from "bcryptjs";
import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/server/session";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";
import { userCreateSchema } from "@/lib/validation/user";
import { canSendMail, sendTemporaryLoginEmail } from "@/lib/server/email";

interface UserRow extends RowDataPacket {
  id: number;
  email: string | null;
  username: string;
  member_id: number | null;
  display_name: string;
  role: string;
  is_active: number;
  created_at: Date;
}
interface MemberOption extends RowDataPacket {
  id: number;
  first_name: string;
  last_name: string;
  email: string | null;
  linked_user_id: number | null;
}

export async function GET() {
  const auth = await requireSession(["admin"]);
  if ("response" in auth) return auth.response;
  try {
    const [[users], [members]] = await Promise.all([
      db.execute<UserRow[]>(
        "SELECT id, email, username, member_id, display_name, role, is_active, created_at FROM users ORDER BY created_at DESC LIMIT 500",
      ),
      db.execute<
        MemberOption[]
      >(`SELECT m.id, m.first_name, m.last_name, m.email, u.id AS linked_user_id
        FROM members m LEFT JOIN users u ON u.member_id = m.id
        ORDER BY m.first_name, m.last_name, m.id LIMIT 1000`),
    ]);
    return jsonOk({
      users: users.map((user) => ({
        id: user.id,
        email: user.email,
        username: user.username,
        memberId: user.member_id,
        displayName: user.display_name,
        role: user.role,
        isActive: Boolean(user.is_active),
        createdAt: user.created_at,
      })),
      members: members.map((member) => ({
        id: member.id,
        firstName: member.first_name,
        lastName: member.last_name,
        email: member.email,
        hasAccount: member.linked_user_id !== null,
      })),
    });
  } catch {
    return jsonError("internal_error", 500);
  }
}

export async function POST(request: Request) {
  const auth = await requireSession(["admin"]);
  if ("response" in auth) return auth.response;
  const parsed = await parseJson(request, userCreateSchema);
  if (!parsed.success) return parsed.response;
  try {
    const [members] = await db.execute<
      (RowDataPacket & { id: number; email: string | null; display_name: string })[]
    >(
      "SELECT id, email, CONCAT(first_name, ' ', last_name) AS display_name FROM members WHERE id = ? LIMIT 1",
      [parsed.data.memberId],
    );
    const member = members[0];
    if (!member) return jsonError("member_not_found", 404);
    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const [result] = await db.execute<ResultSetHeader>(
      "INSERT INTO users (email, username, member_id, display_name, password_hash, role) VALUES (?, ?, ?, ?, ?, ?)",
      [
        member.email,
        parsed.data.username.toLowerCase(),
        member.id,
        member.display_name,
        passwordHash,
        parsed.data.role,
      ],
    );
    let emailSent = false;
    let emailConfigured = canSendMail();
    if (emailConfigured && member.email) {
      try {
        emailSent = await sendTemporaryLoginEmail({
          to: member.email,
          name: member.display_name,
          username: parsed.data.username.toLowerCase(),
          password: parsed.data.password,
        });
      } catch {
        emailConfigured = false;
      }
    }
    return jsonOk(
      {
        user: {
          id: result.insertId,
          email: member.email,
          username: parsed.data.username.toLowerCase(),
          memberId: member.id,
          displayName: member.display_name,
          role: parsed.data.role,
          isActive: true,
        },
        emailSent,
        emailConfigured,
      },
      201,
    );
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "ER_DUP_ENTRY"
    )
      return jsonError("account_already_exists", 409);
    return jsonError("internal_error", 500);
  }
}
