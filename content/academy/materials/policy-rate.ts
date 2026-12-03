import type { Material } from "../types";
import { l } from "./l";
import { sources } from "./sources";

export const material: Material = {
  topic: "topic_policy_rate",
  version: "1.0",
  reviewedAt: "2026-12-03",
  outcomes: [
    l("Объяснить, зачем центральный банк меняет ставку и как это доходит до экономики", "Explain why a central bank changes its rate and how that reaches the economy"),
    l("Знать цели ФРС и ЕЦБ и как часто они принимают решения", "Know the goals of the Fed and the ECB and how often they decide"),
    l("Отличать номинальную ставку от реальной", "Tell the nominal rate from the real rate"),
    l("Понять, почему важнее ожидания будущих решений, чем само решение", "See why expectations of future decisions matter more than the decision itself"),
  ],
  sections: [
    {
      id: "why-rates",
      title: l("Зачем центральному банку ставка", "Why a central bank has a rate"),
      blocks: [
        { kind: "p", text: l(
          "Ставка центрального банка — цена, по которой банки получают деньги у центрального банка или размещают их у него. От неё зависят ставки по кредитам и депозитам, а значит — спрос, рост экономики и инфляция.",
          "A central bank's rate is the price at which banks borrow from or deposit with the central bank. It feeds into loan and deposit rates, and through them into demand, growth and inflation.") },
        { kind: "figure", figure: "rate-transmission", caption: l(
          "Упрощённая схема: как решение по ставке доходит до экономики и рынков.",
          "A simplified scheme: how a rate decision reaches the economy and markets.") },
        { kind: "claim", claim: "interpretation", text: l(
          "Повышение ставки обычно охлаждает спрос и инфляцию, снижение — поддерживает их. Действие проявляется с задержкой и зависит от многих факторов, поэтому это закономерность, а не точная формула.",
          "A rate rise usually cools demand and inflation, a cut supports them. The effect comes with a delay and depends on many factors, so this is a tendency, not an exact formula.") },
      ],
    },
    {
      id: "mandates",
      title: l("Цели ФРС и ЕЦБ", "The goals of the Fed and the ECB"),
      blocks: [
        { kind: "table", head: [l("", ""), l("ФРС (США)", "Fed (US)"), l("ЕЦБ (еврозона)", "ECB (euro area)")], rows: [
          [l("Цель", "Goal"), l("Максимальная занятость и стабильные цены", "Maximum employment and stable prices"), l("Стабильность цен — главная цель", "Price stability — the primary objective")],
          [l("Инфляция", "Inflation"), l("2% в долгосрочной перспективе, по индексу PCE", "2% over the longer run, by the PCE price index"), l("2% в среднесрочной перспективе, симметрично, по HICP", "2% over the medium term, symmetric, by the HICP")],
          [l("Кто решает", "Who decides"), l("Комитет по открытому рынку (FOMC)", "Federal Open Market Committee (FOMC)"), l("Управляющий совет ЕЦБ", "ECB Governing Council")],
          [l("Как часто", "How often"), l("8 плановых заседаний в год", "8 scheduled meetings a year"), l("Решения по ставкам — каждые шесть недель", "Rate decisions — every six weeks")],
        ] },
        { kind: "claim", claim: "fact", sources: ["fedGoals", "fedTarget", "fedFomc"], text: l(
          "ФРС стремится к максимальной занятости и стабильности цен; инфляцию в 2% по индексу PCE FOMC считает наиболее соответствующей этим целям в долгосрочной перспективе. FOMC проводит восемь плановых заседаний в год.",
          "The Fed pursues maximum employment and price stability; the FOMC judges 2% inflation, by the PCE index, most consistent with these goals over the longer run. The FOMC holds eight regularly scheduled meetings a year.") },
        { kind: "claim", claim: "fact", sources: ["ecbStrategy", "ecbRates"], text: l(
          "ЕЦБ стремится к инфляции 2% в среднесрочной перспективе; цель симметрична — отклонения вверх и вниз одинаково нежелательны. У ЕЦБ три ключевые ставки: по депозитам (deposit facility), по основным операциям рефинансирования и по маржинальному кредитованию.",
          "The ECB aims for 2% inflation over the medium term; the target is symmetric — deviations above and below are equally undesirable. The ECB has three key rates: the deposit facility, the main refinancing operations and the marginal lending facility.") },
      ],
    },
    {
      id: "real-rate",
      title: l("Номинальная и реальная ставка", "Nominal and real rate"),
      blocks: [
        { kind: "formula", text: l("Реальная ставка ≈ номинальная ставка − инфляция", "Real rate ≈ nominal rate − inflation"),
          note: l("Приближённая формула; точнее — (1 + номинальная) ÷ (1 + инфляция) − 1.", "An approximation; more precisely (1 + nominal) ÷ (1 + inflation) − 1.") },
        { kind: "example", title: l("Ставка выросла, а условия — нет?", "The rate went up, but conditions did not?"),
          steps: [
            l("Год назад: ставка 3%, инфляция 4% → реальная ≈ −1%.", "A year ago: rate 3%, inflation 4% → real ≈ −1%."),
            l("Сейчас: ставка 4%, инфляция 3% → реальная ≈ +1%.", "Now: rate 4%, inflation 3% → real ≈ +1%."),
          ],
          result: l("Номинальная ставка выросла на 1 п.п., а реальная — на 2 п.п.: условия ужесточились сильнее, чем видно по одной ставке. Условные числа.", "The nominal rate rose 1 pp, the real rate 2 pp: conditions tightened more than the headline rate shows. Hypothetical numbers.") },
      ],
    },
    {
      id: "decision-day",
      title: l("День решения: на что смотрит рынок", "Decision day: what the market watches"),
      blocks: [
        { kind: "claim", claim: "interpretation", text: l(
          "Ожидаемое решение обычно уже заложено в цены. Рынок сильнее реагирует на неожиданное решение и на сигналы о будущем: формулировки заявления, прогнозы, ответы на пресс-конференции.",
          "An expected decision is usually already priced in. The market reacts more to a surprise decision and to signals about the future: the statement's wording, projections, answers at the press conference.") },
        { kind: "list", items: [
          l("Решение по ставке и голосование.", "The rate decision and the vote."),
          l("Изменения в тексте заявления по сравнению с прошлым.", "Changes in the statement's wording compared with the last one."),
          l("Прогнозы экономики и ставок, если публикуются.", "Economic and rate projections, if published."),
          l("Пресс-конференция: реакция может развернуться во время неё.", "The press conference: the reaction can reverse during it."),
        ] },
        { kind: "callout", tone: "note", text: l(
          "Даты заседаний публикуются заранее и есть в календаре AYRA. В эти часы спреды шире, а движения резче.",
          "Meeting dates are published in advance and appear in the AYRA calendar. During those hours spreads are wider and moves sharper.") },
      ],
    },
    {
      id: "fx",
      title: l("Ставки и валюты", "Rates and currencies"),
      blocks: [
        { kind: "claim", claim: "interpretation", text: l(
          "Если ожидания по ставке одной страны растут относительно другой, её валюта часто укрепляется: вложения в неё становятся доходнее. Но связь нестабильна: риск-аппетит, рост и другие факторы могут её перевесить.",
          "When expected rates in one country rise relative to another, its currency often strengthens: holding it pays more. But the link is unstable: risk appetite, growth and other factors can outweigh it.") },
      ],
    },
  ],
  mistakes: [
    { mistake: l("Ждать, что повышение ставки всегда укрепит валюту", "Expecting a rate rise to always strengthen the currency"),
      instead: l("Если повышение ожидалось, оно уже в цене. Важнее сигналы о дальнейших шагах.", "If the rise was expected it is already priced in. Signals about next steps matter more.") },
    { mistake: l("Смотреть только на номинальную ставку", "Looking only at the nominal rate"),
      instead: l("Сравнивайте ставку с инфляцией: реальная ставка точнее показывает жёсткость политики.", "Compare the rate with inflation: the real rate shows how tight policy is more accurately.") },
    { mistake: l("Торговать первую минуту после решения", "Trading the first minute after the decision"),
      instead: l("Реакция часто меняется во время пресс-конференции. Решайте по плану.", "The reaction often changes during the press conference. Decide by plan.") },
    { mistake: l("Путать цели разных центробанков", "Mixing up different central banks' goals"),
      instead: l("У ФРС двойной мандат, у ЕЦБ — приоритет стабильности цен. Это меняет, на какие данные они смотрят.", "The Fed has a dual mandate, the ECB puts price stability first. That changes which data they watch.") },
  ],
  takeaways: [
    l("Ставка влияет на экономику через стоимость денег, с задержкой.", "The rate affects the economy through the cost of money, with a delay."),
    l("ФРС: занятость и цены, 2% по PCE; ЕЦБ: 2% симметрично по HICP.", "Fed: employment and prices, 2% by PCE; ECB: 2% symmetric by HICP."),
    l("Реальная ставка ≈ номинальная − инфляция.", "Real rate ≈ nominal − inflation."),
    l("Рынок торгует ожиданиями будущих решений, а не только текущим.", "The market trades expectations of future decisions, not only the current one."),
  ],
  sources: sources("fedGoals", "fedTarget", "fedFomc", "ecbStrategy", "ecbRates"),
};
