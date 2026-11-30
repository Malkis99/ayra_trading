import { expect, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import type { Account, Trade } from "../../lib/journal/types";
import { calculateJournalAnalytics } from "../../lib/journal/stats";

/** Independent oracle for this fixed, fully quoted fixture (no escaped quotes or embedded newlines).
 * Deliberately does not use the import parser/normalizer whose persisted output we are checking.
 */
const rows = fs.readFileSync(path.join(process.cwd(), "lib/journal/import/__fixtures__/tradetrack.csv"), "utf8")
  .trim().split(/\r?\n/).slice(1).map(line => line.slice(1, -1).split('\",\"'));
const dateKey = (value: string) => { const [month, day, year] = value.split("/"); return `20${year}-${month.padStart(2,"0")}-${day.padStart(2,"0")}`; };
const numberOrMissing = (value: string) => value === "" ? null : Number(value);

export async function expectTradeTrackRecords(page: Page, hasR: boolean) {
  const journal = await page.evaluate(() => JSON.parse(localStorage.getItem("ayra_journal_v1")!) as { trades: Trade[]; accounts: Account[] });
  const trades = journal.trades.filter(trade => !trade.deletedAt);
  expect(rows).toHaveLength(29); expect(rows.every(row => row.length === 15)).toBe(true);
  expect(trades).toHaveLength(29);
  expect(new Set(trades.map(trade => trade.id)).size).toBe(29);
  expect(trades.every(trade => typeof trade.importKey === "string" && trade.importKey.length > 0)).toBe(true);
  expect(new Set(trades.map(trade => trade.importKey)).size).toBe(29);

  // Check all 29 source rows individually, not only totals which could hide offsetting errors.
  for (const [index, row] of rows.entries()) {
    const pnl = numberOrMissing(row[6]), sourceR = numberOrMissing(row[11]);
    const matches = trades.filter(trade => trade.instrument === row[3] && (trade.pnlMoney ?? null) === pnl);
    expect(matches, `fixture row ${index + 2}: ${row[3]} / ${row[6] || "open"}`).toHaveLength(1);
    const actual = matches[0];
    expect(actual.direction).toBe(row[4] === "BUY" ? "long" : "short");
    expect(actual.openedAt.slice(0,10)).toBe(dateKey(row[0]));
    expect(actual.status).toBe(pnl === null ? "open" : "closed");
    if (pnl === null) expect(actual.closedAt == null).toBe(true);
    else expect(actual.closedAt?.slice(0,10)).toBe(dateKey(row[1]));
    expect(actual.rMultiple ?? null).toBe(hasR ? sourceR : null); // unknown must never become 0
    expect(actual.riskPercent).toBe(Number(row[10]));
    expect(actual.fees ?? null).toBe(numberOrMissing(row[8])); // final P&L, no second commission deduction
  }
  const closed = trades.filter(trade => trade.status === "closed"), open = trades.filter(trade => trade.status === "open");
  expect(closed).toHaveLength(28); expect(open).toHaveLength(1);
  expect(open[0]).toMatchObject({ instrument:"UKOIL", direction:"long" });
  expect(open[0].pnlMoney == null).toBe(true); expect(open[0].rMultiple == null).toBe(true);
  expect(closed.filter(trade => typeof trade.rMultiple === "number" && Number.isFinite(trade.rMultiple))).toHaveLength(hasR ? 28 : 0);

  const analytics = calculateJournalAnalytics(trades, journal.accounts, { timeZone:"UTC" });
  expect(analytics.totalTrades).toBe(28); expect(analytics.knownRCount).toBe(hasR ? 28 : 0);
  expect(analytics.totalMoney).toBeCloseTo(10.54, 2);
  expect(analytics.winRate).toBeCloseTo(13/28, 8);
  expect(analytics.profitFactorMoney).not.toBeNull();
  if (hasR) {
    const sourceTotalR = rows.reduce((sum,row) => sum + (numberOrMissing(row[11]) ?? 0),0);
    expect(analytics.totalR).toBeCloseTo(sourceTotalR, 8); expect(analytics.profitFactorR).not.toBeNull();
    await expect(page.getByTestId("dashboard-value-result")).toHaveText(`${sourceTotalR > 0 ? "+" : ""}${sourceTotalR.toFixed(2)} R`);
  } else {
    expect(trades.every(trade => trade.rMultiple == null)).toBe(true);
    expect(analytics.expectancyR).toBeNull(); expect(analytics.profitFactorR).toBeNull();
    await expect(page.getByTestId("dashboard-value-result")).toHaveText("—");
  }
  return trades;
}
