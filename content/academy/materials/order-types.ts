import type { Material } from "../types";
import { l } from "./l";
import { sources } from "./sources";

export const material: Material = {
  topic: "topic_order_types",
  version: "1.1",
  reviewedAt: "2026-12-03",
  outcomes: [
    l("Выбрать между рыночным, лимитным, стоп- и стоп-лимит ордером, понимая, что каждый гарантирует и чего не гарантирует", "Choose between market, limit, stop and stop-limit orders, knowing what each guarantees and what it does not"),
    l("Посчитать стоимость спреда в деньгах", "Work out the cost of the spread in money"),
    l("Объяснить, откуда берётся проскальзывание, и посчитать его на примере", "Explain where slippage comes from and calculate it on an example"),
  ],
  sections: [
    {
      id: "market-order",
      title: l("Рыночный ордер: быстро, но цена не гарантирована", "Market order: fast, but no guaranteed price"),
      blocks: [
        { kind: "definition", term: l("Рыночный ордер", "Market order"), text: l(
          "Приказ купить или продать немедленно по лучшей доступной цене.",
          "An instruction to buy or sell immediately at the best available price.") },
        { kind: "claim", claim: "fact", sources: ["secOrderTypes"], text: l(
          "Рыночный ордер обычно исполняется сразу, но цена исполнения не гарантирована: при быстром движении она может отличаться от последней котировки, которую вы видели.",
          "A market order generally executes immediately, but the execution price is not guaranteed: in a fast-moving market it can differ from the last quote you saw.") },
      ],
    },
    {
      id: "limit-order",
      title: l("Лимитный ордер: цена под контролем, исполнение — нет", "Limit order: price under control, execution not"),
      blocks: [
        { kind: "definition", term: l("Лимитный ордер", "Limit order"), text: l(
          "Приказ купить не дороже указанной цены или продать не дешевле неё.",
          "An instruction to buy at no more than a set price, or to sell at no less than it.") },
        { kind: "claim", claim: "fact", sources: ["secOrderTypes"], text: l(
          "Лимитная покупка исполняется только по цене лимита или ниже, лимитная продажа — по цене лимита или выше. Исполнение не гарантировано: цена может не дойти до лимита.",
          "A buy limit order executes only at the limit price or lower, a sell limit at the limit price or higher. Execution is not guaranteed: the price may never reach the limit.") },
      ],
    },
    {
      id: "stop-orders",
      title: l("Стоп и стоп-лимит: как на самом деле работает стоп-лосс", "Stop and stop-limit: how a stop-loss really works"),
      blocks: [
        { kind: "claim", claim: "fact", sources: ["secStopOrders"], text: l(
          "Когда цена достигает стоп-цены, **стоп-ордер превращается в рыночный** и исполняется по текущей цене. На быстром рынке цена исполнения может заметно отличаться от стоп-цены.",
          "When the price reaches the stop price, **a stop order becomes a market order** and executes at the current price. In a fast market the fill can differ significantly from the stop price.") },
        { kind: "claim", claim: "fact", sources: ["secStopOrders"], text: l(
          "**Стоп-лимит ордер** после срабатывания становится лимитным: он исполнится только по лимитной цене или лучше — а может не исполниться совсем.",
          "**A stop-limit order** becomes a limit order once triggered: it fills only at the limit price or better — or may not fill at all.") },
        { kind: "table", caption: l("Что гарантирует каждый тип", "What each type guarantees"), head: [l("Ордер", "Order"), l("Исполнение", "Execution"), l("Цена", "Price")], rows: [
          [l("Рыночный", "Market"), l("Обычно сразу, если идут торги и есть встречные заявки", "Usually at once, if trading is open and there are orders on the other side"), l("Не гарантирована", "Not guaranteed")],
          [l("Лимитный", "Limit"), l("Не гарантировано", "Not guaranteed"), l("Не хуже лимита", "Limit or better")],
          [l("Стоп", "Stop"), l("После срабатывания — как рыночный", "Once triggered — like a market order"), l("Не гарантирована", "Not guaranteed")],
          [l("Стоп-лимит", "Stop-limit"), l("Не гарантировано", "Not guaranteed"), l("Не хуже лимита", "Limit or better")],
        ] },
        { kind: "callout", tone: "warning", text: l(
          "Стоп-лосс ограничивает убыток в обычных условиях, но не гарантирует точную цену выхода. На гэпе или новости выход может произойти дальше стопа.",
          "A stop-loss limits the loss in normal conditions but does not guarantee the exit price. On a gap or a news release the exit can happen beyond the stop.") },
      ],
    },
    {
      id: "spread",
      title: l("Спред: цена входа, которую платят всегда", "Spread: the entry cost you always pay"),
      blocks: [
        { kind: "formula", text: l("Спред = ask − bid", "Spread = ask − bid"), note: l("Для EUR/USD 1 пункт = 0,0001", "For EUR/USD 1 pip = 0.0001") },
        { kind: "example", title: l("Сколько стоит спред", "What the spread costs"),
          steps: [
            l("Котировка EUR/USD: bid 1,1000 / ask 1,1001. Спред = 0,0001 = 1 пункт.", "EUR/USD quote: bid 1.1000 / ask 1.1001. Spread = 0.0001 = 1 pip."),
            l("Для пары с долларом во второй валюте и счёта в долларах 1 пункт на стандартный лот (100 000 единиц) = 10 $.", "For a pair quoted in US dollars and a dollar account, 1 pip per standard lot (100,000 units) = $10."),
            l("Позиция 0,5 лота: 1 пункт × 10 $ × 0,5 = 5 $.", "A 0.5-lot position: 1 pip × $10 × 0.5 = $5."),
          ],
          result: l("Если закрыть позицию сразу, она даст минус 5 $: покупка прошла по ask, а закрыть её можно только продажей по bid. Спред — издержка каждой сделки; важно учесть его ровно один раз.", "Closed at once, the position would lose $5: the buy filled at the ask, and it can only be closed by selling at the bid. The spread is a cost of every trade; what matters is counting it exactly once.") },
        { kind: "p", text: l(
          "Спред не постоянен: он обычно шире при низкой ликвидности — ночью, в праздники и в момент важных новостей.",
          "The spread is not fixed: it is usually wider when liquidity is low — at night, on holidays and at major news releases.") },
      ],
    },
    {
      id: "prices",
      title: l("Какая цена где: график, вход, выход, исполнение", "Which price where: chart, entry, exit, fill"),
      blocks: [
        { kind: "table", head: [l("Цена", "Price"), l("Что это", "What it is")], rows: [
          [l("Цена графика", "Chart price"), l("Во многих терминалах — bid; бывает средняя или цена последней сделки. Смотрите настройки терминала", "In many terminals the bid; it can also be the mid or the last trade. Check your terminal's settings")],
          [l("Вход в покупку / выход из продажи", "Buy entry / short exit"), l("Покупка — по ask", "A buy — at the ask")],
          [l("Вход в продажу / выход из покупки", "Short entry / long exit"), l("Продажа — по bid", "A sale — at the bid")],
          [l("Цена исполнения", "Fill price"), l("Фактическая цена сделки; может отличаться от котировки на проскальзывание", "The actual trade price; it can differ from the quote by slippage")],
        ] },
        { kind: "claim", claim: "fact", sources: ["secOrderTypes"], text: l(
          "Рыночная покупка обычно исполняется по цене предложения (ask) или около неё, рыночная продажа — по цене спроса (bid) или около неё.",
          "A market buy generally executes at or near the ask, a market sale at or near the bid.") },
        { kind: "claim", claim: "method", text: l(
          "Считайте риск и результат в одной системе цен. Если расстояние до стопа измерено по ценам исполнения — от цены входа до цены выхода, — спред в нём **уже учтён**. Если оно измерено по графику bid, а покупка исполняется по ask, к расстоянию добавляется спред на входе — **один раз**.",
          "Measure risk and results in one set of prices. If the stop distance is measured between fill prices — from the entry fill to the exit fill — the spread is **already included**. If it is measured on a bid chart while the buy fills at the ask, add the entry spread to the distance **once**.") },
        { kind: "example", title: l("Один спред — не два", "One spread, not two"),
          steps: [
            l("Покупка EUR/USD: вход по ask 1,1001, стоп закрывает позицию продажей по bid 1,0991.", "A EUR/USD buy: entry at the ask of 1.1001, the stop closes it by selling at the bid of 1.0991."),
            l("По ценам исполнения: 1,1001 − 1,0991 = 10 пунктов. Спред здесь уже внутри.", "By fill prices: 1.1001 − 1.0991 = 10 pips. The spread is already inside."),
            l("По графику bid: вход 1,1000, стоп 1,0991 — 9 пунктов, плюс спред на входе 1 пункт = 10 пунктов.", "On the bid chart: entry 1.1000, stop 1.0991 — 9 pips, plus 1 pip of entry spread = 10 pips."),
          ],
          result: l("Оба способа дают 10 пунктов. Добавить спред к 10 пунктам ещё раз — ошибка: получится 11. Без проскальзывания; если стоп исполнится хуже, убыток будет больше.", "Both ways give 10 pips. Adding the spread to the 10 pips again is a mistake: it gives 11. No slippage assumed; if the stop fills worse, the loss is larger.") },
      ],
    },
    {
      id: "slippage",
      title: l("Проскальзывание: когда заявке не хватает предложений", "Slippage: when there are not enough offers"),
      blocks: [
        { kind: "definition", term: l("Проскальзывание", "Slippage"), text: l(
          "Разница между ожидаемой ценой исполнения и фактической. Бывает как против вас, так и в вашу пользу.",
          "The difference between the expected and the actual execution price. It can go against you or in your favour.") },
        { kind: "figure", figure: "order-book", caption: l(
          "Рыночная покупка 4 лотов забирает предложения по 1,1002 и 1,1003. Учебный пример.",
          "A 4-lot market buy takes the offers at 1.1002 and 1.1003. Teaching example.") },
        { kind: "example", title: l("Считаем проскальзывание", "Working out slippage"),
          steps: [
            l("Лучший ask 1,1002 (2 лота), дальше 1,1003 (3 лота). Вы покупаете 4 лота по рынку.", "Best ask 1.1002 (2 lots), then 1.1003 (3 lots). You buy 4 lots at market."),
            l("2 лота по 1,1002 + 2 лота по 1,1003 → средняя цена (1,1002×2 + 1,1003×2) ÷ 4 = 1,10025.", "2 lots at 1.1002 + 2 lots at 1.1003 → average price (1.1002×2 + 1.1003×2) ÷ 4 = 1.10025."),
            l("Против ожидаемых 1,1002 это 0,5 пункта: 0,5 × 10 $ × 4 лота = 20 $.", "Against the expected 1.1002 that is 0.5 pip: 0.5 × $10 × 4 lots = $20."),
          ],
          result: l("Проскальзывание 0,5 пункта, или 20 $. Чем больше объём относительно заявок у цены, тем оно больше.", "Slippage of 0.5 pip, or $20. The bigger your size relative to the orders near the price, the bigger it gets.") },
        { kind: "details", summary: l("Когда проскальзывание особенно вероятно", "When slippage is especially likely"), blocks: [
          { kind: "list", items: [
            l("Публикация важных данных и решения центробанков.", "Major data releases and central bank decisions."),
            l("Открытие рынка после выходных (гэп).", "The market opening after a weekend (a gap)."),
            l("Тонкий рынок: ночные часы, праздники, малоликвидные инструменты.", "A thin market: night hours, holidays, illiquid instruments."),
            l("Крупный объём рыночной заявки.", "A large market order size."),
          ] },
        ] },
      ],
    },
    {
      id: "choosing",
      title: l("Как выбирать тип ордера", "How to choose the order type"),
      blocks: [
        { kind: "claim", claim: "method", text: l(
          "Сначала решите, что важнее в этой ситуации — быстрое исполнение или контроль цены. Затем выберите ордер.",
          "First decide what matters more in the situation — fast execution or control of the price. Then choose the order.") },
        { kind: "list", items: [
          l("Важно войти или выйти сейчас — рыночный ордер, с учётом спреда и возможного проскальзывания.", "You must get in or out now — a market order, allowing for the spread and possible slippage."),
          l("Важна цена, сделка может не состояться — лимитный ордер.", "Price matters and the trade may not happen — a limit order."),
          l("Нужно ограничить убыток — стоп-ордер; помните, что после срабатывания он рыночный.", "You need to cap a loss — a stop order; remember that once triggered it is a market order."),
          l("Тип ордера, его срабатывание и доступность у брокера проверьте до сделки.", "Check the order type, its trigger and availability at your broker before trading."),
        ] },
      ],
    },
  ],
  mistakes: [
    { mistake: l("Считать, что стоп-лосс гарантирует цену выхода", "Thinking a stop-loss guarantees the exit price"),
      instead: l("Стоп после срабатывания — рыночный ордер. Закладывайте возможное проскальзывание в риск.", "Once triggered, a stop is a market order. Allow for possible slippage in your risk.") },
    { mistake: l("Ждать, что лимитный ордер обязательно исполнится", "Expecting a limit order to always fill"),
      instead: l("Цена может не дойти до лимита. Решите заранее, что делаете, если сделка не состоялась.", "Price may never reach the limit. Decide in advance what you do if the trade does not happen.") },
    { mistake: l("Не учитывать спред — или учитывать его дважды", "Leaving the spread out — or counting it twice"),
      instead: l("Решите, от каких цен считаете. По ценам исполнения (покупка по ask, продажа по bid) спред уже внутри; по графику bid добавьте спред на входе один раз.", "Decide which prices you measure from. With fill prices (buy at the ask, sell at the bid) the spread is already inside; on a bid chart add the entry spread once.") },
    { mistake: l("Входить рыночным ордером в секунду выхода новостей", "Entering at market the second news is released"),
      instead: l("В этот момент спред шире, а проскальзывание вероятнее. Если план не про новости, подождите.", "At that moment spreads are wider and slippage more likely. If your plan is not about news, wait.") },
  ],
  takeaways: [
    l("Рыночный ордер обычно исполняется сразу, но цена не гарантирована; лимитный — не хуже лимита, но исполнение не гарантировано.", "A market order usually fills at once, but the price is not guaranteed; a limit order fills at the limit or better, but the fill is not guaranteed."),
    l("Стоп-ордер после срабатывания становится рыночным.", "A stop order becomes a market order once triggered."),
    l("Спред — издержка каждой сделки: 1 пункт на 0,5 лота EUR/USD = 5 $. Учитывайте его один раз.", "The spread is a cost of every trade: 1 pip on 0.5 lot of EUR/USD = $5. Count it once."),
    l("Проскальзывание возникает, когда объёма у лучшей цены не хватает.", "Slippage happens when there is not enough size at the best price."),
  ],
  sources: sources("secOrderTypes", "secStopOrders"),
};
