import type { PracticeSet } from "../types";
import { ch, l } from "./h";

export const practice: PracticeSet = {
  topic: "topic_order_types",
  version: "1.1",
  reviewedAt: "2026-12-03",
  tasks: [
    {
      id: "pr-order-types-01", kind: "scenario", section: "stop-orders",
      context: [
        l("Длинная позиция по GBP/USD. Защита — стоп-лимит на продажу: стоп 1,2700, лимит 1,2695. У вашего брокера стоп на продажу срабатывает, когда bid достигает стоп-цены или проходит её.", "A long GBP/USD position. Protection: a sell stop-limit with stop 1.2700 and limit 1.2695. Your broker triggers a sell stop when the bid reaches or passes the stop price."),
        l("После новости bid открывается сразу на 1,2670 и там торгуется.", "After a news release the bid opens straight at 1.2670 and trades there."),
      ],
      prompt: l("Что произойдёт с позицией?", "What happens to the position?"),
      choices: [
        ch("a", "Закроется по 1,2700 — стоп-цена гарантирована", "It closes at 1.2700 — the stop price is guaranteed", "Ни стоп, ни стоп-лимит не гарантируют цену выхода на гэпе.", "Neither a stop nor a stop-limit guarantees the exit price on a gap."),
        ch("b", "Закроется по 1,2670 как рыночный ордер", "It closes at 1.2670 like a market order", "Так сработал бы обычный стоп. Стоп-лимит после срабатывания становится лимитным.", "That is what a plain stop would do. A stop-limit becomes a limit order once triggered."),
        ch("c", "Ордер станет лимитным на 1,2695 и не исполнится, пока цена ниже лимита; позиция останется открытой", "The order becomes a limit at 1.2695 and will not fill while price is below it; the position stays open", "Верно: лимит продажи исполняется только по 1,2695 или выше. Убыток может продолжить расти.", "Right: a sell limit fills only at 1.2695 or higher. The loss can keep growing."),
      ],
      correct: ["c"],
      explanation: l("Стоп-лимит контролирует цену, но не исполнение. Обычный стоп даёт исполнение, но цена может быть хуже стопа. Какой выбрать — решение вашего плана, у обоих есть цена.",
        "A stop-limit controls the price, not the fill. A plain stop gives a fill, but the price can be worse than the stop. Which to use is your plan's choice; each has a cost."),
    },
    {
      id: "pr-order-types-02", kind: "numeric", section: "slippage",
      context: [
        l("Предложения GBP/USD: 1,2501 — 1 лот, 1,2502 — 2 лота, 1,2504 — 5 лотов.", "GBP/USD offers: 1.2501 — 1 lot, 1.2502 — 2 lots, 1.2504 — 5 lots."),
        l("Вы покупаете 5 лотов по рынку и ожидали цену 1,2501; заявка исполняется частями по нескольким ценам. Стоимость пункта — 10 $ на лот.", "You buy 5 lots at market and expected 1.2501; the order fills in parts at several prices. Pip value: $10 per lot."),
      ],
      prompt: l("Во сколько долларов обошлось проскальзывание (целое число)?", "How many dollars did the slippage cost (a whole number)?"),
      answer: 80, decimals: 0, unit: "usd",
      solution: [
        l("Исполнение: 1 лот по 1,2501 + 2 лота по 1,2502 + 2 лота по 1,2504.", "Fills: 1 lot at 1.2501 + 2 lots at 1.2502 + 2 lots at 1.2504."),
        l("Средняя цена: (1,2501 + 2 × 1,2502 + 2 × 1,2504) ÷ 5 = 1,25026.", "Average: (1.2501 + 2 × 1.2502 + 2 × 1.2504) ÷ 5 = 1.25026."),
        l("1,25026 − 1,2501 = 0,00016 = 1,6 пункта.", "1.25026 − 1.2501 = 0.00016 = 1.6 pips."),
        l("1,6 × 10 $ × 5 лотов = 80 $.", "1.6 × $10 × 5 lots = $80."),
      ],
      assumptions: l("Пример условный: книга заявок не меняется, пока исполняется покупка; комиссия не учтена.", "A hypothetical example: the order book does not change during the buy; commission is left out."),
      traps: [
        { value: 1.6, feedback: l("1,6 — это проскальзывание в пунктах. Вопрос — в долларах: умножьте на 10 $ и на 5 лотов.", "1.6 is the slippage in pips. The question asks for dollars: multiply by $10 and by 5 lots.") },
        { value: 16, feedback: l("16 $ — проскальзывание на один лот. Купили 5 лотов.", "$16 is the slippage per lot. You bought 5 lots.") },
      ],
      explanation: l("Проскальзывание растёт, когда объём заявки больше, чем стоит у лучшей цены: каждый следующий уровень дороже.", "Slippage grows when the order is larger than the size at the best price: each next level costs more."),
    },
    {
      id: "pr-order-types-03", kind: "numeric", section: "prices",
      context: [
        l("Покупка EUR/USD исполнилась по ask 1,2003. Стоп закрыл позицию продажей по bid 1,1983.", "A EUR/USD buy filled at the ask of 1.2003. The stop closed it by selling at the bid of 1.1983."),
        l("На графике (по bid) в момент входа было 1,2000.", "The chart (bid) showed 1.2000 at entry."),
      ],
      prompt: l("Сколько пунктов составил убыток по ценам исполнения?", "How many pips was the loss by fill prices?"),
      answer: 20, decimals: 0, unit: "pips",
      solution: [
        l("По ценам исполнения: 1,2003 − 1,1983 = 0,0020 = 20 пунктов. Спред уже внутри.", "By fill prices: 1.2003 − 1.1983 = 0.0020 = 20 pips. The spread is already inside."),
        l("Проверка по графику: 1,2000 − 1,1983 = 17 пунктов, плюс спред на входе 3 пункта = 20.", "Check on the chart: 1.2000 − 1.1983 = 17 pips, plus the entry spread of 3 pips = 20."),
      ],
      traps: [
        { value: 23, feedback: l("Спред учтён дважды: 20 пунктов по ценам исполнения уже включают его.", "The spread is counted twice: the 20 pips by fill prices already include it.") },
        { value: 17, feedback: l("Это расстояние по графику bid. Покупка прошла по ask, поэтому к нему добавляется спред на входе.", "That is the distance on the bid chart. The buy filled at the ask, so the entry spread is added to it.") },
      ],
      explanation: l("Считайте в одной системе цен: по ценам исполнения спред уже учтён, по графику bid — добавьте его один раз.", "Measure in one set of prices: fill prices already include the spread; on a bid chart add it once."),
    },
    {
      id: "pr-order-types-04", kind: "multiple", section: "stop-orders",
      prompt: l("Что верно о стоп-ордере, который защищает позицию?", "What is true of a stop order protecting a position?"),
      choices: [
        ch("a", "Гарантирует выход ровно по стоп-цене", "It guarantees an exit at exactly the stop price", "Нет: после срабатывания это рыночный ордер, цена не гарантирована.", "No: once triggered it is a market order, and the price is not guaranteed."),
        ch("b", "После достижения стоп-цены становится рыночным", "It becomes a market order once the stop price is reached", "Верно.", "Right."),
        ch("c", "На гэпе выход может произойти заметно хуже стоп-цены", "On a gap the exit can be noticeably worse than the stop price", "Верно: исполнение будет по первой доступной цене.", "Right: it fills at the first available price."),
        ch("d", "Не исполнится, если цена перепрыгнет стоп", "It will not fill if the price jumps over the stop", "Так ведёт себя стоп-лимит, если цена ушла за лимит. Обычный стоп исполнится.", "That is how a stop-limit behaves when price passes its limit. A plain stop will fill."),
      ],
      correct: ["b", "c"],
      explanation: l("Стоп ограничивает убыток в обычных условиях, но не фиксирует его размер. Поэтому риск считают как плановый и оставляют запас на проскальзывание.",
        "A stop limits the loss in normal conditions but does not fix its size. That is why risk is planned risk, with room left for slippage."),
    },
    {
      id: "pr-order-types-05", kind: "single", section: "choosing",
      context: [l("Ваш план требует закрыть позицию сейчас: вышла новость, при которой план велит выйти.", "Your plan says to close the position now: a news item came out on which the plan says to exit.")],
      prompt: l("Какой ордер лучше подходит под эту задачу?", "Which order fits this need best?"),
      choices: [
        ch("a", "Лимитный по текущей цене", "A limit at the current price", "Лимит контролирует цену, но на быстром рынке может не исполниться — а задача выйти сейчас.", "A limit controls the price but may not fill in a fast market — and the task is to get out now."),
        ch("b", "Рыночный, с учётом широкого спреда и возможного проскальзывания", "A market order, allowing for a wide spread and possible slippage", "Верно: когда важнее исполнение, выбирают рыночный ордер и принимают неизвестную точную цену. Он может исполниться частями по разным ценам, а при остановке торгов — не исполниться сразу.", "Right: when the fill matters more, you use a market order and accept an unknown exact price. It may fill in parts at different prices, and while trading is halted it will not fill at once."),
        ch("c", "Стоп-лимит чуть ниже рынка", "A stop-limit slightly below the market", "Он может не исполниться совсем — противоположно задаче.", "It may not fill at all — the opposite of the task."),
      ],
      correct: ["b"],
      explanation: l("Сначала решите, что важнее — быстрое исполнение или контроль цены. Ни один тип ордера не даёт и то и другое сразу.", "First decide what matters more — a fast fill or control of the price. No order type gives both at once."),
    },
    {
      id: "pr-order-types-06", kind: "mistake", section: "spread",
      context: [
        l("1. Вошёл по рынку в ту же секунду, когда вышли данные по занятости, хотя план запрещает входить в момент публикаций.", "1. Entered at market the very second the jobs data came out, though the plan forbids entries at the moment of releases."),
        l("2. Посчитал стоимость спреда: 1 пункт × 10 $ × 0,5 лота = 5 $.", "2. Worked out the spread cost: 1 pip × $10 × 0.5 lot = $5."),
        l("3. Измерил стоп по ценам исполнения, а потом добавил к нему спред ещё раз.", "3. Measured the stop by fill prices, then added the spread to it again."),
        l("4. Проверил, какие типы ордеров поддерживает брокер.", "4. Checked which order types the broker supports."),
      ],
      prompt: l("Какие пункты — ошибки?", "Which points are mistakes?"),
      choices: [
        ch("a", "Пункт 1", "Point 1", "Ошибка: вход нарушил правило плана; к тому же в момент выхода данных спред шире, а проскальзывание вероятнее.", "A mistake: the entry broke a plan rule; at the release spreads are also wider and slippage more likely."),
        ch("b", "Пункт 2", "Point 2", "Не ошибка: расчёт верный.", "Not a mistake: the calculation is right."),
        ch("c", "Пункт 3", "Point 3", "Ошибка: спред учтён дважды — по ценам исполнения он уже внутри.", "A mistake: the spread is counted twice — fill prices already include it."),
        ch("d", "Пункт 4", "Point 4", "Не ошибка: тип ордера и его срабатывание проверяют до сделки.", "Not a mistake: order types and triggers are checked before trading."),
      ],
      correct: ["a", "c"],
      explanation: l("Издержки — спред и проскальзывание — нужно учитывать, но ровно один раз и с пониманием, когда они растут.", "Costs — spread and slippage — must be counted, but exactly once and knowing when they grow."),
    },
  ],
};
