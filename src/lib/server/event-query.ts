import type { EventStatus } from "@/lib/domain";

export function buildEventWhere(filters: { q?: string; status?: EventStatus }): {
  sql: string;
  values: string[];
} {
  const clauses: string[] = [];
  const values: string[] = [];
  if (filters.q) {
    clauses.push("(title LIKE ? OR description LIKE ? OR location LIKE ?)");
    const term = `%${filters.q}%`;
    values.push(term, term, term);
  }
  if (filters.status) {
    clauses.push("status = ?");
    values.push(filters.status);
  }
  return { sql: clauses.length ? `WHERE ${clauses.join(" AND ")}` : "", values };
}
