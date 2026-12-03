import type { Material } from "../types";
import { l } from "./l";
import { sources } from "./sources";

export const material: Material = {
  topic: "topic_macro_indicators",
  version: "1.0",
  reviewedAt: "2026-12-03",
  outcomes: [
    l("Объяснить, что измеряют ВВП, индекс потребительских цен (CPI) и отчёт о занятости", "Explain what GDP, the Consumer Price Index (CPI) and the employment report measure"),
    l("Понять, почему рынок реагирует на отклонение от ожиданий, а не на само число", "Understand why the market reacts to the deviation from expectations, not the number itself"),
    l("Учитывать пересмотры прошлых данных", "Take revisions of past data into account"),
    l("Встроить календарь событий в торговый день", "Fit the event calendar into a trading day"),
  ],
  sections: [
    {
      id: "what-they-measure",
      title: l("Что измеряют главные показатели", "What the main indicators measure"),
      blocks: [
        { kind: "table", head: [l("Показатель", "Indicator"), l("Что измеряет", "What it measures"), l("Кто публикует (США)", "Who publishes (US)")], rows: [
          [l("ВВП", "GDP"), l("Стоимость конечных товаров и услуг, произведённых в стране", "The value of final goods and services produced in the country"), l("Бюро экономического анализа (BEA), ежеквартально", "Bureau of Economic Analysis (BEA), quarterly")],
          [l("CPI", "CPI"), l("Среднее изменение цен корзины товаров и услуг для городских потребителей", "The average change in prices of a basket of goods and services for urban consumers"), l("Бюро статистики труда (BLS), ежемесячно", "Bureau of Labor Statistics (BLS), monthly")],
          [l("Отчёт о занятости", "Employment Situation"), l("Число рабочих мест вне сельского хозяйства (опрос работодателей) и безработица (опрос домохозяйств)", "Nonfarm payroll jobs (employer survey) and unemployment (household survey)"), l("BLS, ежемесячно", "BLS, monthly")],
        ] },
        { kind: "claim", claim: "fact", sources: ["beaGdp", "blsCpi", "blsEmpsit"], text: l(
          "Определения взяты у самих статистических ведомств. Отчёт о занятости опирается на два разных опроса, поэтому число рабочих мест и уровень безработицы иногда «спорят» друг с другом.",
          "The definitions come from the statistical agencies themselves. The employment report rests on two different surveys, so the jobs count and the unemployment rate sometimes «disagree».") },
      ],
    },
    {
      id: "expectations",
      title: l("Рынок торгует ожиданиями", "The market trades expectations"),
      blocks: [
        { kind: "claim", claim: "interpretation", text: l(
          "До публикации участники уже действуют исходя из ожидаемого значения, и оно в значительной мере отражено в цене. Сильнее всего рынок обычно реагирует на **сюрприз** — разницу между фактом и ожиданием.",
          "Before a release participants already act on the expected value, and it is largely reflected in the price. The market usually reacts most to the **surprise** — the gap between the actual figure and the expectation.") },
        { kind: "figure", figure: "release-surprise", caption: l(
          "Сюрприз = факт − ожидание. Условные числа, учебный пример.",
          "Surprise = actual − expectation. Hypothetical numbers, teaching example.") },
        { kind: "example", title: l("Хорошая цифра, но слабее ожиданий", "A good number, but weaker than expected"),
          steps: [
            l("Ожидание по инфляции м/м: 0,3%. Факт: 0,5%. Сюрприз +0,2 п.п. — инфляция выше ожиданий.", "Expected inflation m/m: 0.3%. Actual: 0.5%. Surprise +0.2 pp — inflation above expectations."),
            l("Ожидание по росту рабочих мест: 200 тыс. Факт: 150 тыс. Сюрприз −50 тыс., хотя рабочих мест стало больше.", "Expected job growth: 200k. Actual: 150k. Surprise −50k, even though jobs were added."),
          ],
          result: l("Сами по себе «рост» или «падение» мало говорят. Важно сравнение с ожиданием и что оно меняет в планах центробанка.", "«Up» or «down» alone says little. What matters is the comparison with expectations and what it changes in central bank plans.") },
        { kind: "callout", tone: "note", text: l(
          "Прогнозы аналитиков (консенсус) собирают коммерческие поставщики данных. Календарь AYRA показывает официальные факт и прошлое значение; консенсус смотрите у своего источника.",
          "Analysts' forecasts (the consensus) are compiled by commercial data vendors. The AYRA calendar shows the official actual and previous values; check the consensus with your own source.") },
      ],
    },
    {
      id: "revisions",
      title: l("Пересмотры: прошлое тоже меняется", "Revisions: the past changes too"),
      blocks: [
        { kind: "claim", claim: "fact", sources: ["beaGdpEstimates"], text: l(
          "ВВП США выходит тремя оценками: предварительной (примерно через месяц после квартала), второй и третьей — по мере поступления более полных данных.",
          "US GDP comes out in three estimates: advance (about a month after the quarter), second and third — as more complete data arrive.") },
        { kind: "claim", claim: "fact", sources: ["blsRevisions"], text: l(
          "Число рабочих мест за месяц BLS пересматривает в следующих отчётах по мере сбора недостающих ответов работодателей.",
          "BLS revises a month's payroll figure in later reports as missing employer responses come in.") },
        { kind: "p", text: l(
          "Поэтому в релизе важно не только новое число, но и **пересмотр прошлого**: сильный пересмотр вниз может перевесить хорошую свежую цифру.",
          "So a release is not only the new number but also the **revision of the past**: a large downward revision can outweigh a good fresh figure.") },
      ],
    },
    {
      id: "context",
      title: l("Почему одна и та же цифра действует по-разному", "Why the same number acts differently"),
      blocks: [
        { kind: "claim", claim: "interpretation", text: l(
          "Реакция зависит от контекста: какие данные сейчас важнее для центрального банка, что уже заложено в цены, какие ещё события в тот же день. Когда главная тема — инфляция, её данные обычно двигают рынок сильнее.",
          "The reaction depends on context: which data matter most to the central bank right now, what is already priced in, what else happens that day. When inflation is the main theme, its data usually move the market more.") },
        { kind: "details", summary: l("Почему первая реакция может развернуться", "Why the first reaction can reverse"), blocks: [
          { kind: "list", items: [
            l("Участники дочитывают детали: структуру показателя, пересмотры.", "Participants read the details: the components, the revisions."),
            l("Выходят другие данные или комментарии официальных лиц.", "Other data or officials' comments come out."),
            l("В первые секунды ликвидность ниже, и движение может быть преувеличено.", "Liquidity is lower in the first seconds and the move can be exaggerated."),
          ] },
        ] },
      ],
    },
    {
      id: "using",
      title: l("Как использовать в торговле", "How to use it in trading"),
      blocks: [
        { kind: "claim", claim: "method", text: l(
          "Перед сессией проверьте календарь: какие события важны для вашего инструмента и в какое время по вашим часам. Решите заранее, торгуете ли вы во время выхода данных.",
          "Before a session check the calendar: which events matter for your instrument and when, in your local time. Decide in advance whether you trade through the release.") },
        { kind: "list", items: [
          l("Если план не про новости — не держите вход открытым в момент публикации.", "If your plan is not about news, avoid opening entries at the moment of release."),
          l("Учитывайте, что спред и проскальзывание в этот момент выше.", "Allow for the higher spread and slippage at that moment."),
          l("Записывайте в журнал, были ли важные данные в день сделки.", "Note in your journal whether major data came out on the day of the trade."),
        ] },
      ],
    },
  ],
  mistakes: [
    { mistake: l("Оценивать данные как «хорошие» или «плохие» без ожиданий", "Judging data as «good» or «bad» without expectations"),
      instead: l("Сравнивайте факт с ожиданием и смотрите на пересмотры.", "Compare the actual with the expectation and look at revisions.") },
    { mistake: l("Торговать первую секунду реакции", "Trading the first second of the reaction"),
      instead: l("В этот момент самые широкие спреды и проскальзывание. Решение — по плану, а не по импульсу.", "That moment has the widest spreads and slippage. Decide by plan, not impulse.") },
    { mistake: l("Игнорировать пересмотр прошлого месяца", "Ignoring the revision of the previous month"),
      instead: l("Читайте релиз целиком: новое значение и изменения прошлых.", "Read the whole release: the new value and the changes to past ones.") },
    { mistake: l("Считать, что одна цифра определяет тренд на месяцы", "Thinking one figure sets the trend for months"),
      instead: l("Одна публикация — один фрагмент картины. Смотрите на динамику и на реакцию центрального банка.", "One release is one piece of the picture. Watch the trend in the data and the central bank's response.") },
  ],
  takeaways: [
    l("ВВП, CPI и занятость измеряют разное и выходят по расписанию ведомств.", "GDP, CPI and employment measure different things and follow the agencies' schedules."),
    l("Рынок реагирует на сюрприз: факт минус ожидание.", "The market reacts to the surprise: actual minus expectation."),
    l("Прошлые значения пересматриваются — это часть новости.", "Past values get revised — that is part of the news."),
    l("Время публикаций — часть торгового плана.", "Release times are part of the trading plan."),
  ],
  sources: sources("beaGdp", "beaGdpEstimates", "blsCpi", "blsEmpsit", "blsRevisions"),
};
