import type { Material } from "../types";
import { l } from "./l";

export const material: Material = {
  topic: "topic_market_structure",
  version: "1.0",
  reviewedAt: "2026-12-03",
  outcomes: [
    l("Найти на графике локальные максимумы и минимумы по ясному правилу", "Find swing highs and lows on a chart by a clear rule"),
    l("Описать структуру как восходящую, нисходящую или диапазон", "Describe the structure as rising, falling or a range"),
    l("Отличить слом структуры от обычного отката", "Tell a break of structure from an ordinary pullback"),
    l("Понять, почему структура описывает прошлое и не предсказывает будущее", "See why structure describes the past and does not predict the future"),
  ],
  sections: [
    {
      id: "swings",
      title: l("Максимумы и минимумы: сначала правило", "Highs and lows: the rule comes first"),
      blocks: [
        { kind: "p", text: l(
          "Структура рынка — это способ описать движение цены через последовательность локальных максимумов и минимумов. Чтобы описание не зависело от настроения, точки нужно отмечать **по одному и тому же правилу**.",
          "Market structure describes price movement through a sequence of swing highs and lows. For the description not to depend on mood, the points must be marked **by one and the same rule**.") },
        { kind: "definition", term: l("Локальный максимум (swing high)", "Swing high"), text: l(
          "Свеча, максимум которой выше максимумов N свечей слева и N свечей справа. Локальный минимум — то же для минимумов. Часто берут N = 2.",
          "A candle whose high is above the highs of N candles to its left and N to its right. A swing low is the same for lows. N = 2 is a common choice.") },
        { kind: "claim", claim: "method", text: l(
          "Правило отметки — часть методики, а не свойство рынка. При N = 2 и N = 5 один и тот же график даёт разное число точек. Выберите правило и не меняйте его в процессе анализа.",
          "The marking rule is part of the method, not a property of the market. With N = 2 and N = 5 the same chart gives a different number of points. Choose a rule and keep it during the analysis.") },
        { kind: "callout", tone: "note", text: l(
          "Точка подтверждается только через N свечей после неё. На последних свечах графика вы ещё не знаете, станет ли текущий экстремум точкой структуры.",
          "A point is confirmed only N candles after it. On the latest candles you do not yet know whether the current extreme will become a structure point.") },
      ],
    },
    {
      id: "trend-range",
      title: l("Тренд и диапазон", "Trend and range"),
      blocks: [
        { kind: "figure", figure: "market-structure", caption: l(
          "Восходящая структура: каждый максимум и минимум выше предыдущего; затем минимум ниже последнего повышающегося минимума. Учебный пример.",
          "A rising structure: each high and low is above the previous one; then a low breaks below the last higher low. Teaching example.") },
        { kind: "table", head: [l("Структура", "Structure"), l("Максимумы", "Highs"), l("Минимумы", "Lows")], rows: [
          [l("Восходящая", "Rising"), l("Повышаются (HH)", "Higher highs (HH)"), l("Повышаются (HL)", "Higher lows (HL)")],
          [l("Нисходящая", "Falling"), l("Понижаются (LH)", "Lower highs (LH)"), l("Понижаются (LL)", "Lower lows (LL)")],
          [l("Диапазон", "Range"), l("Примерно на одном уровне", "Around one level"), l("Примерно на одном уровне", "Around one level")],
        ] },
        { kind: "example", title: l("Читаем последовательность", "Reading a sequence"),
          steps: [
            l("Минимумы: 1,0800 → 1,0850 → 1,0880. Максимумы: 1,0900 → 1,0950 → 1,0990.", "Lows: 1.0800 → 1.0850 → 1.0880. Highs: 1.0900 → 1.0950 → 1.0990."),
            l("Каждый следующий максимум и минимум выше предыдущего — структура восходящая.", "Each next high and low is above the previous one — the structure is rising."),
            l("Затем цена опускается до 1,0840 — ниже последнего повышающегося минимума 1,0880.", "Then the price drops to 1.0840 — below the last higher low of 1.0880."),
          ],
          result: l("Восходящая структура нарушена. Это факт о прошлом движении, а не прогноз разворота.", "The rising structure is broken. This is a fact about past movement, not a reversal forecast.") },
      ],
    },
    {
      id: "break",
      title: l("Слом структуры и откат", "Break of structure and pullback"),
      blocks: [
        { kind: "p", text: l(
          "**Откат** — движение против тренда, после которого структура сохраняется: в восходящей структуре цена снижается, но остаётся выше последнего повышающегося минимума. **Слом** — когда этот минимум пробит.",
          "A **pullback** is a move against the trend after which the structure holds: in a rising structure price falls but stays above the last higher low. A **break** is when that low is taken out.") },
        { kind: "claim", claim: "interpretation", text: l(
          "Многие трейдеры исходят из того, что тренд скорее продолжится, пока структура не нарушена. Это рабочее предположение, а не закон: после слома тренд может продолжиться, а без слома — развернуться.",
          "Many traders assume a trend is more likely to continue while its structure holds. This is a working assumption, not a law: a trend can continue after a break and reverse without one.") },
      ],
    },
    {
      id: "timeframes",
      title: l("Таймфрейм меняет картину", "The timeframe changes the picture"),
      blocks: [
        { kind: "p", text: l(
          "Структура всегда относится к конкретному таймфрейму. На часовом графике может быть нисходящая структура, а на дневном тот же участок — откат внутри восходящей.",
          "Structure always belongs to a specific timeframe. The hourly chart can show a falling structure while on the daily chart the same stretch is a pullback within a rising one.") },
        { kind: "list", items: [
          l("Определите старший таймфрейм для контекста и рабочий — для сделок.", "Pick a higher timeframe for context and a working one for trades."),
          l("Записывайте, на каком таймфрейме сделан вывод.", "Write down which timeframe a conclusion comes from."),
          l("Не переключайтесь между таймфреймами в поисках подтверждения уже принятого решения.", "Do not switch timeframes looking for confirmation of a decision already made."),
        ] },
      ],
    },
    {
      id: "limits",
      title: l("Ограничения метода", "Limits of the method"),
      blocks: [
        { kind: "list", items: [
          l("Структура описывает прошлое движение и ничего не гарантирует о следующем.", "Structure describes past movement and guarantees nothing about the next one."),
          l("В боковом и шумном рынке точки часто меняются, и тренд «появляется» и «ломается» постоянно.", "In a sideways, noisy market the points change often, and trends keep «appearing» and «breaking»."),
          l("Задним числом структура всегда выглядит очевидной — это эффект знания результата.", "In hindsight structure always looks obvious — that is the effect of knowing the outcome."),
        ] },
        { kind: "details", summary: l("Как проверить себя", "How to check yourself"), blocks: [
          { kind: "p", text: l(
            "Закройте правую часть графика, отметьте точки по своему правилу, затем откройте продолжение. Так вы увидите, насколько ваше описание совпадало с тем, что было доступно в моменте.",
            "Cover the right side of the chart, mark the points by your rule, then reveal what came next. This shows how well your description matched what was knowable at the time.") },
        ] },
      ],
    },
  ],
  mistakes: [
    { mistake: l("Объявлять тренд по двум точкам", "Calling a trend from two points"),
      instead: l("Нужна последовательность хотя бы из двух максимумов и двух минимумов, отмеченных по одному правилу.", "You need a sequence of at least two highs and two lows marked by one rule.") },
    { mistake: l("Перерисовывать точки, когда цена пошла не туда", "Redrawing points when price goes the wrong way"),
      instead: l("Правило отметки фиксируется заранее. Если оно изменилось — это новый анализ, а не поправка.", "The marking rule is fixed in advance. If it changes, that is a new analysis, not a correction.") },
    { mistake: l("Принимать слом структуры за гарантированный разворот", "Treating a break of structure as a guaranteed reversal"),
      instead: l("Слом — факт о прошлом. Для решения нужны ваши правила входа, риск и подтверждения по плану.", "A break is a fact about the past. A decision needs your entry rules, risk and the confirmations in your plan.") },
    { mistake: l("Смешивать выводы разных таймфреймов", "Mixing conclusions from different timeframes"),
      instead: l("Указывайте таймфрейм у каждого вывода и сверяйте их по заранее выбранной схеме.", "Note the timeframe of every conclusion and reconcile them by a scheme chosen in advance.") },
  ],
  takeaways: [
    l("Структура — описание через максимумы и минимумы, отмеченные по одному правилу.", "Structure is a description through highs and lows marked by one rule."),
    l("HH и HL — восходящая, LH и LL — нисходящая, примерно равные уровни — диапазон.", "HH and HL — rising, LH and LL — falling, roughly equal levels — a range."),
    l("Слом — пробой последнего значимого минимума (или максимума), а не прогноз.", "A break is a breach of the last significant low (or high), not a forecast."),
    l("Вывод всегда привязан к таймфрейму и к правилу отметки.", "A conclusion always belongs to a timeframe and a marking rule."),
  ],
  sources: [],
};
