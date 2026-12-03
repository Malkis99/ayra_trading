import type { PracticeSet } from "../types";
import { ch, l } from "./h";

export const practice: PracticeSet = {
  topic: "topic_discipline",
  version: "1.0",
  reviewedAt: "2026-12-03",
  tasks: [
    {
      id: "pr-discipline-01", kind: "single", section: "rule-vs-wish",
      prompt: l("Какая формулировка — правило, а не пожелание?", "Which wording is a rule rather than a wish?"),
      choices: [
        ch("a", "«Торгую только качественные сетапы»", "«I only trade quality setups»", "Что такое «качественный», не определено — после сделки не ответить «да/нет».", "«Quality» is undefined — you cannot answer «yes/no» after the trade."),
        ch("b", "«Не жадничаю с целью»", "«I don't get greedy with targets»", "Пожелание: нет проверяемого условия.", "A wish: there is no checkable condition."),
        ch("c", "«Не открываю сделки за 15 минут до релизов из календаря»", "«No new trades 15 minutes before calendar releases»", "Верно: после сделки однозначно видно, соблюдено ли правило.", "Right: after the trade it is clear whether the rule was kept."),
        ch("d", "«Внимательно слежу за рынком»", "«I watch the market closely»", "Пожелание: нельзя проверить ответом «да/нет».", "A wish: it cannot be checked with «yes/no»."),
      ],
      correct: ["c"],
      explanation: l("Правило проверяется после сделки ответом «да» или «нет». 15 минут — пример: своё значение выбираете вы.", "A rule is checked after the trade with «yes» or «no». 15 minutes is an example: you choose your own value."),
    },
    {
      id: "pr-discipline-02", kind: "multiple", section: "parts",
      prompt: l("Что должно быть в торговом плане по уроку?", "What belongs in a trading plan according to the lesson?"),
      choices: [
        ch("a", "Когда я не торгую: дневные ограничения, время новостей", "When I do not trade: daily limits, news times", "Верно: правила «когда не торговать» — такая же часть плана.", "Right: «when not to trade» rules are just as much part of the plan."),
        ch("b", "Прогноз, куда пойдёт рынок на неделю", "A forecast of where the market goes this week", "План — набор правил, а не прогноз; он работает при любом движении.", "A plan is a set of rules, not a forecast; it works whatever the market does."),
        ch("c", "Сколько я теряю и где стоп", "How much I lose and where the stop is", "Верно.", "Right."),
        ch("d", "Какая ситуация даёт вход и что именно его запускает", "What situation gives an entry and what exactly triggers it", "Верно.", "Right."),
      ],
      correct: ["a", "c", "d"],
      explanation: l("План переносит решения из момента эмоций в спокойное время: что, когда, каким объёмом торговать — и когда не торговать.", "A plan moves decisions from the emotional moment to a calm one: what, when and with what size to trade — and when not to."),
    },
    {
      id: "pr-discipline-03", kind: "scenario", section: "execution",
      context: [l("По плану после двух убытков за день торговля прекращается. Два убытка уже есть. Появляется сетап из плана; позже видно, что сделка была бы прибыльной.",
        "The plan stops trading for the day after two losses. There have been two. A planned setup appears; later it turns out the trade would have won.")],
      prompt: l("Был ли пропуск этой сделки ошибкой?", "Was skipping this trade a mistake?"),
      choices: [
        ch("a", "Нет: пропуск по правилу — это выполнение плана", "No: skipping by the rules is following the plan", "Верно. Если такие пропуски регулярно мешают, правило пересматривают по серии сделок, с датой.", "Right. If such skips keep getting in the way, the rule is reviewed over a series of trades, with a date."),
        ch("b", "Да: сделка оказалась бы прибыльной", "Yes: the trade would have won", "Это оценка по результату. Решение оценивают по правилам, известным в момент выбора.", "That is judging by outcome. A decision is judged by the rules known at the moment of choice."),
        ch("c", "Да, потому что сетап был из плана", "Yes, because the setup was in the plan", "Дневное ограничение — тоже часть плана, и оно стоит выше отдельного сетапа.", "The daily limit is also part of the plan, and it stands above a single setup."),
      ],
      correct: ["a"],
      explanation: l("Ошибка — вход вопреки правилу, даже прибыльный. Пропуск по правилу — дисциплина.", "A mistake is entering against a rule, even profitably. Skipping by the rules is discipline."),
    },
    {
      id: "pr-discipline-04", kind: "scenario", section: "changing",
      context: [l("После одного крупного убытка трейдер хочет сразу поменять правило стопа и правило входа.", "After one large loss a trader wants to change the stop rule and the entry rule at once.")],
      prompt: l("Как поступить по методике урока?", "What does the lesson's method suggest?"),
      choices: [
        ch("a", "Поменять оба правила сейчас, пока убыток свеж в памяти", "Change both rules now, while the loss is fresh", "Одна сделка во многом случайна; так план превращается в реакции на шум.", "One trade is largely random; this turns the plan into reactions to noise."),
        ch("b", "Записать наблюдение, оценить правила на серии сделок и менять по одному, с датой", "Note the observation, judge the rules over a series of trades and change one at a time, with a date", "Верно: так можно сравнить результаты до и после изменения.", "Right: then results before and after the change can be compared."),
        ch("c", "Никогда не менять правила", "Never change the rules", "Правила меняют, но по серии и с записью, а не после каждой сделки.", "Rules do change, but over a series and on record, not after every trade."),
      ],
      correct: ["b"],
      explanation: l("Изменение с датой делает план проверяемым. Изменение после каждого убытка — нет.", "A dated change keeps the plan testable. A change after every loss does not."),
    },
    {
      id: "pr-discipline-05", kind: "mistake", section: "execution",
      context: [
        l("1. Вошёл в сделку, а стоп решил поставить «чуть позже».", "1. Entered a trade and decided to set the stop «a bit later»."),
        l("2. План держу в голове — так быстрее.", "2. I keep the plan in my head — it's quicker."),
        l("3. Перед входом проверил дневные ограничения и календарь.", "3. Checked the daily limits and the calendar before entry."),
        l("4. После сделки отметил в журнале, соответствовала ли она плану.", "4. After the trade noted in the journal whether it followed the plan."),
      ],
      prompt: l("Какие пункты — ошибки?", "Which points are mistakes?"),
      choices: [
        ch("a", "Пункт 1", "Point 1", "Ошибка: вход, стоп и цель — сразу, а не «потом».", "A mistake: entry, stop and target go in at once, not «later»."),
        ch("b", "Пункт 2", "Point 2", "Ошибка: план в голове легко незаметно «подправить» в моменте.", "A mistake: a plan in your head is easy to quietly «adjust» in the moment."),
        ch("c", "Пункт 3", "Point 3", "Не ошибка: это шаг чек-листа.", "Not a mistake: it is a checklist step."),
        ch("d", "Пункт 4", "Point 4", "Не ошибка: так отклонения попадают в разбор.", "Not a mistake: that is how deviations reach the review."),
      ],
      correct: ["a", "b"],
      explanation: l("Исполнение по чек-листу и запись отклонений делают план работающим, а не декларацией.", "Execution by checklist and recording deviations make the plan work rather than stay a declaration."),
    },
  ],
};
