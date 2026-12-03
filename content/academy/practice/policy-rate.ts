import type { PracticeSet } from "../types";
import { ch, l } from "./h";

export const practice: PracticeSet = {
  topic: "topic_policy_rate",
  version: "1.0",
  reviewedAt: "2026-12-03",
  tasks: [
    {
      id: "pr-policy-rate-01", kind: "single", section: "which-rate",
      prompt: l("Что такое эффективная ставка по федеральным фондам (EFFR)?", "What is the effective federal funds rate (EFFR)?"),
      choices: [
        ch("a", "Диапазон, который устанавливает FOMC", "The range the FOMC sets", "Это целевой диапазон — ориентир политики.", "That is the target range — the policy target."),
        ch("b", "Процент, который ФРС платит на резервы банков", "The interest the Fed pays on banks' reserves", "Это IORB — инструмент, который помогает удерживать ставку в диапазоне.", "That is IORB — a tool that helps keep the rate in the range."),
        ch("c", "Медиана ставок овернайт-сделок на рынке федеральных фондов, взвешенная по объёму", "The volume-weighted median of overnight federal funds transactions", "Верно: её рассчитывает и публикует ФРБ Нью-Йорка.", "Right: the New York Fed computes and publishes it."),
        ch("d", "Ставка, по которой ФРС кредитует банки через учётное окно", "The rate at which the Fed lends to banks through the discount window", "Это ставка основного кредита; с марта 2020 года она на верхней границе диапазона.", "That is the primary credit rate; since March 2020 it sits at the top of the range."),
      ],
      correct: ["c"],
      explanation: l("У ФРС три разных числа: целевой диапазон (FOMC), фактическая ставка EFFR (рынок) и ставки инструментов ФРС. Их путают чаще всего.", "The Fed has three different numbers: the target range (FOMC), the actual EFFR (the market) and the Fed's tool rates. They are the most often confused."),
    },
    {
      id: "pr-policy-rate-02", kind: "numeric", section: "real-rate",
      context: [l("Номинальная ставка 5%, инфляция 3% (условные числа).", "Nominal rate 5%, inflation 3% (hypothetical numbers).")],
      prompt: l("Чему равна реальная ставка по точной формуле, в процентах (два знака после запятой)?", "What is the real rate by the exact formula, in percent (two decimals)?"),
      answer: 1.94, tolerance: 0.01, decimals: 2, unit: l("%", "%"),
      solution: [
        l("Точно: (1 + 0,05) ÷ (1 + 0,03) − 1 = 0,019417… ≈ 1,94%.", "Exactly: (1 + 0.05) ÷ (1 + 0.03) − 1 = 0.019417… ≈ 1.94%."),
        l("Приближённо: 5% − 3% = 2%.", "Approximately: 5% − 3% = 2%."),
      ],
      traps: [{ value: 2, feedback: l("2% — приближённая формула «номинальная − инфляция». Вопрос просил точную: 1,94%.", "2% is the approximation «nominal − inflation». The question asked for the exact one: 1.94%.") }],
      explanation: l("При небольших ставках разница между формулами мала, поэтому часто пользуются приближённой. Реальная ставка точнее номинальной показывает жёсткость условий.", "With low rates the two formulas differ little, so the approximation is common. The real rate shows how tight conditions are more accurately than the nominal one."),
    },
    {
      id: "pr-policy-rate-03", kind: "scenario", section: "decision-day",
      context: [l("ЦБ повысил ставку на 0,25 п.п. — именно этого ожидал рынок. В заявлении появилась фраза о паузе в дальнейших повышениях. Валюта страны снизилась.",
        "A central bank raised its rate by 0.25 pp — exactly what the market expected. The statement added a line about pausing further hikes. The country's currency fell.")],
      prompt: l("Какое объяснение наиболее обосновано?", "Which explanation is best grounded?"),
      choices: [
        ch("a", "Рынок ошибся: повышение ставки всегда укрепляет валюту", "The market got it wrong: a rate hike always strengthens the currency", "«Всегда» неверно: ожидаемое повышение уже в цене.", "«Always» is wrong: an expected hike is already priced in."),
        ch("b", "Повышение было в цене; рынок отреагировал на сигнал о будущем — ожидания дальнейших повышений снизились", "The hike was priced in; the market reacted to the signal about the future — expectations of further hikes fell", "Верно, и это интерпретация: связь ставок и валют нестабильна.", "Right, and it is an interpretation: the link between rates and currencies is unstable."),
        ch("c", "Валюта упала из-за ошибки в данных ЦБ", "The currency fell because of an error in the central bank's data", "Для такого вывода нет оснований.", "There is no basis for that conclusion."),
      ],
      correct: ["b"],
      explanation: l("Рынок торгует ожиданиями будущих решений: формулировки заявления, прогнозы и пресс-конференция могут значить больше, чем само решение.", "The market trades expectations of future decisions: the statement's wording, projections and the press conference can matter more than the decision itself."),
    },
    {
      id: "pr-policy-rate-04", kind: "multiple", section: "mandates",
      prompt: l("Что верно о целях и устройстве ФРС и ЕЦБ?", "What is true of the Fed's and the ECB's goals and set-up?"),
      choices: [
        ch("a", "ФРС стремится к максимальной занятости и стабильности цен", "The Fed pursues maximum employment and price stability", "Верно: двойной мандат.", "Right: the dual mandate."),
        ch("b", "ФРС ориентируется на 2% инфляции по индексу CPI", "The Fed targets 2% inflation by the CPI", "Нет: цель ФРС — 2% по индексу PCE.", "No: the Fed's goal is 2% by the PCE index."),
        ch("c", "Цель ЕЦБ — 2% в среднесрочной перспективе, симметрично, по HICP", "The ECB aims for 2% over the medium term, symmetric, by the HICP", "Верно.", "Right."),
        ch("d", "FOMC проводит двенадцать плановых заседаний в год", "The FOMC holds twelve scheduled meetings a year", "Нет: восемь плановых заседаний.", "No: eight scheduled meetings."),
        ch("e", "ЕЦБ задаёт направленность политики через ставку по депозитам", "The ECB steers its policy stance through the deposit facility rate", "Верно.", "Right."),
      ],
      correct: ["a", "c", "e"],
      explanation: l("Разные мандаты меняют, на какие данные смотрят центробанки. Поэтому одна и та же цифра может по-разному влиять на ФРС и ЕЦБ.", "Different mandates change which data central banks watch. So the same figure can affect the Fed and the ECB differently."),
    },
    {
      id: "pr-policy-rate-05", kind: "single", section: "which-rate",
      prompt: l("Зачем ФРС меняет ставку IORB?", "Why does the Fed adjust the IORB rate?"),
      choices: [
        ch("a", "Чтобы удерживать ставку по федеральным фондам в целевом диапазоне", "To keep the federal funds rate in the target range", "Верно: изменения IORB помогают сдвигать ставку по федеральным фондам в диапазон, заданный FOMC.", "Right: IORB adjustments help move the federal funds rate into the range set by the FOMC."),
        ch("b", "Чтобы установить целевой диапазон", "To set the target range", "Диапазон устанавливает FOMC; IORB — инструмент.", "The FOMC sets the range; IORB is a tool."),
        ch("c", "Чтобы задать курс доллара", "To set the dollar's exchange rate", "ФРС не задаёт курс доллара через IORB.", "The Fed does not set the dollar's exchange rate through IORB."),
      ],
      correct: ["a"],
      explanation: l("Ориентир (диапазон), результат (EFFR) и инструменты (IORB, учётное окно) — разные уровни одной системы.", "The target (range), the outcome (EFFR) and the tools (IORB, discount window) are different levels of one system."),
    },
    {
      id: "pr-policy-rate-06", kind: "mistake", section: "decision-day",
      context: [
        l("1. Посмотрел дату заседания в календаре заранее.", "1. Looked up the meeting date in the calendar in advance."),
        l("2. Открыл сделку в первую минуту после решения: «ставку подняли — валюта вырастет».", "2. Opened a trade in the first minute after the decision: «the rate went up — the currency will rise»."),
        l("3. Сравнил ставку с инфляцией, чтобы оценить реальную жёсткость политики.", "3. Compared the rate with inflation to judge how tight policy really is."),
        l("4. Закрыл позицию во время пресс-конференции не по плану, а «потому что страшно».", "4. Closed the position during the press conference not by plan but «because it felt scary»."),
      ],
      prompt: l("Какие пункты — ошибки?", "Which points are mistakes?"),
      choices: [
        ch("a", "Пункт 1", "Point 1", "Не ошибка: даты публикуются заранее и входят в план.", "Not a mistake: dates are published in advance and belong in the plan."),
        ch("b", "Пункт 2", "Point 2", "Ошибка: повышение могло быть в цене, а реакция часто меняется во время пресс-конференции.", "A mistake: the hike may have been priced in, and the reaction often changes during the press conference."),
        ch("c", "Пункт 3", "Point 3", "Не ошибка: реальная ставка точнее показывает жёсткость.", "Not a mistake: the real rate shows tightness more accurately."),
        ch("d", "Пункт 4", "Point 4", "Ошибка: решение принято под эмоцией, а не по плану.", "A mistake: the decision came from emotion, not the plan."),
      ],
      correct: ["b", "d"],
      explanation: l("В день решения спреды шире, а движения резче. Что делать до, во время и после решения, определяется планом заранее.", "On decision day spreads are wider and moves sharper. What to do before, during and after the decision is set by the plan in advance."),
    },
  ],
};
