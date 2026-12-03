import type { Material } from "../types";
import { l } from "./l";
import { sources } from "./sources";

export const material: Material = {
  topic: "topic_liquidity_behavior",
  version: "1.0",
  reviewedAt: "2026-12-03",
  outcomes: [
    l("Объяснить, что такое ликвидность, через спред и заявки у цены", "Explain liquidity through the spread and the orders near the price"),
    l("Отделить то, что на графике можно наблюдать, от того, что является догадкой", "Separate what can be observed on a chart from what is a guess"),
    l("Оценить популярные концепции «сбора ликвидности» как подходы, а не доказанные законы", "Treat popular «liquidity grab» concepts as approaches, not proven laws"),
    l("Сформулировать гипотезу о движении так, чтобы её можно было проверить", "Phrase a hypothesis about a move so that it can be tested"),
  ],
  sections: [
    {
      id: "liquidity",
      title: l("Что такое ликвидность", "What liquidity is"),
      blocks: [
        { kind: "definition", term: l("Ликвидность", "Liquidity"), text: l(
          "Возможность купить или продать нужный объём быстро и без заметного сдвига цены. На практике её видно по **спреду** и по **объёму заявок** рядом с текущей ценой.",
          "The ability to buy or sell the size you need quickly without moving the price much. In practice it shows in the **spread** and in the **size of orders** near the current price.") },
        { kind: "claim", claim: "fact", sources: ["secBidAsk"], text: l(
          "Спред — разница между лучшей ценой покупки (bid) и лучшей ценой продажи (ask). Узкий спред обычно означает активный рынок с большим числом заявок.",
          "The spread is the difference between the best bid and the best ask. A narrow spread usually means an active market with many orders.") },
        { kind: "claim", claim: "fact", sources: ["secStopOrders"], text: l(
          "Стоп-ордер при достижении стоп-цены становится рыночным. Поэтому если много стоп-ордеров стоит у одного уровня, его пробой может вызвать серию рыночных сделок и ускорить движение.",
          "A stop order becomes a market order when the stop price is reached. So if many stop orders sit near one level, breaking it can set off a series of market trades and speed up the move.") },
      ],
    },
    {
      id: "observable",
      title: l("Что можно наблюдать", "What you can observe"),
      blocks: [
        { kind: "table", head: [l("Наблюдаемо", "Observable"), l("Не наблюдаемо на графике", "Not observable on a chart")], rows: [
          [l("Цены и время: максимумы, минимумы, закрытия", "Prices and time: highs, lows, closes"), l("Где стоят чужие стоп-ордера и сколько их", "Where other people's stop orders sit and how many there are")],
          [l("Спред у вашего брокера", "Your broker's spread"), l("Кто купил или продал и зачем", "Who bought or sold, and why")],
          [l("Объём — на биржевых рынках", "Volume — on exchange markets"), l("Намерения «крупного игрока»", "A «big player's» intentions")],
          [l("Обновление максимума и возврат цены", "A new high followed by a return"), l("Был ли это «сбор стопов» или просто сделки", "Whether it was a «stop hunt» or just trading")],
        ] },
        { kind: "claim", claim: "fact", sources: ["bisFx2025"], text: l(
          "Спот-рынок валют внебиржевой: у него нет единого стакана и единого публичного объёма. Индикаторы «объёма» в Forex-терминале показывают данные одного поставщика или число тиков.",
          "The spot FX market is over-the-counter: it has no single order book and no single public volume. «Volume» indicators in a Forex terminal show one provider's data or a tick count.") },
      ],
    },
    {
      id: "interpretation",
      title: l("Что является интерпретацией", "What is interpretation"),
      blocks: [
        { kind: "figure", figure: "liquidity-sweep", caption: l(
          "Цена прошла выше прошлого максимума и вернулась ниже. Наблюдаемо — только это. Учебный пример.",
          "Price went above the previous high and came back below. That is all that is observable. Teaching example.") },
        { kind: "example", title: l("Один факт — несколько объяснений", "One fact, several explanations"),
          steps: [
            l("Факт: прошлый максимум 1,1050. Цена дошла до 1,1062 и за две свечи вернулась к 1,1040.", "Fact: previous high 1.1050. Price reached 1.1062 and returned to 1.1040 within two candles."),
            l("Объяснение А: над максимумом сработали стоп-ордера на покупку, после их исполнения покупатели закончились.", "Explanation A: buy stops above the high were triggered, and once they filled buyers ran out."),
            l("Объяснение Б: вышла новость, и цена отреагировала в обе стороны.", "Explanation B: a news item came out and the price reacted both ways."),
            l("Объяснение В: обычное колебание без особой причины.", "Explanation C: an ordinary fluctuation with no special cause."),
          ],
          result: l("По одному графику нельзя доказать, какое объяснение верно. Это гипотезы, а не наблюдения.", "One chart cannot prove which explanation is right. These are hypotheses, not observations.") },
        { kind: "claim", claim: "approach", text: l(
          "Концепции ICT и Smart Money (SMC) — «сбор ликвидности», «ордер-блоки», «крупный игрок» — авторские торговые подходы. Они объясняют график через намерения, которые на графике не видны.",
          "ICT and Smart Money Concepts (SMC) — «liquidity grabs», «order blocks», «the big player» — are authors' trading approaches. They explain the chart through intentions the chart does not show.") },
        { kind: "callout", tone: "warning", text: l(
          "Ни одна торговая школа — ICT, SMC, классический Price Action — не является научно доказанным способом получать прибыль. Подход можно изучать и проверять на своих данных с учётом издержек, но не принимать на веру.",
          "No trading school — ICT, SMC, classic Price Action — is a scientifically proven way to make a profit. An approach can be studied and tested on your own data including costs, but not taken on faith.") },
      ],
    },
    {
      id: "honest-hypothesis",
      title: l("Как работать с гипотезой честно", "How to work with a hypothesis honestly"),
      blocks: [
        { kind: "claim", claim: "method", text: l(
          "Сначала запишите наблюдение, потом гипотезу, потом условие, при котором она неверна. Только после этого — решение о сделке.",
          "First write down the observation, then the hypothesis, then the condition under which it is wrong. Only then decide on a trade.") },
        { kind: "list", ordered: true, items: [
          l("Наблюдение: «Цена обновила максимум 1,1050 на 12 пунктов и закрылась ниже».", "Observation: «Price exceeded the 1.1050 high by 12 pips and closed below it»."),
          l("Гипотеза: «Покупатели выше максимума закончились, возможна продажа».", "Hypothesis: «Buyers above the high are exhausted, a sale may follow»."),
          l("Опровержение: «Закрытие выше 1,1062 — гипотеза неверна».", "Refutation: «A close above 1.1062 means the hypothesis is wrong»."),
          l("Риск и размер — по правилам плана, не по уверенности в гипотезе.", "Risk and size follow the plan's rules, not your confidence in the hypothesis."),
          l("Запись в журнал и проверка на истории, сколько раз такая ситуация повторялась и чем заканчивалась.", "A journal entry and a check on history: how often the situation occurred and how it ended."),
        ] },
      ],
    },
  ],
  mistakes: [
    { mistake: l("Подавать догадку как наблюдение: «здесь собрали стопы»", "Presenting a guess as an observation: «stops were hunted here»"),
      instead: l("Говорите, что видно: «цена обновила максимум и вернулась». Объяснение — отдельно, как гипотеза.", "Say what you see: «price made a new high and came back». The explanation comes separately, as a hypothesis.") },
    { mistake: l("Объяснять каждое движение задним числом", "Explaining every move in hindsight"),
      instead: l("Объяснение после факта всегда найдётся. Ценность имеет только правило, заданное до движения.", "An after-the-fact explanation can always be found. Only a rule set before the move has value.") },
    { mistake: l("Считать модную концепцию доказанной, раз её используют многие", "Assuming a popular concept is proven because many use it"),
      instead: l("Популярность не доказывает прибыльность. Проверяйте подход на данных с учётом спреда и проскальзывания.", "Popularity does not prove profitability. Test the approach on data including spread and slippage.") },
    { mistake: l("Доверять «объёму» в Forex-терминале как объёму всего рынка", "Trusting «volume» in a Forex terminal as the whole market's volume"),
      instead: l("Это данные одного поставщика или тики. Делайте выводы осторожно.", "It is one provider's data or ticks. Draw conclusions carefully.") },
  ],
  takeaways: [
    l("Ликвидность видна по спреду и заявкам у цены.", "Liquidity shows in the spread and the orders near the price."),
    l("На графике наблюдаемы цены и время; намерения участников — нет.", "Prices and time are observable on a chart; participants' intentions are not."),
    l("ICT, SMC и Price Action — подходы, а не доказанные законы рынка.", "ICT, SMC and Price Action are approaches, not proven market laws."),
    l("Честный анализ: наблюдение → гипотеза → условие опровержения → проверка.", "Honest analysis: observation → hypothesis → refutation condition → test."),
  ],
  sources: sources("secBidAsk", "secStopOrders", "bisFx2025"),
};
