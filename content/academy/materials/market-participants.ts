import type { Material } from "../types";
import { l } from "./l";
import { sources } from "./sources";

export const material: Material = {
  topic: "topic_market_participants",
  version: "1.1",
  reviewedAt: "2026-12-03",
  outcomes: [
    l("Объяснить, как на рынке встречаются покупатели и продавцы и что такое bid и ask", "Explain how buyers and sellers meet in a market and what bid and ask mean"),
    l("Отличить биржевой рынок от внебиржевого и понять, что это меняет для вас", "Tell an exchange from an over-the-counter market and see what that changes for you"),
    l("Назвать основных участников рынка и их цели", "Name the main market participants and their goals"),
    l("Понять, почему цена — итог многих заявок, а не решение одного участника", "Understand why price is the result of many orders, not one participant's decision"),
  ],
  sections: [
    {
      id: "meeting-point",
      title: l("Рынок — место встречи заявок", "A market is where orders meet"),
      blocks: [
        { kind: "p", text: l(
          "Финансовый рынок сводит тех, кто хочет купить актив, с теми, кто хочет его продать. Каждая сделка — это встреча двух заявок: покупатель соглашается с ценой продавца или продавец — с ценой покупателя.",
          "A financial market brings together those who want to buy an asset and those who want to sell it. Every trade is two orders meeting: the buyer accepts the seller's price, or the seller accepts the buyer's.") },
        { kind: "definition", term: l("Bid и ask", "Bid and ask"), text: l(
          "**Bid** — лучшая цена, по которой сейчас готовы купить. **Ask** (offer) — лучшая цена, по которой сейчас готовы продать. Разница между ними — **спред**.",
          "**Bid** is the best price someone is willing to pay right now. **Ask** (offer) is the best price someone is willing to sell at. The difference between them is the **spread**.") },
        { kind: "claim", claim: "fact", sources: ["secOrderTypes"], text: l(
          "Покупка «по рынку» обычно исполняется по цене продавцов (ask) или около неё, продажа — по цене покупателей (bid) или около неё.",
          "Buying «at market» generally fills at or near the sellers' price (ask), selling at or near the buyers' price (bid).") },
        { kind: "p", text: l(
          "Поэтому сразу после входа позиция обычно показывает небольшой минус на размер спреда: закрыть покупку можно только продажей по bid.",
          "That is why a position usually shows a small loss the size of the spread right after entry: a long can only be closed by selling at the bid.") },
      ],
    },
    {
      id: "venues",
      title: l("Биржа и внебиржевой рынок", "Exchange and over-the-counter"),
      blocks: [
        { kind: "table", head: [l("", ""), l("Биржевой рынок", "Exchange"), l("Внебиржевой рынок (OTC)", "Over-the-counter (OTC)")], rows: [
          [l("Где сделки", "Where trades happen"), l("В книге заявок (стакане) конкретной биржи", "In the order book of a particular exchange"), l("Напрямую между банками, дилерами и их клиентами", "Directly between banks, dealers and their clients")],
          [l("Цена", "Price"), l("Котировки и сделки площадки публичны; у одного инструмента может быть несколько площадок", "The venue's quotes and trades are public; one instrument can trade on several venues"), l("У каждого поставщика своя котировка", "Each provider quotes its own price")],
          [l("Объём сделок", "Traded volume"), l("Публикуют площадки", "Published by the venues"), l("Единого публичного объёма нет", "No single public volume")],
          [l("Примеры", "Examples"), l("Биржевой фьючерс — обычно на бирже, где он обращается; акции — часто на нескольких площадках", "An exchange-traded future — usually on the exchange that lists it; stocks — often on several venues"), l("Спот-рынок валют (Forex), многие деривативы", "Spot foreign exchange (Forex), many derivatives")],
        ] },
        { kind: "claim", claim: "fact", sources: ["secMarketStructure2014"], text: l(
          "Рынок акций не сводится к одному стакану. В 2014 году председатель SEC отмечала, что торговля акциями, допущенными к биржевым торгам в США, распределена между 11 биржами, более чем 40 альтернативными торговыми системами и более чем 250 брокерами-дилерами.",
          "The stock market is not one order book. In 2014 the SEC Chair noted that order flow in US exchange-listed equities was divided among 11 exchanges, more than 40 alternative trading systems and more than 250 broker-dealers.") },
        { kind: "p", text: l(
          "Поэтому «одна цена для всех» — упрощение даже для акций: у каждой площадки своя книга заявок, а цена вашего исполнения зависит от того, куда брокер направил заявку.",
          "So «one price for everyone» is a simplification even for stocks: each venue has its own order book, and your fill depends on where your broker routed the order.") },
        { kind: "claim", claim: "fact", sources: ["bisFx2025", "bisTriennial2025"], text: l(
          "Валютный рынок — внебиржевой и крупнейший в мире. По предварительным данным обзора Банка международных расчётов (BIS), в апреле 2025 года средний дневной оборот составил около 9,6 трлн долларов, и больше всего приходилось на валютные свопы.",
          "The foreign exchange market is over-the-counter and the largest in the world. According to the preliminary results of the Bank for International Settlements (BIS) survey, average daily turnover in April 2025 was about $9.6 trillion, with FX swaps the most traded instrument.") },
        { kind: "callout", tone: "note", text: l(
          "Следствие для вас: на Forex котировка и спред у двух брокеров могут отличаться, а «объём» в торговом терминале — это обычно данные только этого брокера или число тиков, а не весь рынок.",
          "What it means for you: on Forex two brokers may show different quotes and spreads, and the «volume» in a trading terminal is usually that broker's own data or a tick count, not the whole market.") },
      ],
    },
    {
      id: "participants",
      title: l("Кто участвует и зачем", "Who takes part and why"),
      blocks: [
        { kind: "table", head: [l("Участник", "Participant"), l("Чем занят", "What it does"), l("Типичная цель", "Typical goal")], rows: [
          [l("Центральные банки", "Central banks"), l("Проводят денежно-кредитную политику", "Run monetary policy"), l("Стабильность цен, иногда занятость", "Price stability, sometimes employment")],
          [l("Банки и дилеры", "Banks and dealers"), l("Котируют цены и сводят клиентов", "Quote prices and match clients"), l("Заработок на спреде и услугах", "Earn on the spread and services")],
          [l("Фонды и страховые компании", "Funds and insurers"), l("Управляют крупными портфелями", "Manage large portfolios"), l("Доходность на длинном горизонте", "Long-horizon returns")],
          [l("Компании", "Companies"), l("Платят и получают деньги в разных валютах, покупают сырьё", "Pay and receive in different currencies, buy raw materials"), l("Хеджирование — снижение риска", "Hedging — reducing risk")],
          [l("Хедж-фонды и проп-компании", "Hedge funds and prop firms"), l("Активно торгуют своими стратегиями", "Trade their strategies actively"), l("Спекулятивная прибыль", "Speculative profit")],
          [l("Частные трейдеры", "Retail traders"), l("Торгуют через брокера", "Trade through a broker"), l("Спекулятивная прибыль, обучение", "Speculative profit, learning")],
        ] },
        { kind: "claim", claim: "fact", sources: ["bisFxCommentary2025"], text: l(
          "BIS делит оборот валютного рынка по контрагентам: сделки между дилерами, с другими финансовыми организациями (фонды, небанковские организации) и с нефинансовыми клиентами (компании).",
          "BIS splits FX turnover by counterparty: trades between dealers, with other financial institutions (funds, non-bank firms) and with non-financial customers (companies).") },
        { kind: "p", text: l(
          "Важная мысль: у участников **разные цели**. Компания, покупающая валюту для оплаты поставки, не пытается «переиграть» спекулянта — ей нужна валюта к дате платежа. Поэтому движение цены не всегда означает, что «кто-то знает больше».",
          "A key idea: participants have **different goals**. A company buying currency to pay a supplier is not trying to beat speculators — it needs the currency by the payment date. So a price move does not always mean «someone knows more».") },
      ],
    },
    {
      id: "price-moves",
      title: l("Почему цена движется", "Why the price moves"),
      blocks: [
        { kind: "definition", term: l("Ликвидность", "Liquidity"), text: l(
          "Возможность быстро совершить сделку нужного объёма без заметного сдвига цены. У неё два разных признака: узкий спред и большой объём заявок рядом с ценой (глубина). Один не гарантирует другой.",
          "The ability to trade the size you need quickly without moving the price much. It has two different signs: a narrow spread and a large size of orders near the price (depth). One does not guarantee the other.") },
        { kind: "example", title: l("Как покупки сдвигают цену", "How buying moves the price"),
          steps: [
            l("Котировка: bid 1,1000 / ask 1,1002. По 1,1002 продают 2 лота, по 1,1003 — ещё 3.", "Quote: bid 1.1000 / ask 1.1002. 2 lots are offered at 1.1002 and 3 more at 1.1003."),
            l("Приходит рыночная покупка на 4 лота: она забирает 2 лота по 1,1002 и 2 лота по 1,1003.", "A 4-lot market buy arrives: it takes 2 lots at 1.1002 and 2 lots at 1.1003."),
            l("Предложений по 1,1002 больше нет. Лучший ask теперь 1,1003, последняя сделка тоже прошла по 1,1003.", "Nothing is left at 1.1002. The best ask is now 1.1003, and the last trade printed at 1.1003."),
          ],
          result: l("Цена выросла не потому, что её «подняли», а потому, что покупатели забрали все предложения по прежней цене.", "The price rose not because someone «lifted» it, but because buyers took every offer at the old price.") },
        { kind: "claim", claim: "interpretation", text: l(
          "Новости двигают цену не сами по себе, а через то, как участники меняют свои ожидания и заявки. Одна и та же новость в разной ситуации может вызвать разную реакцию.",
          "News moves the price not by itself but through how participants change their expectations and orders. The same news can bring a different reaction in a different situation.") },
      ],
    },
    {
      id: "broker",
      title: l("Где в этой схеме вы", "Where you fit in"),
      blocks: [
        { kind: "p", text: l(
          "Частный трейдер почти никогда не выходит на рынок напрямую: заявку принимает брокер. Он может передать её на биржу или поставщикам ликвидности, а может сам стать вашим контрагентом.",
          "A retail trader almost never reaches the market directly: the broker takes the order. It may route it to an exchange or to liquidity providers, or it may become your counterparty itself.") },
        { kind: "list", items: [
          l("Прочитайте у своего брокера документ о порядке исполнения заявок (order execution policy).", "Read your broker's order execution policy."),
          l("Проверьте, какие типы ордеров он поддерживает и как они срабатывают.", "Check which order types it supports and how they trigger."),
          l("Сравните типичный спред в часы, когда вы торгуете, а не только рекламный «от 0».", "Compare the typical spread at the hours you trade, not just the advertised «from 0»."),
        ] },
      ],
    },
  ],
  mistakes: [
    { mistake: l("Считать, что цена одинакова у всех брокеров", "Assuming every broker shows the same price"),
      instead: l("На внебиржевом рынке у каждого поставщика своя котировка. Сравнивайте спред и качество исполнения.", "On an OTC market each provider quotes its own price. Compare spreads and execution quality.") },
    { mistake: l("Путать последнюю цену на графике с ценой, по которой вы купите", "Confusing the last price on the chart with the price you will buy at"),
      instead: l("Покупка по рынку идёт по ask, продажа — по bid. Во многих терминалах график строится по bid.", "A market buy fills at the ask, a sale at the bid. Many terminals draw the chart from the bid.") },
    { mistake: l("Видеть за каждым движением «умысел крупного игрока»", "Seeing «a big player's intent» behind every move"),
      instead: l("У участников разные цели: хеджирование, ребалансировка, спекуляция. Движение — сумма их заявок.", "Participants have different goals: hedging, rebalancing, speculation. A move is the sum of their orders.") },
    { mistake: l("Принимать объём в терминале Forex за объём всего рынка", "Taking Forex terminal volume for the whole market's volume"),
      instead: l("У внебиржевого рынка нет единого публичного объёма; уточните, что показывает ваш брокер.", "An OTC market has no single public volume; check what your broker actually shows.") },
  ],
  takeaways: [
    l("Сделка — встреча заявок; покупка по рынку идёт по ask, продажа — по bid.", "A trade is orders meeting; a market buy fills at the ask, a sale at the bid."),
    l("У биржевой площадки публичные котировки и объём, но одна акция может торговаться на многих площадках; у внебиржевого Forex нет единой котировки и единого объёма.", "An exchange venue has public quotes and volume, but one stock can trade on many venues; OTC Forex has no single quote and no single volume."),
    l("У участников разные цели, поэтому движение цены не всегда несёт «скрытый смысл».", "Participants have different goals, so a price move does not always carry «hidden meaning»."),
    l("Цена растёт, когда покупатели забирают все предложения на текущем уровне.", "Price rises when buyers take every offer at the current level."),
  ],
  sources: sources("secOrderTypes", "secMarketStructure2014", "bisFx2025", "bisTriennial2025", "bisFxCommentary2025"),
};
