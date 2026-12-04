import type { PracticeSet } from "../types";
import { ch, l } from "./h";

export const practice: PracticeSet = {
  topic: "topic_drawdown",
  version: "1.1",
  reviewedAt: "2026-12-03",
  tasks: [
    {
      id: "pr-drawdown-01", kind: "numeric", section: "drawdown",
      context: [l("Счёт упал на 25% от предыдущего максимума.", "The account fell 25% from its previous peak.")],
      prompt: l("Какой прирост нужен, чтобы вернуться к максимуму (в процентах, один знак после запятой)?", "What gain is needed to get back to the peak (in percent, one decimal)?"),
      answer: 33.3, decimals: 1, unit: "percent",
      solution: [l("0,25 ÷ (1 − 0,25) = 0,25 ÷ 0,75 = 0,333… ≈ 33,3%.", "0.25 ÷ (1 − 0.25) = 0.25 ÷ 0.75 = 0.333… ≈ 33.3%.")],
      traps: [{ value: 25, feedback: l("Восстановление не «зеркально» падению: 25% считаются от уже уменьшенного счёта.", "Recovery does not «mirror» the fall: the gain is measured on the smaller account.") }],
      explanation: l("Чем глубже просадка, тем непропорционально больше нужно заработать: после −50% нужно +100%.", "The deeper the drawdown, the disproportionately more you must earn: after −50% you need +100%."),
    },
    {
      id: "pr-drawdown-02", kind: "numeric", section: "risk-size",
      context: [l("Счёт на максимуме. Дальше шесть убытков подряд: риск каждой сделки — 3% текущего счёта, и каждый убыток равен плановому.", "The account is at its peak. Then come six losses in a row: each trade risks 3% of the current account, and every loss equals the planned one.")],
      prompt: l("Какой будет просадка от максимума (в процентах, один знак после запятой)?", "What is the drawdown from the peak (in percent, one decimal)?"),
      answer: 16.7, decimals: 1, unit: "percent",
      solution: [
        l("Остаток после серии: 0,97⁶ = 0,8330 (округлённо).", "What is left after the streak: 0.97⁶ = 0.8330 (rounded)."),
        l("Просадка: 1 − 0,8330 = 0,167 ≈ 16,7%.", "Drawdown: 1 − 0.8330 = 0.167 ≈ 16.7%."),
      ],
      assumptions: l("Каждый убыток ровно плановый, без проскальзывания и гэпов; с проскальзыванием просадка будет глубже.", "Every loss is exactly the planned one, with no slippage or gaps; with slippage the drawdown is deeper."),
      traps: [{ value: 18, feedback: l("6 × 3% = 18% — так было бы, если бы риск считался от начального счёта. Здесь он от текущего, который уменьшается.", "6 × 3% = 18% would hold if risk were measured on the starting account. Here it is on the current, shrinking one.") }],
      explanation: l("Риск на сделку решает глубину просадки. Та же серия из шести убытков: при риске 1% — 5,85%, при 3% — 16,70%, при 5% — 26,49% (1 − 0,95⁶).", "Risk per trade decides how deep a drawdown gets. The same streak of six losses: at 1% risk — 5.85%, at 3% — 16.70%, at 5% — 26.49% (1 − 0.95⁶)."),
    },
    {
      id: "pr-drawdown-03", kind: "scenario", section: "streaks",
      context: [
        l("Система с 40% прибыльных и целью 2R за последние 100 сделок принесла прибыль. Сейчас — шесть убытков подряд.", "A system with 40% winners and a 2R target was profitable over the last 100 trades. Now it has six losses in a row."),
        l("Модель урока: сделки независимы, доля прибыльных постоянна — 40%.", "The lesson's model: trades are independent and the win rate stays at 40%."),
      ],
      prompt: l("Какой вывод обоснован?", "Which conclusion is grounded?"),
      choices: [
        ch("a", "Система перестала работать — её нужно срочно менять", "The system has stopped working — it must be changed at once", "Серия сама по себе этого не доказывает: при 40% прибыльных длинные серии обычны.", "A streak alone does not prove that: with 40% winners long streaks are common."),
        ch("b", "После шести убытков прибыльная сделка теперь более вероятна", "After six losses a winning trade is now more likely", "В модели независимых сделок прошлая серия не меняет вероятность следующей.", "In the model of independent trades a past streak does not change the next trade's odds."),
        ch("c", "Такие серии ожидаемы даже у прибыльной системы; оценивать её нужно на большой выборке", "Such streaks are expected even for a profitable system; judge it on a large sample", "Верно — в рамках модели независимых сделок. Если условия рынка изменились, это проверяют отдельно по данным.", "Right — within the model of independent trades. Whether market conditions changed is checked separately against data."),
      ],
      correct: ["c"],
      explanation: l("При 40% прибыльных серия из пяти убытков за 100 сделок почти неизбежна (около 97,6% по модели). План заранее учитывает такие серии.", "With 40% winners a streak of five losses in 100 trades is almost certain (about 97.6% in the model). The plan allows for such streaks in advance."),
    },
    {
      id: "pr-drawdown-04", kind: "multiple", section: "ruin",
      context: [l("Модель урока: 200 сделок, 40% прибыльных, выигрыш +2R, проигрыш −1R, риск r — доля текущего счёта, порог — 50% начального счёта.", "The lesson's model: 200 trades, 40% winners, a win is +2R, a loss −1R, risk r is a share of the current account, the threshold is 50% of the starting account.")],
      prompt: l("Что верно о расчёте риска разорения в уроке?", "What is true of the risk of ruin calculation in the lesson?"),
      choices: [
        ch("a", "Модель считает сделки независимыми, а долю прибыльных — постоянной", "The model treats trades as independent and the win rate as constant", "Верно.", "Right."),
        ch("b", "Каждый убыток в модели — ровно плановый, без проскальзывания и гэпов", "Every loss in the model is exactly the planned one, with no slippage or gaps", "Верно.", "Right."),
        ch("c", "«Разорение» здесь — потеря всего счёта", "«Ruin» here means losing the whole account", "Нет: в уроке это падение до 50% от начального счёта — уровня, после которого торговлю прекращают.", "No: in the lesson it is a fall to 50% of the starting account — the level at which trading stops."),
        ch("d", "Положительное ожидание гарантирует, что разорения не будет", "Positive expectancy guarantees there will be no ruin", "Нет: при риске 10% та же прибыльная система разоряется в 43,3% случаев по модели.", "No: at 10% risk the same profitable system is ruined in 43.3% of cases in the model."),
      ],
      correct: ["a", "b"],
      explanation: l("Вероятности верны внутри модели. Реальные результаты могут быть хуже: сделки зависимы, преимущество меняется, есть издержки.", "The probabilities hold inside the model. Real results can be worse: trades are dependent, the edge changes, there are costs."),
    },
    {
      id: "pr-drawdown-05", kind: "scenario", section: "risk-size",
      context: [l("Счёт в просадке 15% от максимума. Система та же: 40% прибыльных, выигрыш 2R. Трейдер хочет удвоить риск на сделку, чтобы быстрее вернуться к максимуму.", "The account is 15% below its peak. The system is the same: 40% winners, 2R wins. The trader wants to double the risk per trade to get back to the peak faster.")],
      prompt: l("Что верно об удвоении риска в просадке?", "What is true of doubling risk in a drawdown?"),
      choices: [
        ch("a", "Это повышает вероятность ещё более глубокой просадки; многие планы в просадке, наоборот, снижают риск", "It raises the probability of an even deeper drawdown; many plans reduce risk in a drawdown instead", "Верно: больший риск ускоряет и восстановление, и дальнейшее падение.", "Right: more risk speeds up both recovery and further falls."),
        ch("b", "Разумно: восстановление пойдёт вдвое быстрее", "Sensible: recovery will be twice as fast", "Только если следующие сделки будут прибыльными, а это неизвестно.", "Only if the next trades win, which is unknown."),
        ch("c", "Неважно: риск на сделку не влияет на просадку", "It does not matter: risk per trade does not affect drawdown", "Влияет напрямую: просадка после n убытков = 1 − (1 − r)ⁿ.", "It does, directly: the drawdown after n losses = 1 − (1 − r)ⁿ."),
      ],
      correct: ["a"],
      explanation: l("Риск выбирают заранее — исходя из серии убытков, которую вы выдержите психологически и по лимитам, а не из желания быстрее отыграться.", "Risk is chosen in advance — from the losing streak you can withstand mentally and within limits, not from a wish to win back faster."),
    },
  ],
};
