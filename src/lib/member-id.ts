export function formatMemberId(id: number) {
  return String(id).padStart(5, "0");
}

export function parseMemberId(value: string): number | null {
  const match = /^(?:MBC[-\s]?)?(\d{1,5})$/i.exec(value.trim());
  if (!match) return null;
  const id = Number(match[1]);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}
