import type { Material } from "../types";
import { l } from "./l";
import { sources } from "./sources";

export const material: Material = {
  topic: "topic_journal",
  version: "1.1",
  reviewedAt: "2026-12-03",
  outcomes: [
    l("Записывать сделку так, чтобы её можно было разобрать через месяц", "Record a trade so that it can be reviewed a month later"),
    l("Разбирать качество решения отдельно от результата", "Review decision quality separately from the outcome"),
    l("Находить повторяющиеся ошибки по серии записей, а не по одной сделке", "Find recurring mistakes across a series of entries, not one trade"),
  ],
  sections: [
    {
      id: "why",
      title: l("Зачем журнал", "Why a journal"),
      blocks: [
        { kind: "p", text: l(
          "Вспоминая сделку после результата, легко подстроить причины под него. Журнал сохраняет, **что вы знали и думали в момент решения**, — на это и опирается разбор.",
          "Recalling a trade after the outcome, it is easy to fit the reasons to it. A journal preserves **what you knew and thought at the moment of decision** — and that is what a review relies on.") },
        { kind: "claim", claim: "fact", sources: ["baronHershey1988"], text: l(
          "Люди склонны оценивать одно и то же решение лучше, если оно закончилось хорошо (Бэрон и Херши, 1988).",
          "People tend to rate the same decision better when it ended well (Baron and Hershey, 1988).") },
        { kind: "claim", claim: "method", text: l(
          "Поэтому причину и план записывают до результата: при разборе видно, что было известно в момент решения. Это практический приём; исследование Бэрона и Херши не проверяло ведение журнала.",
          "That is why the reason and the plan are written down before the outcome: the review then shows what was known at the moment of decision. It is a practical technique; Baron and Hershey's study did not test journaling.") },
      ],
    },
    {
      id: "what-to-record",
      title: l("Что записывать", "What to record"),
      blocks: [
        { kind: "table", head: [l("Когда", "When"), l("Что", "What")], rows: [
          [l("До входа", "Before entry"), l("Сетап по плану, причина входа одной фразой, стоп, цель, риск в деньгах, условие, при котором идея неверна", "The planned setup, the entry reason in one sentence, stop, target, money at risk, the condition that makes the idea wrong")],
          [l("При входе", "At entry"), l("Время, цена, объём, эмоция и уверенность (например, от 1 до 5)", "Time, price, size, emotion and confidence (e.g. 1 to 5)")],
          [l("После выхода", "After exit"), l("Цена и причина выхода, результат в деньгах и в R, скриншот", "Exit price and reason, result in money and in R, a screenshot")],
          [l("Разбор", "Review"), l("Соответствовала ли сделка плану, что было сделано хорошо, что изменить", "Did the trade follow the plan, what was done well, what to change")],
        ] },
        { kind: "callout", tone: "note", text: l(
          "В сделке журнала AYRA для этого есть поля: стратегия, причина входа, стоп, эмоции, ошибки, оценка исполнения, заметки и скриншоты. Достаточно заполнять их сразу, а не по памяти в конце недели.",
          "An AYRA journal trade has fields for this: strategy, entry reason, stop, emotions, mistakes, execution rating, notes and screenshots. Just fill them in at once, not from memory at the end of the week.") },
      ],
    },
    {
      id: "decision-vs-outcome",
      title: l("Решение и результат — разные оценки", "Decision and outcome are separate grades"),
      blocks: [
        { kind: "table", head: [l("", ""), l("Результат: прибыль", "Outcome: profit"), l("Результат: убыток", "Outcome: loss")], rows: [
          [l("Решение по плану", "Decision by plan"), l("План соблюдён, результат положительный. Одна сделка не доказывает, что план хорош", "Plan followed, positive result. One trade does not prove the plan is good"), l("План соблюдён, результат отрицательный. Одна сделка не доказывает, что план плох", "Plan followed, negative result. One trade does not prove the plan is bad")],
          [l("Решение вне плана", "Decision off plan"), l("План нарушен, результат положительный. Прибыль может закрепить нарушение", "Plan broken, positive result. The profit can reinforce the breach"), l("План нарушен, результат отрицательный. Ошибка процесса", "Plan broken, negative result. A process mistake")],
        ] },
        { kind: "claim", claim: "method", text: l(
          "Оценивайте каждую сделку по двум вопросам: «соблюдён ли план?» и «каким был результат?». Улучшать нужно прежде всего строку «вне плана», даже если там прибыль.",
          "Grade every trade on two questions: «was the plan followed?» and «what was the result?». Improve the «off plan» row first, even where it shows a profit.") },
        { kind: "p", text: l(
          "Соблюдение плана говорит о процессе, а не о качестве самого плана. Хорош ли план, видно только по серии сделок: даже план с отрицательным ожиданием иногда даёт прибыль.",
          "Following the plan speaks about the process, not about the quality of the plan itself. Whether the plan is good shows only over a series of trades: even a plan with negative expectancy sometimes makes a profit.") },
      ],
    },
    {
      id: "review",
      title: l("Как разбирать объективно", "How to review objectively"),
      blocks: [
        { kind: "list", ordered: true, items: [
          l("Разбирайте серию: например, последние 20 сделок, а не одну.", "Review a series: for example, the last 20 trades, not one."),
          l("Считайте долю сделок по плану и результат отдельно для сделок по плану и вне плана.", "Count the share of trades by plan and the result separately for on-plan and off-plan trades."),
          l("Ищите повторы: одно и то же время, эмоция, сетап, ошибка.", "Look for repeats: the same time, emotion, setup, mistake."),
          l("Выберите одно изменение на следующую серию и запишите его с датой.", "Choose one change for the next series and record it with a date."),
        ] },
        { kind: "example", title: l("Что может показать разбор", "What a review can reveal"),
          steps: [
            l("Из 20 сделок 14 по плану, 6 — вне плана.", "Of 20 trades, 14 followed the plan and 6 did not."),
            l("Сделки по плану: в сумме +3R. Вне плана: в сумме −4R.", "On-plan trades: +3R in total. Off-plan: −4R in total."),
            l("5 из 6 сделок вне плана открыты в течение 15 минут после убытка.", "5 of the 6 off-plan trades were opened within 15 minutes of a loss."),
          ],
          result: l("Вывод для следующей серии: пауза после убытка. Числа условные — смысл в способе разбора.", "Takeaway for the next series: a pause after a loss. The numbers are hypothetical — the point is the review method.") },
        { kind: "details", summary: l("Тон разбора", "The tone of the review"), blocks: [
          { kind: "p", text: l(
            "Разбор — это поиск причин, а не наказание. Формулируйте выводы как действия («ставлю стоп сразу при входе»), а не как оценки себя («я недисциплинированный»).",
            "A review looks for causes, not punishment. Phrase conclusions as actions («I set the stop at entry»), not as judgements of yourself («I'm undisciplined»).") },
        ] },
      ],
    },
  ],
  mistakes: [
    { mistake: l("Записывать сделки по памяти в конце недели", "Recording trades from memory at the end of the week"),
      instead: l("Причину и эмоцию — до или сразу при входе, пока результат неизвестен.", "Reason and emotion — before or right at entry, while the outcome is unknown.") },
    { mistake: l("Оценивать сделку только по прибыли", "Grading a trade only by profit"),
      instead: l("Две оценки: соблюдение плана и результат. Прибыль вне плана — сигнал риска.", "Two grades: plan adherence and result. A profit off plan is a risk signal.") },
    { mistake: l("Делать выводы по одной сделке", "Drawing conclusions from one trade"),
      instead: l("Ищите повторы на серии из 20 и более сделок.", "Look for repeats over a series of 20 or more trades.") },
    { mistake: l("Менять всё сразу после разбора", "Changing everything at once after a review"),
      instead: l("Одно изменение на серию — иначе не понять, что сработало.", "One change per series — otherwise you cannot tell what worked.") },
  ],
  takeaways: [
    l("Журнал хранит, что вы знали в момент решения, а не после.", "A journal keeps what you knew at the moment of decision, not after."),
    l("Решение и результат оцениваются отдельно.", "Decision and outcome are graded separately."),
    l("Выводы — по серии сделок, по одному изменению за раз.", "Conclusions come from a series of trades, one change at a time."),
    l("Тон разбора — поиск причин, а не самообвинение.", "The tone of a review is finding causes, not self-blame."),
  ],
  sources: sources("baronHershey1988"),
};
