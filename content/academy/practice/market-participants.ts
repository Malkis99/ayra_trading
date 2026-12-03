import type { PracticeSet } from "../types";
import { ch, l } from "./h";

export const practice: PracticeSet = {
  topic: "topic_market_participants",
  version: "1.0",
  reviewedAt: "2026-12-03",
  tasks: [
    {
      id: "pr-market-participants-01", kind: "single", section: "meeting-point",
      context: [l("Котировка EUR/USD у вашего брокера: bid 1,0850 / ask 1,0852.", "Your broker's EUR/USD quote: bid 1.0850 / ask 1.0852.")],
      prompt: l("По какой цене обычно исполнится ваша рыночная покупка?", "At what price does your market buy usually fill?"),
      choices: [
        ch("a", "1,0850", "1.0850", "Это bid — цена, по которой готовы купить у вас. По ней исполняется продажа.", "That is the bid — the price others will pay you. A sale fills there."),
        ch("b", "1,0851 — середина между bid и ask", "1.0851 — the midpoint of bid and ask", "Середина удобна для графика, но сделку по ней никто не предлагает.", "The midpoint is handy for a chart, but nobody offers to trade at it."),
        ch("c", "1,0852 или около неё", "1.0852 or close to it", "Верно: покупка по рынку забирает предложение продавцов — ask. На быстром рынке цена может немного отличаться.", "Right: a market buy takes the sellers' offer — the ask. In a fast market the fill can differ slightly."),
        ch("d", "По последней цене на графике", "At the last price on the chart", "График часто строится по bid или по последней сделке; цена вашего исполнения — ask.", "The chart is often drawn from the bid or the last trade; your fill is at the ask."),
      ],
      correct: ["c"],
      explanation: l("Покупатель платит цену продавца (ask), продавец получает цену покупателя (bid). Разница — спред, поэтому сразу после входа позиция обычно в небольшом минусе.",
        "A buyer pays the seller's price (ask), a seller gets the buyer's price (bid). The gap is the spread, which is why a position usually starts slightly negative."),
    },
    {
      id: "pr-market-participants-02", kind: "numeric", section: "price-moves",
      context: [
        l("Предложения на продажу: 1,1002 — 1 лот, 1,1003 — 2 лота, 1,1004 — 3 лота.", "Offers to sell: 1.1002 — 1 lot, 1.1003 — 2 lots, 1.1004 — 3 lots."),
        l("Приходит рыночная покупка на 4 лота; других заявок нет.", "A 4-lot market buy arrives; no other orders come in."),
      ],
      prompt: l("Какой станет лучшая цена продажи (ask) после этой покупки?", "What is the best ask after this buy?"),
      answer: 1.1004, tolerance: 0.00001, decimals: 4, unit: l("", ""),
      solution: [
        l("Покупка забирает 1 лот по 1,1002 и 2 лота по 1,1003 — уже 3 лота.", "The buy takes 1 lot at 1.1002 and 2 lots at 1.1003 — 3 lots so far."),
        l("Оставшийся 1 лот берётся по 1,1004; там остаётся 2 лота.", "The last lot is taken at 1.1004; 2 lots remain there."),
        l("Лучший ask теперь 1,1004.", "The best ask is now 1.1004."),
      ],
      traps: [{ value: 1.1003, feedback: l("Уровень 1,1003 полностью выкуплен: там было 2 лота, а покупке нужно было больше.", "The 1.1003 level was bought out: it had 2 lots and the buy needed more.") }],
      explanation: l("Цена растёт не потому, что её «подняли», а потому, что покупка забрала все предложения на прежних уровнях.", "The price rises not because someone «lifted» it but because the buy took every offer at the earlier levels."),
    },
    {
      id: "pr-market-participants-03", kind: "multiple", section: "venues",
      prompt: l("Что верно для спот-рынка валют (Forex) как внебиржевого рынка?", "What is true of spot foreign exchange (Forex) as an over-the-counter market?"),
      choices: [
        ch("a", "Котировка и спред у двух брокеров могут отличаться", "Two brokers may show different quotes and spreads", "Верно: у каждого поставщика своя котировка.", "Right: each provider quotes its own price."),
        ch("b", "Все сделки проходят через один публичный стакан", "All trades go through one public order book", "Нет: сделки заключаются между банками, дилерами и их клиентами, единой книги заявок нет.", "No: trades happen between banks, dealers and their clients; there is no single order book."),
        ch("c", "«Объём» в терминале обычно показывает данные брокера или число тиков", "Terminal «volume» usually shows the broker's data or a tick count", "Верно: единого публичного объёма у внебиржевого рынка нет.", "Right: an OTC market has no single public volume."),
        ch("d", "Цена у всех поставщиков обязана совпадать", "Every provider's price must be the same", "Нет: цены близки, потому что поставщики конкурируют, но не обязаны совпадать.", "No: prices stay close because providers compete, but they need not match."),
      ],
      correct: ["a", "c"],
      explanation: l("На внебиржевом рынке нет единой котировки и единого объёма. Поэтому сравнивают спред и качество исполнения у своего брокера, а «объём» в терминале читают осторожно.",
        "An OTC market has no single quote and no single volume. So you compare your broker's spread and execution quality and read terminal «volume» with care."),
    },
    {
      id: "pr-market-participants-04", kind: "single", section: "venues",
      context: [l("Два трейдера купили одну и ту же американскую акцию в одну секунду, но по немного разным ценам.", "Two traders bought the same US stock in the same second, at slightly different prices.")],
      prompt: l("Какое объяснение возможно?", "Which explanation is possible?"),
      choices: [
        ch("a", "Это невозможно: у биржевой акции одна цена для всех", "It is impossible: an exchange-listed stock has one price for everyone", "Одна бумага торгуется на многих площадках, у каждой своя книга заявок.", "One stock trades on many venues, each with its own order book."),
        ch("b", "Брокеры могли направить заявки на разные площадки", "The brokers may have routed the orders to different venues", "Верно: торговля акциями в США распределена между биржами, альтернативными системами и брокерами-дилерами.", "Right: US equity trading is spread across exchanges, alternative systems and broker-dealers."),
        ch("c", "Один из них точно ошибся при вводе ордера", "One of them must have entered the order wrongly", "Ошибка возможна, но разные цены объясняются и без неё.", "A mistake is possible, but different prices are explained without one."),
      ],
      correct: ["b"],
      explanation: l("«Одна цена для всех» — упрощение. Цена исполнения зависит от площадки, куда брокер направил заявку, и от заявок в её книге в этот момент.",
        "«One price for everyone» is a simplification. A fill depends on where the broker routed the order and what was in that venue's book at the moment."),
    },
    {
      id: "pr-market-participants-05", kind: "scenario", section: "participants",
      context: [l("Компания-импортёр каждый месяц покупает крупную сумму евро для оплаты поставок. В день её покупки EUR/USD растёт. Трейдер пишет: «Крупный игрок что-то знает — покупаю».",
        "An importer buys a large amount of euros every month to pay suppliers. On its buying day EUR/USD rises. A trader writes: «A big player knows something — I'm buying».")],
      prompt: l("Какая оценка этой записи наиболее обоснована?", "Which assessment of this note is best grounded?"),
      choices: [
        ch("a", "Покупка могла быть нужна для платежа, а не из-за прогноза; движение само по себе не говорит о скрытом знании", "The buying may have been for a payment, not a forecast; the move alone shows no hidden knowledge", "Верно: у участников разные цели — хеджирование, платежи, ребалансировка, спекуляция.", "Right: participants have different goals — hedging, payments, rebalancing, speculation."),
        ch("b", "Запись верна: крупные покупки всегда означают, что цена пойдёт выше", "The note is right: large buying always means price will go higher", "«Всегда» не подтверждается: покупатель мог закончить покупку, и цена — вернуться.", "«Always» is not supported: the buyer may be done, and the price may come back."),
        ch("c", "Запись верна, если покупка была действительно крупной", "The note is right if the buying was truly large", "Размер покупки ничего не говорит о её причине.", "The size of the buying says nothing about its reason."),
      ],
      correct: ["a"],
      explanation: l("Цена — сумма заявок участников с разными целями. Решение о сделке принимается по вашему плану, а не по догадке о чужих намерениях.",
        "Price is the sum of orders from participants with different goals. A trade decision follows your plan, not a guess about others' intentions."),
    },
    {
      id: "pr-market-participants-06", kind: "mistake", section: "broker",
      context: [
        l("1. Выбрал брокера по рекламе «спред от 0».", "1. Chose a broker for its «spreads from 0» ad."),
        l("2. Прочитал политику исполнения заявок (order execution policy).", "2. Read the order execution policy."),
        l("3. Решил, что раз на графике 1,0850, то куплю по 1,0850.", "3. Decided that since the chart shows 1.0850, I will buy at 1.0850."),
        l("4. Проверил типичный спред в часы, когда торгую.", "4. Checked the typical spread at the hours I trade."),
      ],
      prompt: l("Какие пункты записи — ошибки?", "Which points of the note are mistakes?"),
      choices: [
        ch("a", "Пункт 1", "Point 1", "Ошибка: рекламное «от 0» — лучший случай, а не типичный спред.", "A mistake: an advertised «from 0» is the best case, not the typical spread."),
        ch("b", "Пункт 2", "Point 2", "Не ошибка: так вы узнаёте, куда и как исполняются ваши заявки.", "Not a mistake: that is how you learn where and how your orders are executed."),
        ch("c", "Пункт 3", "Point 3", "Ошибка: покупка по рынку исполняется по ask, а график часто строится по bid.", "A mistake: a market buy fills at the ask, while the chart is often drawn from the bid."),
        ch("d", "Пункт 4", "Point 4", "Не ошибка: спред меняется в течение дня, важен тот, при котором вы торгуете.", "Not a mistake: the spread changes during the day, and the one you trade at is what counts."),
      ],
      correct: ["a", "c"],
      explanation: l("Частный трейдер выходит на рынок через брокера, поэтому условия брокера — часть вашей торговли: спред в ваши часы, порядок исполнения, цена входа по ask и выхода по bid.",
        "A retail trader reaches the market through a broker, so the broker's terms are part of your trading: the spread at your hours, execution policy, entry at the ask and exit at the bid."),
    },
  ],
};
