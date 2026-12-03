import type { Material } from "../types";
import { l } from "./l";

export const material: Material = {
  topic: "topic_drawdown",
  version: "1.1",
  reviewedAt: "2026-12-03",
  outcomes: [
    l("Понять, почему серии убытков неизбежны даже у прибыльной системы", "Understand why losing streaks are inevitable even for a profitable system"),
    l("Посчитать просадку после серии убытков и прирост, нужный для восстановления", "Work out the drawdown after a losing streak and the gain needed to recover"),
    l("Увидеть, как риск на сделку меняет вероятность глубокой просадки", "See how risk per trade changes the probability of a deep drawdown"),
  ],
  sections: [
    {
      id: "streaks",
      title: l("Серии убытков неизбежны", "Losing streaks are inevitable"),
      blocks: [
        { kind: "p", text: l(
          "Даже если система в среднем прибыльна, убыточные сделки идут не по очереди, а сериями. Это свойство случайности, а не признак того, что «рынок против вас».",
          "Even when a system is profitable on average, losing trades come not in turn but in streaks. That is a property of randomness, not a sign that «the market is against you».") },
        { kind: "claim", claim: "method", text: l(
          "Расчёты ниже — для упрощённой модели: сделки независимы, доля прибыльных постоянна. Реальные результаты могут быть хуже — например, если условия рынка меняются.",
          "The calculations below use a simplified model: trades are independent and the win rate is constant. Real results can be worse — for example, when market conditions change.") },
        { kind: "table", caption: l("Вероятность хотя бы одной серии убытков подряд за 100 сделок (точный расчёт)", "Probability of at least one losing streak in 100 trades (exact calculation)"),
          head: [l("Доля прибыльных", "Win rate"), l("Серия ≥ 5", "Streak ≥ 5"), l("Серия ≥ 8", "Streak ≥ 8")], rows: [
            [l("50%", "50%"), l("81,0%", "81.0%"), l("17,0%", "17.0%")],
            [l("40%", "40%"), l("97,6%", "97.6%"), l("49,0%", "49.0%")],
          ] },
        { kind: "p", text: l(
          "При 40% прибыльных серия из пяти убытков подряд за 100 сделок почти неизбежна, а из восьми — примерно как бросок монеты. План должен заранее учитывать такие серии.",
          "With a 40% win rate a streak of five losses in 100 trades is almost certain, and one of eight is roughly a coin toss. The plan must allow for such streaks in advance.") },
      ],
    },
    {
      id: "drawdown",
      title: l("Просадка и восстановление", "Drawdown and recovery"),
      blocks: [
        { kind: "definition", term: l("Просадка", "Drawdown"), text: l(
          "Снижение счёта от предыдущего максимума, в процентах. Максимальная просадка — самое глубокое такое снижение за период.",
          "The fall of the account from its previous peak, in percent. Maximum drawdown is the deepest such fall over a period.") },
        { kind: "formula", text: l("Нужный прирост = просадка ÷ (1 − просадка)", "Gain needed = drawdown ÷ (1 − drawdown)") },
        { kind: "figure", figure: "drawdown-recovery", caption: l(
          "Чем глубже просадка, тем непропорционально больше нужно заработать, чтобы вернуться к максимуму.",
          "The deeper the drawdown, the disproportionately more you must earn to get back to the peak.") },
        { kind: "table", head: [l("Просадка", "Drawdown"), l("Нужно заработать", "Gain needed")], rows: [
          [l("10%", "10%"), l("11,1%", "11.1%")],
          [l("20%", "20%"), l("25%", "25%")],
          [l("30%", "30%"), l("42,9%", "42.9%")],
          [l("50%", "50%"), l("100%", "100%")],
          [l("80%", "80%"), l("400%", "400%")],
        ] },
      ],
    },
    {
      id: "risk-size",
      title: l("Риск на сделку решает глубину просадки", "Risk per trade decides how deep the drawdown gets"),
      blocks: [
        { kind: "formula", text: l("Просадка после n убытков подряд = 1 − (1 − r)ⁿ", "Drawdown after n losses in a row = 1 − (1 − r)ⁿ"),
          note: l("r — плановый риск: доля счёта до стопа в каждой сделке. Если стопы исполняются с проскальзыванием, фактическая просадка будет глубже.", "r is the planned risk: the share of the account to the stop on each trade. If stops fill with slippage, the actual drawdown will be deeper.") },
        { kind: "table", caption: l("10 убытков подряд", "10 losses in a row"), head: [l("Риск на сделку", "Risk per trade"), l("Просадка", "Drawdown")], rows: [
          [l("1%", "1%"), l("9,6%", "9.6%")],
          [l("2%", "2%"), l("18,3%", "18.3%")],
          [l("5%", "5%"), l("40,1%", "40.1%")],
        ] },
        { kind: "p", text: l(
          "Одна и та же серия при риске 1% — неприятность, при 5% — почти половина счёта, после которой для возврата нужно заработать около 67%.",
          "The same streak at 1% risk is a nuisance; at 5% it is nearly half the account, after which you need to earn about 67% to get back.") },
      ],
    },
    {
      id: "ruin",
      title: l("Риск разорения", "Risk of ruin"),
      blocks: [
        { kind: "definition", term: l("Риск разорения", "Risk of ruin"), text: l(
          "Вероятность, что счёт упадёт до уровня, после которого вы прекращаете торговлю (например, половина депозита или лимит проп-компании). Здесь «разорение» — падение до 50% от начального счёта.",
          "The probability that the account falls to a level at which you stop trading (for example, half the deposit or a prop firm's limit). Here «ruin» means falling to 50% of the starting account.") },
        { kind: "example", title: l("Прибыльная система, разный риск", "A profitable system, different risk"),
          steps: [
            l("Система: 40% прибыльных, цель 2R — ожидание положительное (+0,2R на сделку).", "System: 40% winners, 2R target — positive expectancy (+0.2R per trade)."),
            l("Вероятность хотя бы раз упасть до 50% от начального счёта за 200 сделок (точный расчёт по модели):", "Probability of falling to 50% of the starting account at least once within 200 trades (exact model calculation):"),
            l("риск 1% — менее 0,1%; риск 2% — около 0,1%; риск 5% — 10,7%; риск 10% — 43,3%.", "1% risk — under 0.1%; 2% risk — about 0.1%; 5% risk — 10.7%; 10% risk — 43.3%."),
          ],
          result: l("Даже положительное ожидание не спасает от разорения при слишком большом риске на сделку.", "Even positive expectancy does not save you from ruin when the risk per trade is too large.") },
        { kind: "details", summary: l("Как считалась таблица", "How the numbers were calculated"), blocks: [
          { kind: "p", text: l(
            "Перебраны все последовательности выигрышей и проигрышей за 200 сделок с их вероятностями. Каждая сделка меняет счёт на +2r или −r от текущего значения: убыток всегда ровно плановый, без проскальзывания и гэпов. Учитывается момент, когда счёт впервые опускается до 50%. Это модель: в реальности результаты сделок не одинаковы и не независимы.",
            "Every sequence of wins and losses over 200 trades was enumerated with its probability. Each trade changes the account by +2r or −r of its current value: every loss is exactly the planned one, with no slippage or gaps. The moment the account first drops to 50% is counted. This is a model: in reality trade results are neither identical nor independent.") },
        ] },
      ],
    },
  ],
  mistakes: [
    { mistake: l("Менять систему после 4–5 убытков подряд", "Changing the system after 4–5 losses in a row"),
      instead: l("Такие серии нормальны даже для прибыльной системы. Оценивайте её на большой выборке.", "Such streaks are normal even for a profitable system. Judge it on a large sample.") },
    { mistake: l("Увеличивать риск, чтобы быстрее выйти из просадки", "Raising risk to get out of a drawdown faster"),
      instead: l("Это увеличивает вероятность ещё более глубокой просадки. Многие планы, наоборот, снижают риск в просадке.", "That raises the probability of an even deeper drawdown. Many plans instead reduce risk during a drawdown.") },
    { mistake: l("Считать восстановление «зеркальным» падению", "Thinking recovery «mirrors» the fall"),
      instead: l("После −50% нужно +100%. Защищайте счёт от глубоких просадок.", "After −50% you need +100%. Protect the account from deep drawdowns.") },
    { mistake: l("Выбирать риск только по ожиданию прибыли", "Choosing risk by profit expectations alone"),
      instead: l("Сначала посчитайте, какую серию убытков выдержите психологически и по лимитам.", "First work out which losing streak you can withstand mentally and within limits.") },
  ],
  takeaways: [
    l("Серии убытков — норма даже для прибыльной системы.", "Losing streaks are normal even for a profitable system."),
    l("Восстановление требует больше, чем падение: −50% → +100%.", "Recovery takes more than the fall: −50% → +100%."),
    l("Риск на сделку определяет глубину просадки и риск разорения.", "Risk per trade decides drawdown depth and risk of ruin."),
    l("Модели упрощают реальность; закладывайте запас.", "Models simplify reality; build in a margin."),
  ],
  sources: [],
};
