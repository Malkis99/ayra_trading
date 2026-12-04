import type { PracticeSet } from "../types";
import { ch, l } from "./h";

export const practice: PracticeSet = {
  topic: "topic_liquidity_behavior",
  version: "1.1",
  reviewedAt: "2026-12-03",
  tasks: [
    {
      id: "pr-liquidity-behavior-01", kind: "single", section: "interpretation",
      prompt: l("Какая запись — наблюдение, а не интерпретация?", "Which note is an observation rather than an interpretation?"),
      choices: [
        ch("a", "«Крупный игрок собрал стопы над максимумом»", "«A big player hunted the stops above the high»", "Где стояли стопы и кто торговал, на графике не видно — это гипотеза.", "Where stops sat and who traded is not visible on a chart — it is a hypothesis."),
        ch("b", "«Покупатели над максимумом закончились»", "«Buyers above the high ran out»", "Это объяснение движения, а не то, что видно.", "That explains the move; it is not what you see."),
        ch("c", "«Цена превысила максимум 1,3050 на 8 пунктов и закрылась ниже него»", "«Price exceeded the 1.3050 high by 8 pips and closed below it»", "Верно: цены и время наблюдаемы и проверяемы.", "Right: prices and time are observable and checkable."),
        ch("d", "«Умные деньги начали распродажу»", "«Smart money started selling»", "Это язык подхода SMC, а не наблюдение.", "That is the language of the SMC approach, not an observation."),
      ],
      correct: ["c"],
      explanation: l("Сначала записывают то, что видно: цены и время. Объяснение — отдельно, как гипотеза с условием, при котором она неверна.", "First write down what is visible: prices and time. The explanation comes separately, as a hypothesis with a condition that would make it wrong."),
    },
    {
      id: "pr-liquidity-behavior-02", kind: "multiple", section: "observable",
      prompt: l("Что трейдер Forex может наблюдать сам, без догадок?", "What can a Forex trader observe directly, without guessing?"),
      choices: [
        ch("a", "Максимумы, минимумы и закрытия свечей", "Candle highs, lows and closes", "Верно.", "Right."),
        ch("b", "Где стоят чужие стоп-ордера и сколько их", "Where other people's stop orders sit and how many", "Нет: книги заявок брокеров и банков закрыты, а единого стакана у Forex нет.", "No: brokers' and banks' order books are private, and Forex has no single order book."),
        ch("c", "Спред у своего брокера", "Your own broker's spread", "Верно.", "Right."),
        ch("d", "Весь объём сделок рынка в реальном времени", "The whole market's volume in real time", "Нет: у внебиржевого рынка нет единого публичного объёма в реальном времени.", "No: an OTC market has no single public real-time volume."),
      ],
      correct: ["a", "c"],
      explanation: l("Граница между наблюдаемым и догадкой определяет, какие выводы можно проверить. Всё, что за ней, — гипотеза.", "The line between the observable and a guess decides which conclusions can be checked. Everything beyond it is a hypothesis."),
    },
    {
      id: "pr-liquidity-behavior-03", kind: "scenario", section: "liquidity",
      context: [l("Спред у брокера узкий — 0,2 пункта. По лучшему ask продают 1 лот, на каждом следующем уровне — ещё по 1 лоту, каждый на 0,3 пункта дороже. Вы покупаете 5 лотов по рынку.",
        "Your broker's spread is narrow — 0.2 pip. 1 lot is offered at the best ask, and 1 more lot at each next level, each 0.3 pip higher. You buy 5 lots at market.")],
      prompt: l("Чего разумно ожидать?", "What is reasonable to expect?"),
      choices: [
        ch("a", "Исполнения по лучшему ask: спред узкий, значит рынок глубокий", "A fill at the best ask: the spread is narrow, so the market is deep", "Узкий спред — это цена небольшой сделки, он не гарантирует глубины.", "A narrow spread is the cost of a small trade; it does not guarantee depth."),
        ch("b", "Заявка может пройти по нескольким уровням, средняя цена — хуже лучшего ask", "The order may go through several levels, with an average price worse than the best ask", "Верно: спред и глубина — разные измерения ликвидности.", "Right: spread and depth are different measures of liquidity."),
        ch("c", "Заявку не исполнят, пока не появятся новые продавцы", "The order will not fill until new sellers appear", "Рыночная заявка исполняется по доступным уровням, пусть и дороже.", "A market order fills at the available levels, even at a worse price."),
      ],
      correct: ["b"],
      explanation: l("Ликвидность видна по двум признакам — спреду и объёму заявок у цены. Один не заменяет другой.", "Liquidity shows in two signs — the spread and the size of orders near the price. One does not replace the other."),
    },
    {
      id: "pr-liquidity-behavior-04", kind: "single", section: "honest-hypothesis",
      context: [l("Наблюдение: цена превысила максимум 1,3050, дошла до 1,3058 и закрылась на 1,3040.", "Observation: price went above the 1.3050 high, reached 1.3058 and closed at 1.3040.")],
      prompt: l("Какая гипотеза записана так, что её можно проверить?", "Which hypothesis is written so that it can be tested?"),
      choices: [
        ch("a", "«Возможна продажа; гипотеза неверна, если свеча закроется выше 1,3058»", "«A sale may follow; the hypothesis is wrong if a candle closes above 1.3058»", "Верно: есть условие опровержения, проверяемое по цене.", "Right: it has a refutation condition checkable by price."),
        ch("b", "«Рынок явно хочет вниз»", "«The market clearly wants to go down»", "Неясно, что докажет обратное, — проверить нельзя.", "It is unclear what would prove it wrong — it cannot be tested."),
        ch("c", "«Сняли ликвидность, теперь пойдёт вниз»", "«Liquidity was taken, now it will fall»", "Это догадка без условия опровержения, поданная как факт.", "A guess without a refutation condition, presented as fact."),
      ],
      correct: ["a"],
      explanation: l("Честная схема: наблюдение → гипотеза → условие опровержения → проверка на истории. Риск и объём — по плану, а не по уверенности в гипотезе. Если цена потом пойдёт вниз, это не подтверждает «покупатели закончились» — гипотеза лишь не опровергнута.",
        "The honest scheme: observation → hypothesis → refutation condition → test on history. Risk and size follow the plan, not your confidence in the hypothesis. If price then falls, that does not confirm «buyers ran out» — the hypothesis is only not refuted."),
    },
    {
      id: "pr-liquidity-behavior-05", kind: "single", section: "interpretation",
      prompt: l("Как в AYRA предлагают относиться к концепциям «сбора ликвидности» (ICT, SMC)?", "How does AYRA suggest treating «liquidity grab» concepts (ICT, SMC)?"),
      choices: [
        ch("a", "Как к доказанному закону поведения цены", "As a proven law of price behaviour", "Ни одна школа не гарантирует прибыли, и её объяснения намерений на графике не видны.", "No school guarantees a profit, and its explanations of intent are not visible on a chart."),
        ch("b", "Как к заведомо ложным идеям, которые нельзя использовать", "As false ideas that must not be used", "Урок этого не утверждает: правила подхода можно изучать и проверять.", "The lesson does not say that: an approach's rules can be studied and tested."),
        ch("c", "Как к торговому подходу: сформулировать правила и проверить их на своих данных с издержками", "As a trading approach: state its rules and test them on your own data including costs", "Верно: в том числе на периоде, на котором правила не подбирались.", "Right: including a period the rules were not fitted on."),
        ch("d", "Как к верным идеям, раз ими пользуются многие трейдеры", "As correct ideas, since many traders use them", "Популярность не доказывает прибыльность.", "Popularity does not prove profitability."),
      ],
      correct: ["c"],
      explanation: l("Отдельные механизмы изучались — например, скопление ордеров у круглых чисел, — но это не доказывает, что школа целиком прибыльна после издержек.",
        "Individual mechanisms have been studied — for example, orders clustering at round numbers — but that does not show a whole school is profitable after costs."),
    },
    {
      id: "pr-liquidity-behavior-06", kind: "mistake", section: "honest-hypothesis",
      context: [
        l("«Сегодня над максимумом сняли стопы — значит, крупный игрок продаёт.", "«Today the stops above the high were hunted — so a big player is selling."),
        l("Уверен на 100%, поэтому риск 3% вместо моего 1%.", "I'm 100% sure, so 3% risk instead of my usual 1%."),
        l("Где моя идея неверна — не думал, это очевидно.", "Where my idea is wrong — didn't think about it, it's obvious."),
        l("Вход и стоп записал в журнал».", "Entry and stop recorded in the journal»."),
      ],
      prompt: l("Какие ошибки в этой записи?", "Which mistakes are in this note?"),
      choices: [
        ch("a", "Догадка подана как наблюдение", "A guess is presented as an observation", "Верно: «сняли стопы» и «крупный игрок продаёт» не видны на графике.", "Right: «stops were hunted» and «a big player is selling» are not visible on a chart."),
        ch("b", "Риск выбран по уверенности, а не по плану", "Risk is chosen by confidence, not by plan", "Верно: риск и размер — по правилам плана.", "Right: risk and size follow the plan's rules."),
        ch("c", "Нет условия, при котором гипотеза неверна", "There is no condition that makes the hypothesis wrong", "Верно: без него гипотезу нельзя проверить.", "Right: without it the hypothesis cannot be tested."),
        ch("d", "Вход и стоп записаны в журнал", "Entry and stop are recorded in the journal", "Это не ошибка — это полезная часть процесса.", "Not a mistake — a useful part of the process."),
      ],
      correct: ["a", "b", "c"],
      explanation: l("Ошибка не в выборе направления, а в том, что гипотеза стала «фактом», а уверенность — размером позиции.", "The mistake is not the direction chosen but that a hypothesis became a «fact» and confidence became position size."),
    },
  ],
};
