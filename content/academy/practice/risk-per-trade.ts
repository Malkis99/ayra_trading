import type { PracticeSet } from "../types";
import { ch, l } from "./h";

export const practice: PracticeSet = {
  topic: "topic_risk_mgmt",
  version: "1.2",
  reviewedAt: "2026-12-03",
  tasks: [
    {
      id: "pr-risk-mgmt-01", kind: "numeric", section: "size",
      context: [l("Счёт 8 000 $, риск 1,5% на сделку. EUR/USD, стоп 35 пунктов, стоимость пункта 10 $ на лот, шаг лота 0,01.",
        "Account $8,000, risk 1.5% per trade. EUR/USD, stop 35 pips, pip value $10 per lot, lot step 0.01.")],
      prompt: l("Какой объём в лотах открыть?", "What size in lots do you open?"),
      answer: 0.34, decimals: 2, unit: "lot",
      solution: [
        l("Риск: 8 000 × 1,5% = 120 $.", "Risk: 8,000 × 1.5% = $120."),
        l("Убыток до стопа на 1 лот: 35 × 10 = 350 $.", "Loss to the stop per lot: 35 × 10 = $350."),
        l("120 ÷ 350 = 0,3428… → вниз до шага 0,01 = 0,34 лота.", "120 ÷ 350 = 0.3428… → down to the 0.01 step = 0.34 lot."),
      ],
      assumptions: l("Плановый риск: убыток при закрытии ровно по стопу, без спреда, проскальзывания и комиссии.", "Planned risk: the loss on a close exactly at the stop, with no spread, slippage or commission."),
      traps: [
        { value: 0.35, feedback: l("Округление вверх: 0,35 × 350 = 122,50 $ — больше бюджета 120 $. Округляйте вниз.", "Rounded up: 0.35 × 350 = $122.50 — over the $120 budget. Round down.") },
        { value: 3.43, feedback: l("120 ÷ 35 — не учтена стоимость пункта. Объём = риск ÷ (стоп в пунктах × стоимость пункта на лот) = 120 ÷ 350.", "120 ÷ 35 leaves out the pip value. Size = risk ÷ (stop in pips × pip value per lot) = 120 ÷ 350.") },
      ],
      explanation: l("Сначала стоп из анализа, затем объём из формулы. Округление — только вниз, иначе риск превысит бюджет.", "First the stop from analysis, then the size from the formula. Round only down, or the risk exceeds the budget."),
    },
    {
      id: "pr-risk-mgmt-02", kind: "numeric", section: "risk",
      context: [
        l("Объём из прошлой задачи: 0,34 лота, стоп 35 пунктов, 10 $ за пункт на лот. Плановый риск: 0,34 × 35 × 10 = 119 $.", "The size from the previous task: 0.34 lot, a 35-pip stop, $10 per pip per lot. Planned risk: 0.34 × 35 × 10 = $119."),
        l("На новости стоп исполнился на 6 пунктов хуже — выход в 41 пункте от входа.", "On a news release the stop filled 6 pips worse — the exit came 41 pips from entry."),
      ],
      prompt: l("Каким был убыток в R (два знака после запятой, без знака минус)?", "What was the loss in R (two decimals, without the minus sign)?"),
      answer: 1.17, decimals: 2, unit: "r",
      solution: [
        l("Фактический убыток: 41 × 10 × 0,34 = 139,40 $.", "Actual loss: 41 × 10 × 0.34 = $139.40."),
        l("1R — плановый риск выбранного объёма: 119 $.", "1R is the planned risk of the chosen size: $119."),
        l("139,40 ÷ 119 = 1,1714… ≈ 1,17R.", "139.40 ÷ 119 = 1.1714… ≈ 1.17R."),
      ],
      traps: [{ value: 1.16, feedback: l("Похоже, убыток разделён на бюджет 120 $. 1R — риск фактически выбранного объёма: 119 $.", "It looks like the loss was divided by the $120 budget. 1R is the risk of the size actually chosen: $119.") }],
      explanation: l("Стоп ограничивает убыток, но не гарантирует его размер: сработавший стоп-ордер исполняется как рыночный.", "A stop limits the loss but does not guarantee its size: a triggered stop order executes as a market order."),
    },
    {
      id: "pr-risk-mgmt-03", kind: "numeric", section: "risk-reward",
      prompt: l("Модель: средний выигрыш +1,5R, средний проигрыш −1R, издержек нет. Какая доля прибыльных сделок нужна, чтобы выйти в ноль (в процентах)?", "Model: the average win is +1.5R, the average loss −1R, no costs. What win rate is needed to break even (in percent)?"),
      answer: 40, decimals: 0, unit: "percent",
      solution: [l("1 ÷ (1 + 1,5) = 1 ÷ 2,5 = 0,40 = 40%.", "1 ÷ (1 + 1.5) = 1 ÷ 2.5 = 0.40 = 40%.")],
      assumptions: l("Модель: выигрыш +1,5R, проигрыш −1R; без спреда, комиссий и проскальзывания — они поднимают нужную долю.", "Model: a win is +1.5R, a loss is −1R; spread, fees and slippage excluded — they raise the required rate."),
      traps: [
        { value: 60, feedback: l("60% — это доля убыточных сделок в точке безубытка.", "60% is the share of losing trades at break-even.") },
        { value: 66.67, feedback: l("1 ÷ 1,5 — без единицы в знаменателе. Формула: 1 ÷ (1 + R).", "That is 1 ÷ 1.5 — without the one in the denominator. The formula is 1 ÷ (1 + R).") },
        { value: 67, feedback: l("1 ÷ 1,5 ≈ 67% — без единицы в знаменателе. Формула: 1 ÷ (1 + R).", "1 ÷ 1.5 ≈ 67% leaves out the one in the denominator. The formula is 1 ÷ (1 + R).") },
      ],
      explanation: l("Чем дальше цель, тем меньше нужна доля прибыльных — но дальняя цель и достигается реже. Важна пара «доля + R» на ваших данных.", "The farther the target, the lower the needed win rate — but a distant target is also reached less often. What matters is the pair «rate + R» on your data."),
    },
    {
      id: "pr-risk-mgmt-04", kind: "numeric", section: "expectancy",
      context: [
        l("35% прибыльных, средний выигрыш 250 $, средний проигрыш 100 $ — оба посчитаны без издержек.", "35% winners, average win $250, average loss $100 — both before costs."),
        l("Издержки (спред и комиссия) — 8 $ на сделку.", "Costs (spread and commission) — $8 per trade."),
      ],
      prompt: l("Каково ожидание на сделку с учётом издержек, в долларах?", "What is the expectancy per trade after costs, in dollars?"),
      answer: 14.5, decimals: 1, unit: "usd",
      solution: [
        l("0,35 × 250 − 0,65 × 100 = 87,5 − 65 = 22,5 $.", "0.35 × 250 − 0.65 × 100 = 87.5 − 65 = $22.5."),
        l("22,5 − 8 = 14,5 $ на сделку в среднем.", "22.5 − 8 = $14.5 per trade on average."),
      ],
      assumptions: l("Числа условные. Если выигрыш и проигрыш взяты по ценам исполнения, спред уже в них, и второй раз его не вычитают.", "Hypothetical numbers. If the win and loss come from fill prices, the spread is already in them and is not subtracted again."),
      traps: [
        { value: 22.5, feedback: l("Это ожидание без издержек. По условию их нужно вычесть.", "That is expectancy before costs. The task says to subtract them.") },
        { value: 6.5, feedback: l("Издержки вычтены дважды.", "Costs were subtracted twice.") },
      ],
      explanation: l("14,5 $ — ожидание этой модели с заданными параметрами. Если доля прибыльных и средние взяты из ваших сделок, это лишь оценка: на малой выборке она может заметно отличаться от настоящего значения. И ожидание — среднее по многим сделкам, а не обещание по каждой.", "$14.5 is the expectancy of this model with the given parameters. If the win rate and the averages come from your own trades, it is only an estimate: on a small sample it can differ noticeably from the true value. And expectancy is an average over many trades, not a promise for each one."),
    },
    {
      id: "pr-risk-mgmt-05", kind: "single", section: "risk",
      prompt: l("Что такое риск на сделку?", "What is risk per trade?"),
      choices: [
        ch("a", "Максимально возможный убыток, который гарантирует стоп", "The maximum possible loss, guaranteed by the stop", "Стоп не гарантирует размер убытка: на гэпе выход может быть хуже.", "A stop does not guarantee the size of the loss: on a gap the exit can be worse."),
        ch("b", "Плановый убыток при закрытии ровно по стопу; фактический может оказаться больше", "The planned loss on a close exactly at the stop; the actual loss can be larger", "Верно.", "Right."),
        ch("c", "Сумма, которую трейдер готов потерять за день", "The amount a trader is willing to lose in a day", "Это дневной лимит — другое правило плана.", "That is a daily limit — a different plan rule."),
      ],
      correct: ["b"],
      explanation: l("Плановый риск задаётся до входа в деньгах или процентах. Запас на проскальзывание и сравнение фактического убытка с плановым в журнале — часть работы с риском.", "Planned risk is set before entry, in money or percent. Leaving room for slippage and comparing actual with planned loss in the journal is part of managing risk."),
    },
    {
      id: "pr-risk-mgmt-06", kind: "mistake", section: "size",
      context: [
        l("1. Решил торговать 1 лот, а стоп поставил так, чтобы убыток был 1% счёта.", "1. Decided to trade 1 lot and placed the stop so the loss would be 1% of the account."),
        l("2. Получил 0,347 лота и округлил до 0,35.", "2. Got 0.347 lot and rounded to 0.35."),
        l("3. Посчитал ожидание с учётом комиссии и спреда.", "3. Worked out expectancy including commission and spread."),
        l("4. Проверил стоимость пункта для своей пары и валюты счёта в спецификации брокера.", "4. Checked the pip value for my pair and account currency in the broker's specification."),
      ],
      prompt: l("Какие пункты — ошибки?", "Which points are mistakes?"),
      choices: [
        ch("a", "Пункт 1", "Point 1", "Ошибка: стоп подогнан под объём. Порядок обратный: стоп из анализа, объём из формулы.", "A mistake: the stop was fitted to the size. The order is reversed: stop from analysis, size from the formula."),
        ch("b", "Пункт 2", "Point 2", "Ошибка: округление вверх превышает риск.", "A mistake: rounding up exceeds the risk."),
        ch("c", "Пункт 3", "Point 3", "Не ошибка.", "Not a mistake."),
        ch("d", "Пункт 4", "Point 4", "Не ошибка: для других пар и валют счёта стоимость пункта другая.", "Not a mistake: other pairs and account currencies have a different pip value."),
      ],
      correct: ["a", "b"],
      explanation: l("Расчёт объёма — механика, но её порядок и округление определяют, останется ли риск в рамках плана.", "Sizing is mechanics, but its order and rounding decide whether the risk stays within the plan."),
    },
  ],
};
