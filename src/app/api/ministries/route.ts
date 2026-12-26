import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/server/session";
import { jsonError, jsonOk, parseJson } from "@/lib/server/http";

const ministrySchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? null : value),
    z.union([z.string().trim().max(1000), z.null()]).optional(),
  ),
  leaderMemberId: z.number().int().positive().nullable().optional(),
  memberIds: z.array(z.number().int().positive()).max(1000).optional(),
});

export async function GET() {
  const auth = await requireSession(undefined, "ministries");
  if ("response" in auth) return auth.response;
  try {
    const [[ministries], [positions], [members], [membershipRows]] = await Promise.all([
      db.execute<
        (RowDataPacket & {
          id: number;
          name: string;
          description: string | null;
          leader_member_id: number | null;
          leader_name: string | null;
          is_active: number;
          member_count: number;
        })[]
      >(`SELECT ministry.id, ministry.name, ministry.description, ministry.leader_member_id, ministry.is_active,
        CONCAT(leader.first_name, ' ', leader.last_name) AS leader_name, COUNT(roster_member.id) AS member_count
        FROM ministries ministry LEFT JOIN members leader ON leader.id = ministry.leader_member_id AND leader.deleted_at IS NULL
        LEFT JOIN ministry_members mm ON mm.ministry_id = ministry.id
        LEFT JOIN members roster_member ON roster_member.id = mm.member_id AND roster_member.deleted_at IS NULL AND roster_member.status = 'active'
        WHERE ministry.deleted_at IS NULL
        GROUP BY ministry.id, ministry.name, ministry.description, ministry.leader_member_id, ministry.is_active, leader.first_name, leader.last_name
        ORDER BY ministry.updated_at DESC, ministry.created_at DESC, ministry.id DESC`),
      db.execute<(RowDataPacket & { id: number; name: string; is_active: number })[]>(
        "SELECT id, name, is_active FROM church_positions ORDER BY name",
      ),
      db.execute<(RowDataPacket & { id: number; first_name: string; last_name: string })[]>(
        "SELECT id, first_name, last_name FROM members WHERE deleted_at IS NULL AND status = 'active' ORDER BY first_name, last_name, id",
      ),
      db.execute<(RowDataPacket & { ministry_id: number; member_id: number })[]>(
        `SELECT mm.ministry_id, mm.member_id FROM ministry_members mm INNER JOIN members m ON m.id = mm.member_id WHERE m.deleted_at IS NULL AND m.status = 'active' ORDER BY mm.ministry_id, mm.member_id`,
      ),
    ]);
    const memberIdsByMinistry = new Map<number, number[]>();
    for (const row of membershipRows)
      memberIdsByMinistry.set(row.ministry_id, [
        ...(memberIdsByMinistry.get(row.ministry_id) ?? []),
        row.member_id,
      ]);
    return jsonOk({
      ministries: ministries.map((item) => ({
        id: item.id,
        name: item.name,
        description: item.description,
        leaderMemberId: item.leader_member_id,
        leaderName: item.leader_name,
        isActive: Boolean(item.is_active),
        memberCount: Number(item.member_count),
        memberIds: memberIdsByMinistry.get(item.id) ?? [],
      })),
      positions: positions.map((item) => ({
        id: item.id,
        name: item.name,
        isActive: Boolean(item.is_active),
      })),
      members: members.map((item) => ({
        id: item.id,
        firstName: item.first_name,
        lastName: item.last_name,
        name: `${item.first_name} ${item.last_name}`,
      })),
    });
  } catch {
    return jsonError("internal_error", 500);
  }
}

export async function POST(request: Request) {
  const auth = await requireSession(["admin", "leader"], "ministries", "create");
  if ("response" in auth) return auth.response;
  const parsed = await parseJson(request, ministrySchema);
  if (!parsed.success) return parsed.response;
  if (parsed.data.memberIds && new Set(parsed.data.memberIds).size !== parsed.data.memberIds.length)
    return jsonError("duplicate_members", 400);
  try {
    if (parsed.data.leaderMemberId) {
      const [leader] = await db.execute<(RowDataPacket & { id: number })[]>(
        "SELECT id FROM members WHERE id = ? AND deleted_at IS NULL AND status = 'active' LIMIT 1",
        [parsed.data.leaderMemberId],
      );
      if (!leader[0]) return jsonError("active_members_only", 400);
    }
    const memberIds = parsed.data.memberIds ?? [];
    if (memberIds.length) {
      const [existing] = await db.execute<(RowDataPacket & { id: number })[]>(
        `SELECT id FROM members WHERE deleted_at IS NULL AND status = 'active' AND id IN (${memberIds.map(() => "?").join(",")})`,
        memberIds,
      );
      if (existing.length !== memberIds.length) return jsonError("active_members_only", 400);
    }
    const connection = await db.getConnection();
    try {
      await connection.beginTransaction();
      const [result] = await connection.execute<ResultSetHeader>(
        "INSERT INTO ministries (name, description, leader_member_id) VALUES (?, ?, ?)",
        [parsed.data.name, parsed.data.description ?? null, parsed.data.leaderMemberId ?? null],
      );
      if (memberIds.length)
        await connection.execute(
          `INSERT INTO ministry_members (ministry_id, member_id) VALUES ${memberIds.map(() => "(?, ?)").join(", ")}`,
          memberIds.flatMap((memberId) => [result.insertId, memberId]),
        );
      await connection.commit();
      return jsonOk(
        {
          ministry: {
            id: result.insertId,
            name: parsed.data.name,
            description: parsed.data.description ?? null,
            leaderMemberId: parsed.data.leaderMemberId ?? null,
            memberCount: memberIds.length,
            memberIds,
            isActive: true,
          },
        },
        201,
      );
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "ER_DUP_ENTRY"
    )
      return jsonError("ministry_name_exists", 409);
    return jsonError("internal_error", 500);
  }
}
