/** Civil fields only: UTC is an arithmetic carrier, never an assertion about the user's timezone. */
export function parseCivilDateTime(value: string | null | undefined): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(value ?? "");
  if (!m) return null;
  const [y, month, day, hour, minute] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4] ?? 0), Number(m[5] ?? 0)];
  if (y < 1 || month < 1 || month > 12 || day < 1 || hour > 23 || minute > 59) return null;
  const date = new Date(0);
  date.setUTCFullYear(y, month - 1, day); date.setUTCHours(hour, minute, 0, 0);
  return date.getUTCFullYear() === y && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date : null;
}
const pad = (n: number) => String(n).padStart(2, "0");
export const civilDateKey = (d: Date) => `${String(d.getUTCFullYear()).padStart(4, "0")}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
export const civilDateTime = (d: Date) => `${civilDateKey(d)}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
export function validTimePart(raw: string, part: "h" | "m") {
  return /^\d{1,2}$/.test(raw) && Number(raw) <= (part === "h" ? 23 : 59);
}
