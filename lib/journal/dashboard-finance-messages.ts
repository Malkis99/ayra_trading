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
  capitalIssues: {
    missing:"This account has no saved starting capital. Open its starting-balance field in Accounts.",
    invalid:"Saved starting capital must be a finite positive number. Zero and negative balances are not a return denominator.",
    conflict:"The account starting balance and saved prop initial balance disagree. Review the saved fields; no base is chosen automatically.",
    phase:"The saved phase dates/base do not establish comparable capital for these trades. Select a covered period; the current balance cannot repair historical gaps.",
    "multiple-phases":"The selection crosses prop phases. Filter to one comparable phase; returns across reset bases are not combined.",
    "multiple-accounts":"Several trading accounts contribute to this selection. Select one account; their percentage returns are not added together.",
  },
  capitalShort:{missing:"Starting capital needed",invalid:"Invalid starting capital",conflict:"Capital bases disagree",phase:"Historical base unavailable","multiple-phases":"Several prop phases","multiple-accounts":"Select one account"},
  capitalSources:{account:"Saved account starting balance",prop:"Saved prop initial balance",archive:"Saved archived phase base"},
  formula:"Simple return = selected closed net P&L / saved starting capital × 100. Cash flows are not modelled; this is not time-weighted return.",
  invalidCapitalInput:"Enter a finite number; decimal commas and spaces are supported.",
  unknownOutcome:"Unconfirmed trade result", unknownOutcomeCount:"Unconfirmed results: {count}",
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
  capitalIssues: {
    missing:"У счёта нет сохранённой стартовой базы. Откройте поле стартового баланса в Счетах.",
    invalid:"Сохранённая стартовая база должна быть конечным положительным числом. Нулевой и отрицательный баланс не подходят для деления.",
    conflict:"Стартовый баланс счёта и сохранённая начальная база проп-счёта различаются. Проверьте поля: база не выбирается автоматически.",
    phase:"Сохранённые даты и база фаз не подтверждают сопоставимый капитал этих сделок. Выберите покрытый период: текущий баланс не восполняет исторические пропуски.",
    "multiple-phases":"Выборка пересекает фазы проп-счёта. Выберите одну сопоставимую фазу: проценты от сброшенных баз не объединяются.",
    "multiple-accounts":"В выборке участвует несколько торговых счетов. Выберите один: процентные доходности разных счетов не складываются.",
  },
  capitalShort:{missing:"Нужна стартовая база",invalid:"Некорректная база",conflict:"Базы различаются",phase:"Нет исторической базы","multiple-phases":"Выбрано несколько фаз","multiple-accounts":"Выберите один счёт"},
  capitalSources:{account:"Сохранённый стартовый баланс счёта",prop:"Сохранённая начальная база проп-счёта",archive:"Сохранённая база завершённой фазы"},
  formula:"Простая доходность = выбранный чистый результат закрытых сделок / сохранённая стартовая база × 100. Денежные потоки не моделируются; это не доходность, взвешенная по времени.",
  invalidCapitalInput:"Введите конечное число; десятичная запятая и пробелы поддерживаются.",
  unknownOutcome:"Результат не подтверждён", unknownOutcomeCount:"Неподтверждённые результаты: {count}",
};

export function financeContext(view: DashboardFinance, dict: Dictionary) {
  const t = dict.journal.dashboardFinance;
  switch(view.reason) {
    case "no-trades": return dict.journal.dashboard2.noClosedTrades;
    case "mixed-currency": return t.mixed;
    case "missing-currency": return t.currency;
    case "percent-base": return t.capitalIssues[view.basis.capitalIssue ?? "missing"];
    case "invalid-values": return t.invalid;
    case "missing-values": return t.missing.replace("{unit}",view.unit === "money" ? view.basis.currency || "$" : view.unit === "percent" ? "%" : "R").replace("{count}",String(view.missing)).replace("{total}",String(view.total));
    default: return t.coverage.replace("{known}",String(view.known)).replace("{total}",String(view.total));
  }
}
