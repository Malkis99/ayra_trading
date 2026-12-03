import type { PracticeSet } from "../types";
import { ch, l } from "./h";

export const practice: PracticeSet = {
  topic: "topic_journal",
  version: "1.0",
  reviewedAt: "2026-12-03",
  tasks: [
    {
      id: "pr-journal-01", kind: "single", section: "decision-vs-outcome",
      context: [l("Сделка открыта строго по плану и закрылась по стопу с убытком 1R.", "A trade was opened strictly by plan and closed at the stop for a 1R loss.")],
      prompt: l("Как её оценить?", "How do you grade it?"),
      choices: [
        ch("a", "Плохое решение: сделка убыточная", "A bad decision: the trade lost", "Это оценка по результату. Убыток бывает и при решении по плану.", "That is judging by outcome. A loss happens to on-plan decisions too."),
        ch("b", "Нужно сразу поменять план", "The plan must be changed at once", "План оценивают по серии сделок, а не по одной.", "A plan is judged over a series of trades, not one."),
        ch("c", "План соблюдён, результат отрицательный; одна сделка не доказывает, что план плох", "Plan followed, negative result; one trade does not prove the plan is bad", "Верно: процесс и результат оцениваются отдельно.", "Right: process and outcome are graded separately."),
      ],
      correct: ["c"],
      explanation: l("Две оценки — «соблюдён ли план?» и «каким был результат?». Качество самого плана видно только по серии.", "Two grades — «was the plan followed?» and «what was the result?». The quality of the plan itself shows only over a series."),
    },
    {
      id: "pr-journal-02", kind: "numeric", section: "review",
      context: [l("За 25 сделок: 18 по плану — в сумме +5R, 7 вне плана — в сумме −6R.", "Over 25 trades: 18 on plan — +5R in total, 7 off plan — −6R in total.")],
      prompt: l("Каков средний результат одной сделки вне плана, в R (два знака после запятой)?", "What is the average result of one off-plan trade, in R (two decimals)?"),
      answer: -0.86, tolerance: 0.005, decimals: 2, unit: l("R", "R"),
      solution: [l("−6R ÷ 7 = −0,857… ≈ −0,86R.", "−6R ÷ 7 = −0.857… ≈ −0.86R.")],
      assumptions: l("Числа условные; на семи сделках среднее сильно зависит от случайности.", "Hypothetical numbers; over seven trades the average depends heavily on chance."),
      traps: [
        { value: -0.24, feedback: l("Сумма разделена на все 25 сделок. Вопрос — о среднем только для сделок вне плана.", "The sum was divided by all 25 trades. The question asks for the average of off-plan trades only.") },
        { value: 0.86, feedback: l("Знак потерян: сделки вне плана в сумме убыточны.", "The sign is lost: the off-plan trades lost in total.") },
      ],
      explanation: l("Разделение сделок на «по плану» и «вне плана» показывает, где теряется результат. Вывод — одно изменение на следующую серию.", "Splitting trades into «on plan» and «off plan» shows where results are lost. The takeaway is one change for the next series."),
    },
    {
      id: "pr-journal-03", kind: "multiple", section: "what-to-record",
      prompt: l("Что записывают до того, как известен результат сделки?", "What is recorded before the trade's outcome is known?"),
      choices: [
        ch("a", "Причину входа одной фразой", "The entry reason in one sentence", "Верно.", "Right."),
        ch("b", "Стоп и риск в деньгах", "The stop and the money at risk", "Верно.", "Right."),
        ch("c", "Результат в R", "The result in R", "Нет: его записывают после выхода.", "No: it is recorded after the exit."),
        ch("d", "Условие, при котором идея неверна", "The condition that makes the idea wrong", "Верно.", "Right."),
      ],
      correct: ["a", "b", "d"],
      explanation: l("Запись до результата сохраняет, что вы знали в момент решения. Тогда разбор опирается на неё, а не на память, подстроенную под исход.", "A record made before the outcome keeps what you knew at the moment of decision. The review then rests on it, not on memory fitted to the outcome."),
    },
    {
      id: "pr-journal-04", kind: "single", section: "why",
      prompt: l("Что показало исследование Бэрона и Херши (1988) — и чего оно не проверяло?", "What did Baron and Hershey's study (1988) show — and what did it not test?"),
      choices: [
        ch("a", "Показало, что журнал защищает трейдеров от ошибок", "It showed that a journal protects traders from mistakes", "Ведение журнала в исследовании не проверялось.", "The study did not test journaling."),
        ch("b", "Показало, что одно и то же решение оценивают лучше при хорошем исходе; ведение журнала не проверяло", "It showed the same decision is rated better after a good outcome; it did not test journaling", "Верно: запись до результата — практический приём, выведенный из этого результата.", "Right: recording before the outcome is a practical technique derived from that finding."),
        ch("c", "Показало, что люди оценивают решения независимо от исхода", "It showed people rate decisions regardless of outcome", "Наоборот: исход влиял на оценку.", "The opposite: the outcome affected the rating."),
      ],
      correct: ["b"],
      explanation: l("Различать результат исследования и рекомендацию на его основе — часть честного обучения.", "Telling a research finding from a recommendation based on it is part of honest learning."),
    },
    {
      id: "pr-journal-05", kind: "scenario", section: "decision-vs-outcome",
      context: [l("Сделка вне плана: вход без сигнала, объём больше обычного. Результат — +3R.", "An off-plan trade: entry without a signal, larger size than usual. Result: +3R.")],
      prompt: l("Как её записать при разборе?", "How do you record it in the review?"),
      choices: [
        ch("a", "Удачная сделка — повторить такой вход", "A good trade — repeat this entry", "Прибыль не подтверждает решение, нарушившее план.", "A profit does not validate a decision that broke the plan."),
        ch("b", "Не записывать: прибыль есть, разбирать нечего", "Not record it: there is a profit, nothing to review", "Без записи нарушение незаметно повторится.", "Without a record the breach quietly repeats."),
        ch("c", "План нарушен, результат положительный; отметить нарушение — прибыль может его закрепить", "Plan broken, positive result; mark the breach — the profit can reinforce it", "Верно: улучшать в первую очередь строку «вне плана», даже где там прибыль.", "Right: improve the «off plan» row first, even where it shows a profit."),
      ],
      correct: ["c"],
      explanation: l("Прибыль вне плана — сигнал риска: она учит повторять то, что не входит в проверенные правила.", "A profit off plan is a risk signal: it teaches you to repeat what is not in your tested rules."),
    },
    {
      id: "pr-journal-06", kind: "mistake", section: "review",
      context: [
        l("1. Вывод разбора: «Я недисциплинированный».", "1. Review conclusion: «I'm undisciplined»."),
        l("2. Изменил сразу три правила.", "2. Changed three rules at once."),
        l("3. Сделал вывод по одной самой неудачной сделке.", "3. Drew a conclusion from the single worst trade."),
        l("4. Выбрал одно изменение на следующую серию и записал его с датой.", "4. Chose one change for the next series and recorded it with a date."),
      ],
      prompt: l("Какие пункты — ошибки разбора?", "Which points are review mistakes?"),
      choices: [
        ch("a", "Пункт 1", "Point 1", "Ошибка: вывод — оценка себя, а не действие. Лучше: «ставлю стоп сразу при входе».", "A mistake: it judges yourself rather than naming an action. Better: «I set the stop at entry»."),
        ch("b", "Пункт 2", "Point 2", "Ошибка: при трёх изменениях не понять, что сработало.", "A mistake: with three changes you cannot tell what worked."),
        ch("c", "Пункт 3", "Point 3", "Ошибка: выводы делают по серии, например из 20 сделок.", "A mistake: conclusions come from a series, for example 20 trades."),
        ch("d", "Пункт 4", "Point 4", "Не ошибка: так и рекомендует урок.", "Not a mistake: that is what the lesson recommends."),
      ],
      correct: ["a", "b", "c"],
      explanation: l("Разбор — поиск причин, а не наказание. Выводы — по серии, действием, по одному изменению за раз.", "A review looks for causes, not punishment. Conclusions come from a series, as actions, one change at a time."),
    },
  ],
};
