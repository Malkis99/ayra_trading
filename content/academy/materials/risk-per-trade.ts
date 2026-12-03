import type { Material } from "../types";
import { l } from "./l";
import { sources } from "./sources";

export const material: Material = {
  topic: "topic_risk_mgmt",
  version: "1.2",
  reviewedAt: "2026-12-03",
  outcomes: [
    l("Выразить риск сделки в деньгах и в процентах от счёта", "Express a trade's risk in money and as a percent of the account"),
    l("Посчитать размер позиции от расстояния до стопа", "Work out the position size from the stop distance"),
    l("Понять, что соотношение риска к прибыли говорит о нужной доле прибыльных сделок", "Understand what risk/reward says about the win rate you need"),
    l("Посчитать математическое ожидание с учётом издержек", "Work out expectancy including costs"),
  ],
  sections: [
    {
      id: "risk",
      title: l("Плановый риск: сумма до стопа", "Planned risk: the amount to the stop"),
      blocks: [
        { kind: "definition", term: l("Риск на сделку", "Risk per trade"), text: l(
          "Плановый убыток, если позиция закроется ровно по цене стопа. Задаётся до входа: в деньгах или в процентах от счёта. Фактический убыток может оказаться больше — из-за проскальзывания, гэпа или условий исполнения.",
          "The planned loss if the position closes exactly at the stop price. Set before entry: in money or as a percent of the account. The actual loss can be larger — because of slippage, a gap or execution conditions.") },
        { kind: "claim", claim: "fact", sources: ["secStopOrders"], text: l(
          "Сработавший стоп-ордер становится рыночным и исполняется по текущей цене, которая может заметно отличаться от стоп-цены. Поэтому стоп ограничивает убыток, но не гарантирует его точный размер.",
          "A triggered stop order becomes a market order and executes at the current price, which can differ significantly from the stop price. So a stop limits the loss but does not guarantee its exact size.") },
        { kind: "claim", claim: "method", text: l(
          "Сначала по графику выбирается место стопа, затем — размер позиции, при котором плановый убыток до стопа равен допустимому риску. Не наоборот.",
          "First the chart decides where the stop goes, then the position size is chosen so that the planned loss to the stop equals the allowed risk. Not the other way round.") },
        { kind: "example", title: l("Выход дальше стопа", "An exit beyond the stop"),
          steps: [
            l("Позиция 0,33 лота, стоп 30 пунктов, стоимость пункта 10 $ на лот: плановый убыток 30 × 10 × 0,33 = 99 $.", "A 0.33-lot position, a 30-pip stop, pip value $10 per lot: planned loss 30 × 10 × 0.33 = $99."),
            l("На новости цена проскочила стоп, выход на 5 пунктов дальше: 35 × 10 × 0,33 = 115,50 $.", "On a news release the price jumped the stop and the exit came 5 pips further: 35 × 10 × 0.33 = $115.50."),
          ],
          result: l("Фактический убыток на 16,50 $ больше планового. В R: 1R = 99 $ (риск выбранного объёма), убыток 115,50 $ ≈ −1,17R. Числа условные; на гэпе разница может быть намного больше.", "The actual loss is $16.50 more than planned. In R: 1R = $99 (the risk of the chosen size), the $115.50 loss ≈ −1.17R. Hypothetical numbers; on a gap the difference can be much larger.") },
        { kind: "callout", tone: "note", text: l(
          "Какой процент риска выбрать — решение вашего плана. Многие ограничивают его небольшой долей счёта, чтобы серия убытков не была разрушительной (см. тему о просадке), и оставляют запас на возможное проскальзывание.",
          "Which risk percent to choose is your plan's decision. Many keep it to a small share of the account so that a losing streak is not destructive (see the drawdown topic), and leave room for possible slippage.") },
      ],
    },
    {
      id: "size",
      title: l("Размер позиции", "Position size"),
      blocks: [
        { kind: "formula", text: l("Лоты = риск в деньгах ÷ (стоп в пунктах × стоимость пункта на 1 лот)", "Lots = risk in money ÷ (stop in pips × pip value per lot)"),
          note: l("Результат округляйте вниз до шага лота: округление вверх превысит риск.", "Round the result down to the lot step: rounding up exceeds the risk.") },
        { kind: "example", title: l("Счёт 10 000 $, риск 1%", "Account $10,000, risk 1%"),
          steps: [
            l("Риск: 10 000 × 1% = 100 $.", "Risk: 10,000 × 1% = $100."),
            l("EUR/USD, стоп 25 пунктов, стоимость пункта 10 $ на лот: 25 × 10 = 250 $ на лот.", "EUR/USD, stop 25 pips, pip value $10 per lot: 25 × 10 = $250 per lot."),
            l("100 ÷ 250 = 0,40 лота.", "100 ÷ 250 = 0.40 lot."),
            l("Если стоп 30 пунктов: 100 ÷ 300 = 0,333… → вниз до шага 0,01 = 0,33 лота.", "If the stop is 30 pips: 100 ÷ 300 = 0.333… → down to the 0.01 step = 0.33 lot."),
          ],
          result: l("Шире стоп — меньше позиция, а плановый риск не превышает бюджет: 0,40 лота × 25 × 10 = 100 $; 0,33 лота × 30 × 10 = 99 $ (0,99% счёта). 0,34 лота дали бы 102 $ — больше бюджета.", "A wider stop means a smaller position, and the planned risk stays within the budget: 0.40 lot × 25 × 10 = $100; 0.33 lot × 30 × 10 = $99 (0.99% of the account). 0.34 lot would mean $102 — over the budget.") },
        { kind: "claim", claim: "method", text: l(
          "Для валютной пары, где доллар — вторая валюта (EUR/USD, GBP/USD), при счёте в долларах один пункт на стандартный лот считается так: 0,0001 × 100 000 = 10 $. Для других пар и валют счёта стоимость пункта другая — смотрите спецификацию у брокера.",
          "For a pair quoted in US dollars (EUR/USD, GBP/USD) and a dollar account, one pip on a standard lot works out as 0.0001 × 100,000 = $10. For other pairs and account currencies the pip value differs — check your broker's specification.") },
      ],
    },
    {
      id: "risk-reward",
      title: l("Соотношение риска к прибыли", "Risk/reward"),
      blocks: [
        { kind: "definition", term: l("R и соотношение риск/прибыль", "R and risk/reward"), text: l(
          "**1R** — плановый риск сделки. Если цель в два раза дальше стопа, сделка «на 2R»: при успехе прибыль равна двум рискам.",
          "**1R** is the trade's planned risk. If the target is twice as far as the stop, the trade is «2R»: when it works, the profit equals two risks.") },
        { kind: "formula", text: l("Безубыточная доля прибыльных = 1 ÷ (1 + R)", "Break-even win rate = 1 ÷ (1 + R)"),
          note: l("Модель: выигрыш +R, проигрыш −1R; без спреда, комиссий и проскальзывания — они поднимают нужную долю.", "Model: a win is +R, a loss is −1R; spread, fees and slippage excluded — they raise the required win rate.") },
        { kind: "figure", figure: "breakeven-winrate", caption: l(
          "Сколько процентов сделок должны быть прибыльными, чтобы выйти в ноль при разном R.",
          "What share of trades must win to break even at different R.") },
        { kind: "table", head: [l("Цель", "Target"), l("Нужно прибыльных, чтобы выйти в ноль", "Win rate to break even")], rows: [
          [l("1R", "1R"), l("50%", "50%")],
          [l("2R", "2R"), l("33,3%", "33.3%")],
          [l("3R", "3R"), l("25%", "25%")],
        ] },
        { kind: "claim", claim: "interpretation", text: l(
          "Большое R само по себе не делает стратегию лучше: дальняя цель достигается реже. Значение имеет пара «доля прибыльных + R», проверенная на ваших сделках.",
          "A big R does not make a strategy better by itself: a distant target is reached less often. What matters is the pair «win rate + R» tested on your own trades.") },
      ],
    },
    {
      id: "expectancy",
      title: l("Математическое ожидание", "Expectancy"),
      blocks: [
        { kind: "formula", text: l("Ожидание = доля прибыльных × средний выигрыш − доля убыточных × средний проигрыш", "Expectancy = win rate × average win − loss rate × average loss") },
        { kind: "example", title: l("40% прибыльных, цель 2R, риск 100 $", "40% winners, 2R target, $100 risk"),
          steps: [
            l("Выигрыш 200 $, проигрыш 100 $.", "Win $200, loss $100."),
            l("0,4 × 200 − 0,6 × 100 = 80 − 60 = +20 $ на сделку в среднем.", "0.4 × 200 − 0.6 × 100 = 80 − 60 = +$20 per trade on average."),
            l("Если 200 $ и 100 $ посчитаны без издержек, а издержки 5 $ на сделку (спред, комиссия) → около +15 $. Если результаты взяты по ценам исполнения, спред в них уже есть — второй раз его не вычитают.", "If the $200 and $100 exclude costs and costs are $5 per trade (spread, fee) → about +$15. If the results come from fill prices, the spread is already in them — do not subtract it again."),
          ],
          result: l("Положительное ожидание — это среднее по многим сделкам, а не обещание по каждой. Проскальзывание на стопах увеличивает средний проигрыш, поэтому для своих сделок берите фактические результаты из журнала. Числа условные.", "Positive expectancy is an average over many trades, not a promise for each one. Slippage on stops raises the average loss, so for your own trades use the actual results from your journal. Hypothetical numbers.") },
        { kind: "callout", tone: "warning", text: l(
          "Ожидание прошлых сделок не гарантирует будущее: рынок меняется, а маленькая выборка даёт случайный результат.",
          "The expectancy of past trades does not guarantee the future: markets change, and a small sample gives a random result.") },
      ],
    },
  ],
  mistakes: [
    { mistake: l("Выбирать объём «на глаз», а стоп — под объём", "Choosing size «by eye» and fitting the stop to it"),
      instead: l("Стоп — из анализа, объём — из формулы. Риск каждой сделки не превышает долю счёта по плану.", "The stop comes from analysis, size from the formula. Each trade's risk stays within the plan's share of the account.") },
    { mistake: l("Округлять лот вверх", "Rounding the lot up"),
      instead: l("Округление вверх превышает риск. Всегда вниз до шага.", "Rounding up exceeds the risk. Always round down to the step.") },
    { mistake: l("Думать, что 1:3 всегда лучше 1:1", "Thinking 1:3 is always better than 1:1"),
      instead: l("Сравнивайте ожидание: долю прибыльных при каждом R на реальной выборке.", "Compare expectancy: the win rate at each R on a real sample.") },
    { mistake: l("Считать, что стоп гарантирует убыток ровно 1R", "Assuming a stop guarantees a loss of exactly 1R"),
      instead: l("Стоп-ордер исполняется как рыночный. Оставляйте запас на проскальзывание и сравнивайте в журнале фактический убыток с плановым.", "A stop order executes as a market order. Leave room for slippage and compare the actual loss with the planned one in your journal.") },
    { mistake: l("Не учитывать издержки", "Ignoring costs"),
      instead: l("Спред и комиссии снижают ожидание и поднимают безубыточную долю прибыльных.", "Spread and fees lower expectancy and raise the break-even win rate.") },
  ],
  takeaways: [
    l("Плановый риск — сумма до стопа, заданная до входа. Фактический убыток может быть больше из-за проскальзывания и гэпов.", "Planned risk is the amount to the stop, set before entry. The actual loss can be larger because of slippage and gaps."),
    l("Лоты = риск ÷ (стоп × стоимость пункта), округление вниз.", "Lots = risk ÷ (stop × pip value), rounded down."),
    l("При цели 2R для безубытка нужно 33,3% прибыльных сделок без учёта издержек и проскальзывания.", "A 2R target needs a 33.3% win rate to break even before costs and slippage."),
    l("Ожидание — среднее по многим сделкам, а не по одной.", "Expectancy is an average over many trades, not one."),
  ],
  sources: sources("secStopOrders"),
};
