import type { Dictionary } from "@/lib/i18n/types";
import type { DashboardFinance } from "./dashboard-finance";

export const financeEn = {
  coverage: "Known: {known}/{total}", partial: "Partial · {known}/{total}",
  missing: "Missing {unit}: {count}/{total}. Only confirmed values are included; this is not the complete result.",
  mixed: "Select one currency/account; no FX conversion is available.",
  currency: "The account currency is missing. Configure the account first.",
  capital: "Select one account with a positive saved starting balance for simple return %.",
  invalid: "The financial total exceeds the supported numeric range.",
  accountSettings: "Configure accounts", noLosses: "No losing values · PF undefined", zeroOnly: "Only zero values · PF undefined",
  factorMoney: "PF basis: net P&L ({currency})", factorR: "PF basis: complete saved R", factorMissing: "PF needs a complete comparable sample",
  factorHelp: "PF uses gross positive / absolute gross negative results for the entire filtered sample: complete comparable net P&L first, otherwise complete saved R. Switching display units does not change this basis. No losses means an undefined denominator, not zero or 3+.",
  calendarScope: "Selected month ∩ filters above · closing dates", partialMark: "*",
};
export const financeRu: typeof financeEn = {
  coverage: "Известно: {known}/{total}", partial: "Частично · {known}/{total}",
  missing: "Нет {unit}: {count}/{total}. Учтены только подтверждённые значения; это не полный итог.",
  mixed: "Выберите одну валюту/счёт: конвертация валют не выполняется.",
  currency: "Не указана валюта счёта. Сначала настройте счёт.",
  capital: "Выберите один счёт с положительным сохранённым стартовым балансом для простой доходности %.",
  invalid: "Финансовый итог превышает допустимый числовой диапазон.",
  accountSettings: "Настроить счета", noLosses: "Убытков нет · не определён", zeroOnly: "Только нули · не определён",
  factorMoney: "База: деньги ({currency})", factorR: "База: сохранённый R", factorMissing: "Нужна полная сопоставимая выборка",
  factorHelp: "Профит-фактор — сумма положительных / модуль суммы отрицательных результатов всей выборки: сначала полный сопоставимый чистый денежный результат, иначе полный сохранённый R. Переключение единиц не меняет эту базу. Отсутствие убытков означает неопределённый знаменатель, а не ноль или 3+.",
  calendarScope: "Выбранный месяц ∩ фильтры выше · даты закрытия", partialMark: "*",
};

export function financeContext(view: DashboardFinance, dict: Dictionary) {
  const t = dict.journal.dashboardFinance;
  switch(view.reason) {
    case "no-trades": return dict.journal.dashboard2.noClosedTrades;
    case "mixed-currency": return t.mixed;
    case "missing-currency": return t.currency;
    case "percent-base": return t.capital;
    case "invalid-values": return t.invalid;
    case "missing-values": return t.missing.replace("{unit}",view.unit === "money" ? view.basis.currency || "$" : view.unit === "percent" ? "%" : "R").replace("{count}",String(view.missing)).replace("{total}",String(view.total));
    default: return t.coverage.replace("{known}",String(view.known)).replace("{total}",String(view.total));
  }
}
