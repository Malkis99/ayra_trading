import { Temporal } from "@js-temporal/polyfill";
import { parseCivilDateTime } from "@/lib/date-time-input";

/** Keep the established device timezone contract. The editor labels this zone explicitly. */
export const editorTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
export function editorTime(iso: string, zone = editorTimeZone()): string {
  try { return Temporal.Instant.from(iso).toZonedDateTimeISO(zone).toPlainDateTime().toString({ smallestUnit: "minute", roundingMode: "trunc" }); }
  catch { return ""; }
}
export type EditorInstant = { iso: string; error?: never } | { iso?: never; error: "invalidDate" | "ambiguousTime" | "nonexistentTime" };
/** No guessed DST gap/fold, and no loss of source seconds/offset when a minute field was not changed. */
export function editorInstant(value: string, original?: string, zone = editorTimeZone()): EditorInstant {
  if (!parseCivilDateTime(value) || !value.includes("T")) return { error: "invalidDate" };
  try {
    if (original && editorTime(original, zone) === value) return { iso: original };
    const civil = Temporal.PlainDateTime.from(value);
    const earlier = civil.toZonedDateTime(zone, { disambiguation: "earlier" });
    const later = civil.toZonedDateTime(zone, { disambiguation: "later" });
    if (!earlier.toPlainDateTime().equals(civil) || !later.toPlainDateTime().equals(civil)) return { error: "nonexistentTime" };
    if (earlier.epochMilliseconds !== later.epochMilliseconds) {
      if (!original || editorTime(original, zone).slice(0, 13) !== value.slice(0, 13)) return { error: "ambiguousTime" };
      const offset = Temporal.Instant.from(original).toZonedDateTimeISO(zone).offset;
      return { iso: (earlier.offset === offset ? earlier : later).toInstant().toString() };
    }
    return { iso: earlier.toInstant().toString() };
  } catch { return { error: "invalidDate" }; }
}
