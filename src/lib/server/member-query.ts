import type { MemberStatus } from "@/lib/domain";

export interface MemberFilters {
  q?: string;
  status?: MemberStatus;
}

export function buildMemberWhere(filters: MemberFilters): {
  sql: string;
  values: (string | MemberStatus)[];
} {
  const conditions: string[] = [];
  const values: (string | MemberStatus)[] = [];
  const search = filters.q?.trim();

  if (search) {
    conditions.push("(first_name LIKE ? OR last_name LIKE ? OR email LIKE ?)");
    const pattern = `%${search}%`;
    values.push(pattern, pattern, pattern);
  }

  if (filters.status) {
    conditions.push("status = ?");
    values.push(filters.status);
  }

  return {
    sql: conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "",
    values,
  };
}
