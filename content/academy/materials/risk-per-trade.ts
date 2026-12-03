import type { Material } from "../types";
import { l } from "./l";

export const material: Material = {
  topic: "topic_risk_mgmt",
  version: "1.0",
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
      title: l("Риск — это сумма до стопа", "Risk is the amount to the stop"),
      blocks: [
        { kind: "definition", term: l("Риск на сделку", "Risk per trade"), text: l(
          "Сколько вы потеряете, если цена дойдёт до стопа. Задаётся до входа: в деньгах или в процентах от счёта.",
          "How much you lose if the price reaches the stop. Set before entry: in money or as a percent of the account.") },
        { kind: "claim", claim: "method", text: l(
          "Сначала по графику выбирается место стопа, затем — размер позиции, при котором убыток до стопа равен допустимому риску. Не наоборот.",
          "First the chart decides where the stop goes, then the position size is chosen so that the loss to the stop equals the allowed risk. Not the other way round.") },
        { kind: "callout", tone: "note", text: l(
          "Какой процент риска выбрать — решение вашего плана. Многие ограничивают его небольшой долей счёта, чтобы серия убытков не была разрушительной (см. тему о просадке).",
          "Which risk percent to choose is your plan's decision. Many keep it to a small share of the account so that a losing streak is not destructive (see the drawdown topic).") },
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
          result: l("Шире стоп — меньше позиция; риск в деньгах остаётся тем же. 0,34 лота при стопе 30 пунктов дали бы риск 102 $.", "A wider stop means a smaller position; the money at risk stays the same. 0.34 lot with a 30-pip stop would risk $102.") },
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
          "**1R** — риск сделки. Если цель в два раза дальше стопа, сделка «на 2R»: при успехе прибыль равна двум рискам.",
          "**1R** is the trade's risk. If the target is twice as far as the stop, the trade is «2R»: when it works, the profit equals two risks.") },
        { kind: "formula", text: l("Безубыточная доля прибыльных = 1 ÷ (1 + R)", "Break-even win rate = 1 ÷ (1 + R)"),
          note: l("Без учёта спреда и комиссий; издержки поднимают нужную долю.", "Spread and fees excluded; costs raise the required win rate.") },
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
            l("Издержки 5 $ на сделку (спред, комиссия) → около +15 $.", "Costs of $5 per trade (spread, fee) → about +$15."),
          ],
          result: l("Положительное ожидание — это среднее по многим сделкам, а не обещание по каждой. Числа условные.", "Positive expectancy is an average over many trades, not a promise for each one. Hypothetical numbers.") },
        { kind: "callout", tone: "warning", text: l(
          "Ожидание прошлых сделок не гарантирует будущее: рынок меняется, а маленькая выборка даёт случайный результат.",
          "The expectancy of past trades does not guarantee the future: markets change, and a small sample gives a random result.") },
      ],
    },
  ],
  mistakes: [
    { mistake: l("Выбирать объём «на глаз», а стоп — под объём", "Choosing size «by eye» and fitting the stop to it"),
      instead: l("Стоп — из анализа, объём — из формулы. Риск в деньгах одинаков в каждой сделке по плану.", "The stop comes from analysis, size from the formula. The money at risk is the same in every planned trade.") },
    { mistake: l("Округлять лот вверх", "Rounding the lot up"),
      instead: l("Округление вверх превышает риск. Всегда вниз до шага.", "Rounding up exceeds the risk. Always round down to the step.") },
    { mistake: l("Думать, что 1:3 всегда лучше 1:1", "Thinking 1:3 is always better than 1:1"),
      instead: l("Сравнивайте ожидание: долю прибыльных при каждом R на реальной выборке.", "Compare expectancy: the win rate at each R on a real sample.") },
    { mistake: l("Не учитывать издержки", "Ignoring costs"),
      instead: l("Спред и комиссии снижают ожидание и поднимают безубыточную долю прибыльных.", "Spread and fees lower expectancy and raise the break-even win rate.") },
  ],
  takeaways: [
    l("Риск — сумма до стопа, заданная до входа.", "Risk is the amount to the stop, set before entry."),
    l("Лоты = риск ÷ (стоп × стоимость пункта), округление вниз.", "Lots = risk ÷ (stop × pip value), rounded down."),
    l("При цели 2R для безубытка нужно 33,3% прибыльных сделок без учёта издержек.", "A 2R target needs a 33.3% win rate to break even before costs."),
    l("Ожидание — среднее по многим сделкам, а не по одной.", "Expectancy is an average over many trades, not one."),
  ],
  sources: [],
};
