import type { DayReview, DayStatus } from "./types";
import type { ReadyStep, TradeGap } from "./trading-day";

/** Texts of the trading day for the plan and the companion. Soft tone: no blame, no pressure, no signals. */
export const dayRu = {
  title: "Торговый день", open: "Открыть день", today: "Сегодня", prev: "Предыдущий день с планом", next: "Следующий день с планом", toPlan: "План в журнале", unset: "Не отмечен", at: "с {time}",
  status: { prep: "Подготовка", active: "В работе", paused: "Пауза", closed: "День закрыт" } satisfies Record<DayStatus, string>,
  move: { start: "Начать день", pause: "Пауза", resume: "Продолжить", close: "Закрыть день", reopen: "Вернуться к дню", saved: "Статус дня: {status}" },
  stages: { label: "Этапы дня", pre: "До сессии", intra: "Во время", post: "После" },
  ready: "Готово шагов: {n} из {all}", readyAll: "Подготовка завершена",
  steps: { news: "Новости", limits: "Баланс и лимиты", open: "Открытые позиции", focus: "Фокус и сетапы", checklist: "Чек-лист" } satisfies Record<ReadyStep, string>,
  check: "Проверено", checked: "Проверено",
  news: { none: "Важных событий на сегодня больше нет", unknown: "Календарь не загрузился, загляни в него сам", loading: "Загружаю календарь", all: "Весь календарь" },
  limits: { balance: "Баланс", left: "на день осталось {money}", noAccount: "Счетов пока нет", risk: "Риск на сделку", loss: "Убыток за день", trades: "Сделок за день", none: "не задан", edit: "Изменить в плане" },
  openNone: "Открытых позиций нет", noStop: "стоп не записан", stop: "стоп {price}", long: "покупка", short: "продажа",
  focus: { label: "Фокус дня", placeholder: "На чём держу внимание сегодня", setups: "Сетапы на сегодня", noSetups: "Стратегий пока нет. Их можно добавить в журнале.", full: "На день хватит {n} сетапов", bias: "Направления из плана", note: "Заметка из плана", lesson: "Вывод прошлого дня" },
  list: { add: "Новый пункт", placeholder: "Свой пункт", addBtn: "Добавить", edit: "Изменить пункт", save: "Сохранить", cancel: "Отмена", remove: "Удалить пункт", empty: "Пунктов нет. Добавь первый.", same: "Это тот же чек-лист, что и в плане журнала.", daily: "Каждый день", dailyOn: "Повторяется каждый день", dailyHint: "Пункт сам появится в новых днях. Отметка каждый день начинается заново.", dailyFull: "Уже {n} ежедневных правил. Сними одно, чтобы добавить новое." },
  intra: {
    check: "Проверить сделку", checkHint: "Сетап по плану, стоп и риск рядом с твоими лимитами", trades: "Сделок сегодня", loss: "Лимит убытка из плана", prop: "Дневной лимит счёта", streak: "Убытков подряд", noLimit: "Лимит не задан", used: "{used} из {max}", unknown: "нет данных о балансе", unknownR: "Закрытых сегодня сделок без результата в R: {n}. В лимит они не вошли, допиши результат в журнале.",
    calm: "Ты в пределах своего плана.", near: "До дневного лимита осталось немного: использовано {pct}%. Пауза поможет посмотреть спокойно.", over: "Дневной лимит из твоих правил использован полностью. Хорошее время закрыть день.",
    streakSay: "Убытков подряд: {n}. Можно сделать паузу или закрыть день, рынок никуда не денется.", cap: "Сделок столько, сколько ты запланировал: {n}. Можно закрывать день.", paused: "Сейчас пауза. Вернуться можно в любой момент.",
  },
  post: {
    trades: "Записи о сделках", none: "Сделок за день нет", full: "записано всё", missing: "Допиши: {what}", isOpen: "ещё открыта", toTrades: "К сделкам",
    gaps: { reason: "причина входа", stop: "стоп", risk: "риск", result: "результат", feeling: "эмоция или ошибка" } satisfies Record<TradeGap, string>,
    fact: "План и факт", plan: "По плану", done: "По факту", result: "Результат", list: "Чек-лист", followed: "План выполнен?", answers: { yes: "Да", partly: "Частично", no: "Нет" } satisfies Record<DayReview["followedPlan"], string>,
    lesson: "Вывод на следующий день", lessonPlaceholder: "Что взять с собой в следующий торговый день", closed: "День закрыт. Отдыхай.",
  },
  save: "Сохранить", saved: "Сохранено",
  failed: "Не удалось сохранить, ничего не изменилось. Попробуй ещё раз или открой план в журнале.", stale: "План изменился в другом месте. Показываю свежий, повтори ещё раз.", waiting: "Журнал ещё загружается, пока можно только смотреть. Попробуй чуть позже.", broken: "Запись плана на сегодня повреждена. Я её не меняю, открой план в журнале.",
  past: "Прошлый день. Изменить его можно в плане журнала.", noPlan: "Плана на этот день нет",
};
export const dayEn: typeof dayRu = {
  title: "Trading day", open: "Open the day", today: "Today", prev: "Previous day with a plan", next: "Next day with a plan", toPlan: "Plan in the journal", unset: "Not marked", at: "since {time}",
  status: { prep: "Preparation", active: "In progress", paused: "Paused", closed: "Day closed" },
  move: { start: "Start the day", pause: "Pause", resume: "Continue", close: "Close the day", reopen: "Back to the day", saved: "Day status: {status}" },
  stages: { label: "Stages of the day", pre: "Before", intra: "During", post: "After" },
  ready: "Steps ready: {n} of {all}", readyAll: "Preparation is complete",
  steps: { news: "News", limits: "Balance and limits", open: "Open positions", focus: "Focus and setups", checklist: "Checklist" },
  check: "Checked", checked: "Checked",
  news: { none: "No more key events today", unknown: "The calendar did not load, take a look at it yourself", loading: "Loading the calendar", all: "Full calendar" },
  limits: { balance: "Balance", left: "{money} left for the day", noAccount: "No accounts yet", risk: "Risk per trade", loss: "Loss per day", trades: "Trades per day", none: "not set", edit: "Change in the plan" },
  openNone: "No open positions", noStop: "no stop recorded", stop: "stop {price}", long: "buy", short: "sell",
  focus: { label: "Focus of the day", placeholder: "What I keep my attention on today", setups: "Setups for today", noSetups: "No strategies yet. You can add them in the journal.", full: "{n} setups are enough for a day", bias: "Directions from the plan", note: "Note from the plan", lesson: "Conclusion of the last day" },
  list: { add: "New item", placeholder: "Your own item", addBtn: "Add", edit: "Edit the item", save: "Save", cancel: "Cancel", remove: "Delete the item", empty: "No items. Add the first one.", same: "This is the same checklist as in the journal plan.", daily: "Every day", dailyOn: "Repeats every day", dailyHint: "The item appears in new days by itself. Its tick starts anew each day.", dailyFull: "Already {n} daily rules. Take one off to add a new one." },
  intra: {
    check: "Check a trade", checkHint: "Setup from the plan, stop and risk next to your limits", trades: "Trades today", loss: "Loss limit of the plan", prop: "Daily limit of the account", streak: "Losses in a row", noLimit: "No limit set", used: "{used} of {max}", unknown: "the balance is unknown", unknownR: "Trades closed today without a result in R: {n}. The limit does not contain them, add the result in the journal.",
    calm: "You are within your plan.", near: "The daily limit is close: {pct}% is used. A pause helps to look calmly.", over: "The daily limit from your own rules is fully used. A good time to close the day.",
    streakSay: "Losses in a row: {n}. You can take a pause or close the day, the market is not going anywhere.", cap: "You have made as many trades as you planned: {n}. You can close the day.", paused: "It is a pause now. You can come back at any moment.",
  },
  post: {
    trades: "Trade records", none: "No trades on this day", full: "everything is written", missing: "Add: {what}", isOpen: "still open", toTrades: "To trades",
    gaps: { reason: "reason of the entry", stop: "stop", risk: "risk", result: "result", feeling: "emotion or mistake" },
    fact: "Plan and fact", plan: "Planned", done: "Done", result: "Result", list: "Checklist", followed: "Did you follow the plan?", answers: { yes: "Yes", partly: "Partly", no: "No" },
    lesson: "Conclusion for the next day", lessonPlaceholder: "What to take into the next trading day", closed: "The day is closed. Have a rest.",
  },
  save: "Save", saved: "Saved",
  failed: "Could not save, nothing was changed. Try again or open the plan in the journal.", stale: "The plan was changed elsewhere. Here is the fresh one, please repeat.", waiting: "The journal is still loading, you can only look for now. Try a bit later.", broken: "The record of today's plan is damaged. I do not change it, open the plan in the journal.",
  past: "A past day. You can change it in the journal plan.", noPlan: "There is no plan for this day",
};
export type DayMessages = typeof dayRu;
export const dayMessages = (lang: string): DayMessages => (lang === "ru" ? dayRu : dayEn);
