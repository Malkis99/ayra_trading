import type { PatternKind } from "./insights";

/** Texts of «Week and patterns». What happened is told as it is: no forecast, no blame, no call to trade. */
export const insightRu = {
  title: "Неделя и закономерности", open: "Неделя", tabs: { label: "Что показать", week: "Неделя", patterns: "Закономерности" },
  thisWeek: "Эта неделя", prev: "Неделя раньше", next: "Неделя позже", empty: "На этой неделе закрытых сделок нет",
  closed: "Закрыто сделок", wins: "Прибыльных", entries: "Входов", before: "Неделей раньше", best: "Лучший день", worst: "Трудный день", unfilled: "Записей без деталей", unknown: "Без результата в R: {n}, в сумму они не вошли",
  planned: "Дней с планом", closedDays: "Дней закрыто", followed: "План выполнен: {yes}, частично: {partly}, нет: {no}",
  mistakes: "Что повторялось", mistakeRow: "сделок: {n}, вместе {r} R", noMistakes: "Ошибок в записях нет", lessons: "Выводы недели", noLessons: "Выводов пока нет. Их можно писать при закрытии дня.",
  goals: "Цели недели", tasks: "Задачи недели: {done} из {all}", summary: "Итог недели", toWeek: "Записать итог в план недели", toTrades: "К сделкам",
  from: "Последние {days} дней, сделок с результатом: {n}", unknownAll: "Ещё {n} без результата в R сюда не вошли.",
  few: "Пока мало сделок для сравнения. Нужно хотя бы по {min} с каждой стороны.", none: "Заметных отличий нет: результаты в группах близки друг к другу.",
  up: "Получается лучше", down: "Получается труднее", row: "В среднем {avg} R (сделок: {n}). Остальные: {rest} R (сделок: {restN}).", steady: "Держится устойчиво", early: "Пока предварительно",
  note: "Это только подсчёт прошлых сделок. Он ничего не обещает и может быть совпадением. Не является финансовой рекомендацией.",
  add: "В чек-лист на сегодня", added: "Добавлено в чек-лист дня", has: "Уже в чек-листе", hasDaily: "Повторяется каждый день", daily: "Сделать правилом на каждый день", dailyDone: "Теперь это правило каждый день",
  names: { session: "Сессия: {x}", weekday: "День недели: {x}", instrument: "Инструмент: {x}", strategy: "Стратегия: {x}", direction: "Сделки на покупку", mistake: "Ошибка: {x}", emotion: "Состояние: {x}", afterLosses: "Сделки после двух убытков подряд", late: "Четвёртая сделка за день и дальше", plan: "Дни, когда план выполнен" } satisfies Record<PatternKind, string>,
  /** What goes to the checklist for a harder side; no text: nothing to add. */
  rules: { session: "Помнить: сессия {x} даётся труднее", weekday: "Помнить: {x} даётся труднее", instrument: "Помнить: {x} даётся труднее", strategy: "Перепроверить условия: {x}", direction: "Перепроверить условия для покупки", mistake: "Без ошибки: {x}", emotion: "Проверить состояние: {x}", afterLosses: "После двух убытков подряд пауза", late: "Не больше трёх сделок сегодня", plan: "" } satisfies Record<PatternKind, string>,
  otherName: "без названия",
};
export const insightEn: typeof insightRu = {
  title: "Week and patterns", open: "Week", tabs: { label: "What to show", week: "Week", patterns: "Patterns" },
  thisWeek: "This week", prev: "The week before", next: "The week after", empty: "No closed trades this week",
  closed: "Trades closed", wins: "Winning", entries: "Entries", before: "A week earlier", best: "Best day", worst: "Hard day", unfilled: "Records without details", unknown: "Without a result in R: {n}, the sum does not contain them",
  planned: "Days with a plan", closedDays: "Days closed", followed: "Plan followed: {yes}, partly: {partly}, no: {no}",
  mistakes: "What repeated", mistakeRow: "trades: {n}, {r} R together", noMistakes: "No mistakes in the records", lessons: "Conclusions of the week", noLessons: "No conclusions yet. You can write them when you close the day.",
  goals: "Goals of the week", tasks: "Tasks of the week: {done} of {all}", summary: "Result of the week", toWeek: "Write the result in the week plan", toTrades: "To trades",
  from: "The last {days} days, trades with a result: {n}", unknownAll: "{n} more without a result in R are not here.",
  few: "Not enough trades to compare yet. At least {min} on each side are needed.", none: "No clear differences: the results of the groups are close to each other.",
  up: "Goes better", down: "Goes harder", row: "{avg} R on average (trades: {n}). The others: {rest} R (trades: {restN}).", steady: "Holds steadily", early: "Early to tell",
  note: "This only counts past trades. It promises nothing and may be a coincidence. Not financial advice.",
  add: "To today's checklist", added: "Added to the checklist of the day", has: "Already in the checklist", hasDaily: "Repeats every day", daily: "Make it a rule for every day", dailyDone: "Now it is a rule for every day",
  names: { session: "Session: {x}", weekday: "Weekday: {x}", instrument: "Instrument: {x}", strategy: "Strategy: {x}", direction: "Buy trades", mistake: "Mistake: {x}", emotion: "State: {x}", afterLosses: "Trades after two losses in a row", late: "The fourth trade of a day and later", plan: "Days when the plan was followed" },
  rules: { session: "Remember: the {x} session goes harder", weekday: "Remember: {x} goes harder", instrument: "Remember: {x} goes harder", strategy: "Check the conditions twice: {x}", direction: "Check the conditions for a buy twice", mistake: "Without the mistake: {x}", emotion: "Check my state: {x}", afterLosses: "A pause after two losses in a row", late: "No more than three trades today", plan: "" },
  otherName: "no name",
};
export type InsightMessages = typeof insightRu;
export const insightMessages = (lang: string): InsightMessages => (lang === "ru" ? insightRu : insightEn);
