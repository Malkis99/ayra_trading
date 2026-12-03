import type { PracticeSet } from "../types";
import { ch, l } from "./h";

export const practice: PracticeSet = {
  topic: "topic_macro_indicators",
  version: "1.1",
  reviewedAt: "2026-12-03",
  tasks: [
    {
      id: "pr-macro-indicators-01", kind: "single", section: "what-they-measure",
      prompt: l("Что измеряет индекс потребительских цен (CPI)?", "What does the Consumer Price Index (CPI) measure?"),
      choices: [
        ch("a", "Стоимость конечных товаров и услуг, произведённых в стране", "The value of final goods and services produced in the country", "Это ВВП (BEA).", "That is GDP (BEA)."),
        ch("b", "Число рабочих мест вне сельского хозяйства", "The number of nonfarm payroll jobs", "Это отчёт о занятости (BLS, опрос работодателей).", "That is the employment report (BLS, employer survey)."),
        ch("c", "Целевой уровень инфляции центрального банка", "The central bank's inflation target", "Цель — решение ЦБ, а CPI — измерение цен.", "A target is a central bank decision; CPI is a price measurement."),
        ch("d", "Среднее изменение цен корзины товаров и услуг для городских потребителей", "The average change in prices of a basket of goods and services for urban consumers", "Верно: так CPI определяет BLS.", "Right: that is how BLS defines CPI."),
      ],
      correct: ["d"],
      explanation: l("ВВП, CPI и отчёт о занятости измеряют разные вещи, у каждого свой издатель и график выхода. Это основа для чтения календаря.", "GDP, CPI and the employment report measure different things, each with its own publisher and schedule. That is the basis for reading the calendar."),
    },
    {
      id: "pr-macro-indicators-02", kind: "numeric", section: "expectations",
      context: [l("Рост рабочих мест за месяц: ожидание 180 тыс., факт 210 тыс.", "Monthly job growth: expected 180k, actual 210k.")],
      prompt: l("Чему равен сюрприз (факт − ожидание), в тысячах?", "What is the surprise (actual − expectation), in thousands?"),
      answer: 30, tolerance: 0, decimals: 0, unit: l("тыс.", "k"),
      solution: [l("210 − 180 = +30 тыс.", "210 − 180 = +30k.")],
      traps: [
        { value: 210, feedback: l("210 — это сам факт. Рынок сравнивает его с ожиданием.", "210 is the actual figure itself. The market compares it with the expectation.") },
        { value: -30, feedback: l("Знак перепутан: факт выше ожидания, сюрприз положительный.", "The sign is reversed: the actual is above the expectation, so the surprise is positive.") },
      ],
      explanation: l("Ожидаемое значение уже в значительной мере в цене, поэтому сильнее действует сюрприз. Это интерпретация, которая выполняется не всегда.", "The expected value is largely priced in already, so the surprise matters more. That is an interpretation that does not always hold."),
    },
    {
      id: "pr-macro-indicators-03", kind: "scenario", section: "revisions",
      context: [
        l("Тот же отчёт: новый месяц +210 тыс. при ожидании 180 тыс.", "The same report: the new month is +210k against an expected 180k."),
        l("Прошлый месяц пересмотрен со 150 тыс. до 110 тыс.", "The previous month is revised from 150k to 110k."),
      ],
      prompt: l("Какой вывод наиболее обоснован?", "Which conclusion is best grounded?"),
      choices: [
        ch("a", "Данные однозначно сильные: важна только новая цифра", "The data are clearly strong: only the new figure matters", "Пересмотр — тоже часть новости; его нельзя пропускать.", "The revision is part of the news too; it cannot be skipped."),
        ch("b", "Пересмотр −40 тыс. больше сюрприза +30 тыс.: вместе рабочих мест на 10 тыс. меньше, чем рынок ожидал; реакция может быть сдержанной или даже обратной", "The −40k revision outweighs the +30k surprise: together there are 10k fewer jobs than the market expected; the reaction may be muted or even negative", "Верно, но это интерпретация: реакция зависит и от контекста, и от других данных дня.", "Right, but it is an interpretation: the reaction also depends on context and other data that day."),
        ch("c", "Данные плохие, валюта обязательно упадёт", "The data are bad, the currency must fall", "«Обязательно» не следует ни из одной цифры.", "«Must» does not follow from any single figure."),
      ],
      correct: ["b"],
      explanation: l("Релиз — это новое значение и изменения прошлых. BLS пересматривает число рабочих мест по мере поступления ответов работодателей.", "A release is the new value plus changes to past ones. BLS revises payrolls as employer responses come in."),
    },
    {
      id: "pr-macro-indicators-04", kind: "single", section: "what-they-measure",
      context: [l("В отчёте о занятости число рабочих мест выросло, а уровень безработицы тоже вырос.", "In the employment report payroll jobs rose, and the unemployment rate rose too.")],
      prompt: l("Почему такое возможно?", "How can this happen?"),
      choices: [
        ch("a", "Это ошибка в данных, её исправят", "It is a data error that will be corrected", "Не обязательно: показатели считаются по разным опросам.", "Not necessarily: the figures come from different surveys."),
        ch("b", "Безработица всегда растёт вместе с числом рабочих мест", "Unemployment always rises with payroll jobs", "Такой закономерности нет.", "There is no such rule."),
        ch("c", "Число рабочих мест берут из опроса работодателей, а безработицу — из опроса домохозяйств", "Payroll jobs come from an employer survey and unemployment from a household survey", "Верно: два опроса измеряют разное и иногда «спорят».", "Right: two surveys measure different things and sometimes «disagree»."),
      ],
      correct: ["c"],
      explanation: l("Понимание того, откуда берётся цифра, помогает не делать поспешных выводов из одной строки релиза.", "Knowing where a number comes from helps avoid hasty conclusions from one line of a release."),
    },
    {
      id: "pr-macro-indicators-05", kind: "multiple", section: "context",
      prompt: l("Почему первая реакция рынка на данные может развернуться?", "Why can the market's first reaction to data reverse?"),
      choices: [
        ch("a", "Участники дочитывают детали и пересмотры", "Participants read the details and the revisions", "Верно.", "Right."),
        ch("b", "Выходят другие данные или комментарии официальных лиц", "Other data or officials' comments come out", "Верно.", "Right."),
        ch("c", "В первые секунды ликвидность ниже, и движение может быть преувеличено", "Liquidity is lower in the first seconds and the move can be exaggerated", "Верно.", "Right."),
        ch("d", "Первая реакция всегда ложная, её надо торговать в обратную сторону", "The first reaction is always false and should be traded the other way", "Нет: «всегда» не подтверждается, это превращает наблюдение в правило без проверки.", "No: «always» is not supported; it turns an observation into an untested rule."),
      ],
      correct: ["a", "b", "c"],
      explanation: l("Реакция на данные зависит от контекста. Поэтому решения о торговле вокруг публикаций принимают заранее, в плане.", "The reaction to data depends on context. That is why decisions about trading around releases are made in advance, in the plan."),
    },
    {
      id: "pr-macro-indicators-06", kind: "mistake", section: "using",
      context: [
        l("1. Не открыл календарь перед сессией.", "1. Did not open the calendar before the session."),
        l("2. Вошёл за минуту до публикации CPI, хотя план не про новости.", "2. Entered a minute before the CPI release, though the plan is not about news."),
        l("3. Назвал данные «хорошими», не сравнив с ожиданием.", "3. Called the data «good» without comparing with the expectation."),
        l("4. Отметил в журнале, что в день сделки выходил CPI.", "4. Noted in the journal that CPI came out on the trade day."),
      ],
      prompt: l("Какие пункты — ошибки?", "Which points are mistakes?"),
      choices: [
        ch("a", "Пункт 1", "Point 1", "Ошибка: календарь проверяют до сессии.", "A mistake: the calendar is checked before the session."),
        ch("b", "Пункт 2", "Point 2", "Ошибка: в момент публикации спред и проскальзывание выше; план этого не предусматривал.", "A mistake: spreads and slippage are higher at the release; the plan did not allow for it."),
        ch("c", "Пункт 3", "Point 3", "Ошибка: без ожидания «хорошо» и «плохо» мало что значат.", "A mistake: without the expectation «good» and «bad» mean little."),
        ch("d", "Пункт 4", "Point 4", "Не ошибка: так при разборе видно, какие сделки совпали с данными.", "Not a mistake: the review then shows which trades met major data."),
      ],
      correct: ["a", "b", "c"],
      explanation: l("Время публикаций — часть торгового плана: что вы делаете до, во время и после выхода данных, решается заранее.", "Release times are part of the trading plan: what you do before, during and after a release is decided in advance."),
    },
  ],
};
