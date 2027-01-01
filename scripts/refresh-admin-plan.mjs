import { readFile, stat, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
const pending = new Set(["идёт", "дальше", "ждёт тебя", "отложено"]);
const datePattern = /^\d{2}\.\d{2}\.\d{4}$/;
export function parseCorporatePlan(text, sourceUpdated, captured) {
  const remaining = [], deferred = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith("|") || !line.endsWith("|")) continue;
    const cells = line.slice(1, -1).split("|").map(cell => cell.trim());
    if (cells.length >= 5 && pending.has(cells[2]) && datePattern.test(cells[3])) {
      const [area, title, status, date] = cells;
      remaining.push({ area, title, status, date });
    } else if (cells.length === 2 && /^T-\d+$/.test(cells[0])) {
      deferred.push({ id: cells[0], reason: cells[1] });
    }
  }
  if (!remaining.length) throw Error("No remaining stages found; existing snapshot was not changed");
  return { source: "AYRA CORE / PLAN.md", sourceUpdated, captured, remaining, deferred };
}
function date(value) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tbilisi", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(value);
  const get = key => parts.find(part => part.type === key)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}
async function main() {
  const [source, mode, ...extra] = process.argv.slice(2);
  if (!source || extra.length || (mode && mode !== "--write")) throw Error("Usage: node scripts/refresh-admin-plan.mjs <PLAN.md> [--write]");
  const snapshot = parseCorporatePlan(await readFile(source, "utf8"), date((await stat(source)).mtime), date(new Date()));
  if (mode === "--write") await writeFile(new URL("../content/admin/corporate-plan.json", import.meta.url), JSON.stringify(snapshot, null, 2) + "\n", "utf8");
  console.log(`${snapshot.remaining.length} remaining stages, ${snapshot.deferred.length} deferred cards; ${mode ? "snapshot written" : "dry run"}.`);
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) main().catch(error => { console.error(error instanceof Error ? error.message : "Plan refresh failed"); process.exitCode = 1; });
