// @vitest-environment node
import { expect, it } from "vitest";
import { parseCorporatePlan } from "../../scripts/refresh-admin-plan.mjs";
it("copies remaining plan titles and statuses without private notes or completed work", () => {
  const raw = `| Управление | Готовая задача | готово | 29.12.2026 | история |
| Runtime | Проверка | идёт | 29.12.2026 | internal note |
| Trading | Синхронизация | отложено | 23.12.2026 | internal note |
| T-0001 | Отложенная миграция |`;
  const snapshot = parseCorporatePlan(raw,"2026-12-29","2027-01-01");
  expect(snapshot.remaining).toHaveLength(2);
  expect(snapshot.deferred).toEqual([{ id:"T-0001",reason:"Отложенная миграция" }]);
  expect(JSON.stringify(snapshot)).not.toMatch(/internal note|Готовая задача/);
  expect(() => parseCorporatePlan("missing", "2026-12-29", "2027-01-01")).toThrow();
});
