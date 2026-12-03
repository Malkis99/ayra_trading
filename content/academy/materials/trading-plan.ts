import type { Material } from "../types";
import { l } from "./l";
import { sources } from "./sources";

export const material: Material = {
  topic: "topic_discipline",
  version: "1.1",
  reviewedAt: "2026-12-03",
  outcomes: [
    l("Составить торговый план из конкретных, проверяемых правил", "Build a trading plan from specific, checkable rules"),
    l("Отличить правило от пожелания", "Tell a rule from a wish"),
    l("Выполнять план по чек-листу и фиксировать отклонения", "Follow the plan by checklist and record deviations"),
    l("Менять правила осознанно, а не после каждой сделки", "Change rules deliberately, not after every trade"),
  ],
  sections: [
    {
      id: "why",
      title: l("Зачем план", "Why a plan"),
      blocks: [
        { kind: "p", text: l(
          "Торговый план — набор правил, принятых **до** сделки: что, когда и каким объёмом вы торгуете и когда не торгуете. Он переносит решения из момента эмоций в спокойное время.",
          "A trading plan is a set of rules made **before** the trade: what, when and with what size you trade, and when you do not. It moves decisions from the emotional moment to a calm one.") },
        { kind: "claim", claim: "fact", sources: ["gollwitzerSheeran2006"], text: l(
          "Планы, сформулированные как «если ситуация X — я делаю Y», в среднем заметно повышают достижение целей (мета-анализ 94 независимых проверок, 2006).",
          "Plans phrased as «if situation X, then I do Y» noticeably improve goal attainment on average (a meta-analysis of 94 independent tests, 2006).") },
        { kind: "callout", tone: "note", text: l(
          "План не гарантирует прибыль. Он делает результаты сопоставимыми: только при одинаковых правилах можно понять, работает ли подход. Мета-анализ изучал достижение целей в разных областях, а не трейдинг.",
          "A plan does not guarantee profit. It makes results comparable: only with consistent rules can you tell whether an approach works. The meta-analysis studied goal attainment in various fields, not trading.") },
      ],
    },
    {
      id: "parts",
      title: l("Из чего состоит план", "What the plan contains"),
      blocks: [
        { kind: "table", head: [l("Раздел", "Section"), l("Вопрос, на который отвечает", "Question it answers"), l("Пример правила", "Example rule")], rows: [
          [l("Рынки и время", "Markets and time"), l("Что и когда я торгую?", "What and when do I trade?"), l("EUR/USD и GBP/USD, 9:00–13:00 по моему времени", "EUR/USD and GBP/USD, 9:00–13:00 my time")],
          [l("Сетап", "Setup"), l("Какая ситуация даёт вход?", "What situation gives an entry?"), l("Откат к уровню в восходящей структуре на H1", "A pullback to a level in a rising H1 structure")],
          [l("Вход", "Entry"), l("Что именно запускает сделку?", "What exactly triggers the trade?"), l("Закрытие свечи выше уровня", "A candle close above the level")],
          [l("Риск", "Risk"), l("Сколько теряю и где стоп?", "How much do I lose and where is the stop?"), l("1% счёта, стоп за последним минимумом", "1% of the account, stop beyond the last low")],
          [l("Выход", "Exit"), l("Когда фиксирую прибыль?", "When do I take profit?"), l("Цель 2R или закрытие ниже уровня", "A 2R target or a close below the level")],
          [l("Ограничения", "Limits"), l("Когда прекращаю торговлю?", "When do I stop trading?"), l("После 2 убытков или −2% за день", "After 2 losses or −2% in a day")],
          [l("Новости", "News"), l("Что делаю перед важными данными?", "What do I do before major data?"), l("Не открываю сделки за 15 минут до релиза", "No new trades 15 minutes before a release")],
        ] },
        { kind: "p", text: l(
          "Числа в примерах — для иллюстрации. Свои значения выберите по своей стратегии, счёту и правилам брокера или проп-компании.",
          "The numbers in the examples are illustrations. Choose your own values for your strategy, account and broker or prop firm rules.") },
      ],
    },
    {
      id: "rule-vs-wish",
      title: l("Правило или пожелание", "Rule or wish"),
      blocks: [
        { kind: "claim", claim: "method", text: l(
          "Правило можно проверить после сделки ответом «да» или «нет». Если ответить нельзя — это пожелание.",
          "A rule can be checked after the trade with «yes» or «no». If you cannot answer, it is a wish.") },
        { kind: "table", head: [l("Пожелание", "Wish"), l("Правило", "Rule")], rows: [
          [l("Торговать только хорошие сетапы", "Only trade good setups"), l("Вход только при трёх условиях чек-листа", "Enter only when all three checklist conditions hold")],
          [l("Не рисковать много", "Don't risk too much"), l("Риск не более 1% счёта на сделку", "Risk no more than 1% of the account per trade")],
          [l("Не торговать на эмоциях", "Don't trade on emotion"), l("После двух убытков подряд — перерыв 30 минут", "After two losses in a row — a 30-minute break")],
        ] },
      ],
    },
    {
      id: "execution",
      title: l("Исполнение по чек-листу", "Execution by checklist"),
      blocks: [
        { kind: "figure", figure: "plan-flow", caption: l(
          "Каждое «нет» — пропуск сделки. Пропуск по правилу — это выполнение плана.",
          "Every «no» means skipping the trade. Skipping by the rules is following the plan.") },
        { kind: "list", ordered: true, items: [
          l("Проверка условий сетапа.", "Check the setup conditions."),
          l("Расчёт размера позиции от стопа.", "Size the position from the stop."),
          l("Проверка ограничений дня и календаря событий.", "Check the day's limits and the event calendar."),
          l("Вход, стоп и цель — сразу, а не «потом».", "Entry, stop and target — at once, not «later»."),
          l("Запись в журнал: соответствовала ли сделка плану.", "Journal entry: did the trade follow the plan."),
        ] },
      ],
    },
    {
      id: "changing",
      title: l("Как менять план", "How to change the plan"),
      blocks: [
        { kind: "claim", claim: "method", text: l(
          "Правила меняются по результатам серии сделок, а не одной. Изменение записывается с датой, чтобы сравнивать результаты до и после.",
          "Rules change based on a series of trades, not one. A change is recorded with a date so that results before and after can be compared.") },
        { kind: "details", summary: l("Почему не после каждой сделки", "Why not after every trade"), blocks: [
          { kind: "p", text: l(
            "Результат одной сделки во многом случаен. Если менять правила после каждого убытка, план превращается в набор реакций на шум, и проверить его уже нельзя.",
            "The result of one trade is largely random. Changing rules after every loss turns the plan into a set of reactions to noise that can no longer be tested.") },
        ] },
      ],
    },
  ],
  mistakes: [
    { mistake: l("Писать в плане пожелания вместо правил", "Writing wishes instead of rules"),
      instead: l("Каждое правило проверяется ответом «да/нет» после сделки.", "Every rule is checked with «yes/no» after the trade.") },
    { mistake: l("Держать план в голове", "Keeping the plan in your head"),
      instead: l("Записанный план нельзя незаметно «подправить» в моменте.", "A written plan cannot be quietly «adjusted» in the moment.") },
    { mistake: l("Считать пропущенную по правилам сделку ошибкой", "Treating a trade skipped by the rules as a mistake"),
      instead: l("Пропуск по правилу — дисциплина. Ошибка — вход вопреки правилу, даже прибыльный.", "Skipping by the rules is discipline. A mistake is entering against the rules, even profitably.") },
    { mistake: l("Менять правила после каждого убытка", "Changing rules after every loss"),
      instead: l("Оценивайте серию сделок и записывайте изменения с датой.", "Judge a series of trades and record changes with a date.") },
  ],
  takeaways: [
    l("План — правила, принятые до сделки, включая когда не торговать.", "A plan is rules made before the trade, including when not to trade."),
    l("Правило проверяется ответом «да/нет»; иначе это пожелание.", "A rule is checked with «yes/no»; otherwise it is a wish."),
    l("Исполнение — по чек-листу, отклонения — в журнал.", "Execution follows the checklist; deviations go into the journal."),
    l("Правила меняются по серии сделок и с датой.", "Rules change on a series of trades, with a date."),
  ],
  sources: sources("gollwitzerSheeran2006"),
};
