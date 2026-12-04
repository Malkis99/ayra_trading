import type { PracticeSet } from "../types";
import { ch, l } from "./h";

/** Highs of ten candles for task 03 (lib/academy/practice-calc.test.ts recounts the swing highs). */
export const SWING_TASK_HIGHS = [10, 12, 15, 13, 14, 12, 11, 16, 13, 12];

export const practice: PracticeSet = {
  topic: "topic_market_structure",
  version: "1.1",
  reviewedAt: "2026-12-03",
  tasks: [
    {
      id: "pr-market-structure-01", kind: "single", section: "break",
      context: [
        l("H1, отмечено по одному правилу. Минимумы: 1,2000 → 1,2040 → 1,2070. Максимумы: 1,2100 → 1,2150 → 1,2180.", "H1, marked by one rule. Lows: 1.2000 → 1.2040 → 1.2070. Highs: 1.2100 → 1.2150 → 1.2180."),
        l("Ваше правило: слом — закрытие свечи ниже последнего повышающегося минимума. Затем свеча H1 закрывается на 1,2055.", "Your rule: a break is a candle close below the last higher low. Then an H1 candle closes at 1.2055."),
      ],
      prompt: l("Как описать ситуацию?", "How do you describe the situation?"),
      choices: [
        ch("a", "Откат внутри восходящей структуры", "A pullback within the rising structure", "Откат держится выше последнего повышающегося минимума 1,2070. Цена ушла ниже.", "A pullback stays above the last higher low of 1.2070. Price went below it."),
        ch("b", "Восходящая структура нарушена: пробит последний повышающийся минимум", "The rising structure is broken: the last higher low is taken out", "Верно: 1,2055 ниже 1,2070. Это факт о прошлом движении.", "Right: 1.2055 is below 1.2070. It is a fact about past movement."),
        ch("c", "Начался нисходящий тренд, разворот подтверждён", "A downtrend has started; the reversal is confirmed", "Нисходящая структура — это понижающиеся максимумы и минимумы; их ещё нет. И слом не прогноз.", "A falling structure means lower highs and lower lows; there are none yet. And a break is not a forecast."),
        ch("d", "Ничего не изменилось, пока не обновлён максимум", "Nothing has changed until the high is broken", "Для восходящей структуры важен последний повышающийся минимум — он уже пробит.", "For a rising structure the last higher low is what counts — and it is already broken."),
      ],
      correct: ["b"],
      explanation: l("Слом — пробой последнего повышающегося минимума (в нисходящей структуре — максимума). Это описание прошлого: тренд после слома может и продолжиться.",
        "A break is a breach of the last higher low (in a falling structure, the last lower high). It describes the past: the trend can still continue after it."),
    },
    {
      id: "pr-market-structure-02", kind: "single", section: "swings",
      context: [l("Ваше правило: локальный максимум — свеча, чей максимум выше максимумов двух свечей слева и двух справа (N = 2). Последняя закрытая свеча графика сделала самый высокий максимум за день.",
        "Your rule: a swing high is a candle whose high is above the highs of two candles to the left and two to the right (N = 2). The latest closed candle made the day's highest high.")],
      prompt: l("Можно ли уже отметить её как локальный максимум?", "Can you mark it as a swing high yet?"),
      choices: [
        ch("a", "Да: это самый высокий максимум дня", "Yes: it is the day's highest high", "Высота сама по себе не делает точку подтверждённой: правило требует двух свечей справа.", "Height alone does not confirm a point: the rule needs two candles to the right."),
        ch("b", "Да, если перейти на правило N = 1", "Yes, if you switch to the N = 1 rule", "Смена правила ради нужного ответа — это новый анализ, а не поправка. И при N = 1 нужна хотя бы одна свеча справа.", "Changing the rule to get the answer you want is a new analysis, not a correction. And N = 1 still needs one candle to the right."),
        ch("c", "Нет: по правилу точка подтверждается только после двух следующих свечей", "No: by the rule the point is confirmed only after the next two candles", "Верно: на последних свечах вы ещё не знаете, станет ли экстремум точкой структуры.", "Right: on the latest candles you do not yet know whether the extreme becomes a structure point."),
      ],
      correct: ["c"],
      explanation: l("Подтверждение по правилу всегда запаздывает на N свечей. Это ограничение метода, его учитывают, а не обходят.", "Confirmation by rule always lags by N candles. That is a limit of the method to account for, not to get around."),
    },
    {
      id: "pr-market-structure-03", kind: "numeric", section: "swings",
      context: [l("Максимумы десяти свечей подряд (условные числа): 10, 12, 15, 13, 14, 12, 11, 16, 13, 12.", "Highs of ten candles in a row (hypothetical numbers): 10, 12, 15, 13, 14, 12, 11, 16, 13, 12.")],
      prompt: l("Сколько локальных максимумов по правилу N = 2 (выше двух свечей слева и двух справа)?", "How many swing highs by the N = 2 rule (above two candles to the left and two to the right)?"),
      answer: 2, decimals: 0, unit: "none",
      solution: [
        l("15 (третья свеча): слева 10 и 12, справа 13 и 14 — выше всех, это точка.", "15 (third candle): left 10 and 12, right 13 and 14 — above all, a point."),
        l("14 (пятая свеча): слева есть 15 — не точка.", "14 (fifth candle): 15 is on its left — not a point."),
        l("16 (восьмая свеча): слева 12 и 11, справа 13 и 12 — точка.", "16 (eighth candle): left 12 and 11, right 13 and 12 — a point."),
      ],
      traps: [{ value: 3, feedback: l("Три точки даёт правило N = 1: тогда 14 тоже считается. При N = 2 свеча 15, стоящая на две свечи левее, выше.", "Three points come from the N = 1 rule, where 14 counts too. With N = 2 the 15 two candles to its left is higher.") }],
      explanation: l("Один и тот же график даёт разное число точек при разных N. Поэтому правило отметки — часть методики, и его не меняют в ходе анализа.",
        "The same chart gives a different number of points for different N. That is why the marking rule is part of the method and stays fixed during the analysis."),
    },
    {
      id: "pr-market-structure-04", kind: "scenario", section: "timeframes",
      context: [l("По вашему плану старший таймфрейм — D1 (контекст), рабочий — H1 (сделки). На D1 структура восходящая, на H1 за последние дни — нисходящая.",
        "In your plan the higher timeframe is D1 (context) and the working one is H1 (trades). D1 shows a rising structure, H1 a falling one over the last few days.")],
      prompt: l("Какое действие соответствует методике урока?", "Which action follows the lesson's method?"),
      choices: [
        ch("a", "Записать оба вывода с таймфреймом и действовать по схеме плана", "Write down both conclusions with their timeframe and act by the plan's scheme", "Верно: противоречие таймфреймов — обычное дело, его разрешает заранее выбранная схема.", "Right: timeframes often disagree; a scheme chosen in advance resolves it."),
        ch("b", "Признать одну из структур ошибкой и смотреть только на неё", "Declare one of the structures wrong and look only at the other", "Обе верны: на D1 этот участок может быть откатом внутри восходящей структуры.", "Both are right: on D1 the stretch can be a pullback within a rising structure."),
        ch("c", "Перебрать M15, H4 и W1 и взять тот, что подтверждает желаемую сделку", "Go through M15, H4 and W1 and take whichever confirms the trade you want", "Это поиск подтверждения уже принятого решения — именно его урок предлагает избегать.", "That is looking for confirmation of a decision already made — exactly what the lesson warns against."),
      ],
      correct: ["a"],
      explanation: l("Структура всегда относится к конкретному таймфрейму. Схема «старший — контекст, рабочий — сделки» — пример методики; важно выбрать её заранее и записывать таймфрейм у вывода.",
        "Structure always belongs to a timeframe. «Higher for context, working for trades» is one example of a method; what matters is choosing it in advance and noting the timeframe of each conclusion."),
    },
    {
      id: "pr-market-structure-05", kind: "multiple", section: "limits",
      prompt: l("Что верно об ограничениях анализа структуры?", "What is true of the limits of structure analysis?"),
      choices: [
        ch("a", "Структура описывает прошлое движение и ничего не гарантирует о следующем", "Structure describes past movement and guarantees nothing about the next one", "Верно.", "Right."),
        ch("b", "Слом структуры означает разворот тренда", "A break of structure means the trend reverses", "Нет: после слома тренд может продолжиться, а без слома — развернуться.", "No: a trend can continue after a break and reverse without one."),
        ch("c", "В шумном боковом рынке точки часто меняются, и тренды «появляются» и «ломаются» постоянно", "In a noisy sideways market points change often, and trends keep «appearing» and «breaking»", "Верно: в таких условиях метод даёт много ложных изменений.", "Right: in such conditions the method gives many false changes."),
        ch("d", "Задним числом структура выглядит очевиднее, чем была в моменте", "In hindsight structure looks more obvious than it was at the time", "Верно: это эффект знания результата. Проверка — закрыть правую часть графика.", "Right: that is the effect of knowing the outcome. The check is to cover the right side of the chart."),
      ],
      correct: ["a", "c", "d"],
      explanation: l("Структура — рабочее описание, а не закон. Предположение «тренд скорее продолжится, пока структура цела» — интерпретация, которую проверяют на своих данных.",
        "Structure is a working description, not a law. «A trend is more likely to continue while its structure holds» is an interpretation to test on your own data."),
    },
    {
      id: "pr-market-structure-06", kind: "mistake", section: "limits",
      context: [
        l("1. Назвал движение трендом по одному максимуму и одному минимуму.", "1. Called the move a trend from one high and one low."),
        l("2. Цена пошла против — сменил правило с N = 2 на N = 5, чтобы тренд «сохранился».", "2. Price went against me — switched the rule from N = 2 to N = 5 so the trend «held»."),
        l("3. Записал, на каком таймфрейме сделан вывод.", "3. Wrote down the timeframe of the conclusion."),
        l("4. После слома структуры вошёл против тренда на удвоенный объём: «разворот гарантирован».", "4. After the break entered against the trend with double size: «the reversal is guaranteed»."),
      ],
      prompt: l("Какие пункты — ошибки?", "Which points are mistakes?"),
      choices: [
        ch("a", "Пункт 1", "Point 1", "Ошибка: нужна последовательность хотя бы из двух максимумов и двух минимумов.", "A mistake: you need a sequence of at least two highs and two lows."),
        ch("b", "Пункт 2", "Point 2", "Ошибка: правило фиксируется заранее; его смена — новый анализ.", "A mistake: the rule is fixed in advance; changing it is a new analysis."),
        ch("c", "Пункт 3", "Point 3", "Не ошибка: так выводы разных таймфреймов не смешиваются.", "Not a mistake: it keeps conclusions from different timeframes apart."),
        ch("d", "Пункт 4", "Point 4", "Ошибка: слом — факт о прошлом, а размер позиции считается от риска по плану, не от уверенности.", "A mistake: a break is a fact about the past, and size comes from the plan's risk, not confidence."),
      ],
      correct: ["a", "b", "d"],
      explanation: l("Ошибки здесь — не в выборе направления, а в процессе: мало точек, подогнанное правило, «гарантия» и объём от уверенности.", "The mistakes here are not about direction but about process: too few points, a fitted rule, a «guarantee» and size from confidence."),
    },
  ],
};
