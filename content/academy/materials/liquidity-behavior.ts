import type { Material } from "../types";
import { l } from "./l";
import { sources } from "./sources";

export const material: Material = {
  topic: "topic_liquidity_behavior",
  version: "1.1",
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
        { kind: "p", text: l(
          "Это два разных измерения. **Спред** — разница между лучшим ask и лучшим bid — показывает цену немедленной сделки небольшого объёма. **Глубина** — сколько заявок стоит у цены — показывает, какой объём пройдёт без заметного сдвига. Узкий спред не гарантирует глубины: за лучшей ценой может стоять мало заявок (см. пример в теме об ордерах).",
          "These are two different measures. The **spread** — the gap between the best ask and the best bid — shows the cost of an immediate small trade. **Depth** — how many orders sit near the price — shows how much size goes through without a noticeable move. A narrow spread does not guarantee depth: there may be few orders behind the best price (see the example in the order types topic).") },
        { kind: "claim", claim: "fact", sources: ["secStopOrders"], text: l(
          "Стоп-ордер при достижении стоп-цены становится рыночным.",
          "A stop order becomes a market order when the stop price is reached.") },
        { kind: "claim", claim: "fact", sources: ["osler2001"], text: l(
          "По данным крупного валютного дилера заявки стоп-лосс и тейк-профит заметно скапливаются у круглых чисел (Ослер, ФРБ Нью-Йорка, 2001).",
          "In data from a large foreign exchange dealer, stop-loss and take-profit orders clustered strongly at round numbers (Osler, New York Fed, 2001).") },
        { kind: "claim", claim: "fact", sources: ["osler2002"], text: l(
          "Ослер (2002) нашла на валютном рынке свидетельства, что стоп-лосс ордера способствуют быстрым самоусиливающимся движениям — «ценовым каскадам» — у уровней, где такие ордера скапливаются. Результаты значимы на горизонте часов, но не дней.",
          "Osler (2002) found evidence in currency markets that stop-loss orders contribute to rapid, self-reinforcing moves — «price cascades» — at levels where such orders cluster. The results are significant over hours, not days.") },
        { kind: "claim", claim: "interpretation", text: l(
          "Это не значит, что каждый пробой максимума — «сбор стопов»: где стоят чужие ордера, на графике не видно.",
          "This does not mean every break of a high is a «stop hunt»: the chart does not show where other people's orders sit.") },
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
        { kind: "claim", claim: "fact", sources: ["bisFxCommentary2025"], text: l(
          "Банк международных расчётов описывает валютный рынок как внебиржевой (OTC) и измеряет его оборот опросом банков и дилеров раз в три года.",
          "The Bank for International Settlements describes the foreign exchange market as over-the-counter (OTC) and measures its turnover by a survey of banks and dealers every three years.") },
        { kind: "claim", claim: "interpretation", text: l(
          "Поэтому у Forex нет единого публичного объёма в реальном времени. Индикатор «объёма» в терминале обычно показывает данные вашего поставщика или число изменений цены (тиков) — что именно, уточните у брокера.",
          "So Forex has no single public real-time volume. A «volume» indicator in a terminal usually shows your provider's data or the number of price changes (ticks) — check with your broker which.") },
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
          "Ни одна торговая школа — ICT, SMC, классический Price Action — не гарантирует прибыли. Отдельные механизмы изучались (например, скопление ордеров у круглых чисел), но это не доказывает, что школа целиком прибыльна после издержек. Конкретные правила подхода можно проверять на своих данных, в том числе на периоде, на котором они не подбирались, — но не принимать на веру.",
          "No trading school — ICT, SMC, classic Price Action — guarantees a profit. Individual mechanisms have been studied (for example, orders clustering at round numbers), but that does not show a whole school is profitable after costs. A school's specific rules can be tested on your own data, including a period they were not fitted on — but not taken on faith.") },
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
  sources: sources("secStopOrders", "osler2001", "osler2002", "bisFxCommentary2025"),
};
