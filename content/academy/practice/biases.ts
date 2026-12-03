import type { PracticeSet } from "../types";
import { ch, l } from "./h";

export const practice: PracticeSet = {
  topic: "topic_biases",
  version: "1.0",
  reviewedAt: "2026-12-03",
  tasks: [
    {
      id: "pr-biases-01", kind: "scenario", section: "anchoring",
      context: [l("Покупка по 1,2500, стоп по плану — 1,2440. Цена подходит к стопу, и трейдер переносит его ниже: «Цена вернётся хотя бы к моей цене входа».",
        "A buy at 1.2500, the planned stop at 1.2440. Price nears the stop, and the trader moves it lower: «Price will at least come back to my entry».")],
      prompt: l("Какое искажение здесь видно яснее всего?", "Which bias shows most clearly here?"),
      choices: [
        ch("a", "Предвзятость подтверждения", "Confirmation bias", "Она про поиск подтверждающей информации; здесь опорой служит число — цена входа.", "That is about seeking confirming information; here the anchor is a number — the entry price."),
        ch("b", "Якорение на цене входа", "Anchoring on the entry price", "Верно: цена входа стала «справедливой», хотя рынку она безразлична. Сюда же подмешивается неприятие потерь.", "Right: the entry price became the «fair» price, though the market does not care about it. Loss aversion is mixed in too."),
        ch("c", "Оценка по результату", "Outcome bias", "Она про оценку решения после исхода; здесь решение ещё не закончено.", "That is about judging a decision after its outcome; here the decision is not finished."),
      ],
      correct: ["b"],
      explanation: l("Цена входа — якорь, а не ориентир. Выход определяет стоп из плана, заданный до сделки.", "The entry price is an anchor, not a guide. The exit is set by the plan's stop, decided before the trade."),
    },
    {
      id: "pr-biases-02", kind: "single", section: "confirmation",
      context: [l("После покупки трейдер читает только аналитику «за рост», а новый минимум называет «ложным пробоем».", "After buying, a trader reads only bullish analysis and calls a new low a «false breakout».")],
      prompt: l("Какой приём из урока помогает в такой ситуации?", "Which technique from the lesson helps in this situation?"),
      choices: [
        ch("a", "Читать ещё больше аналитики, чтобы укрепиться в решении", "Read even more analysis to feel surer", "Это усиливает искажение, а не ослабляет.", "That strengthens the bias rather than weakening it."),
        ch("b", "Закрывать любую позицию после первого минимума", "Close any position after the first low", "Это новое правило «на эмоциях», а не приём против искажения.", "That is a new rule made on emotion, not a technique against the bias."),
        ch("c", "Просто знать о предвзятости подтверждения", "Simply know about confirmation bias", "Само знание не гарантирует защиты.", "Knowing alone does not guarantee protection."),
        ch("d", "До входа записать, что докажет неправоту, — и проверять именно это", "Before entry write down what would prove you wrong — and check exactly that", "Верно: заранее заданное условие опровержения проверяется ответом «да/нет».", "Right: a refutation condition set in advance is checked with «yes/no»."),
      ],
      correct: ["d"],
      explanation: l("Против искажений урок предлагает процедуру: правила до сделки и разбор после. Это методика, а не доказанное средство.", "The lesson offers a procedure against biases: rules before the trade and review after. It is a method, not a proven cure."),
    },
    {
      id: "pr-biases-03", kind: "multiple", section: "outcome-bias",
      prompt: l("Что верно об оценке решений по результату?", "What is true of judging decisions by their outcome?"),
      choices: [
        ch("a", "Прибыльная сделка не обязательно была хорошим решением", "A winning trade was not necessarily a good decision", "Верно: при вероятностном исходе прибыль бывает и у плохого решения.", "Right: with probabilistic outcomes a bad decision can still win."),
        ch("b", "В экспериментах Бэрона и Херши одно и то же решение оценивали лучше, если оно закончилось хорошо", "In Baron and Hershey's experiments the same decision was rated better when it ended well", "Верно: это и есть оценка по результату.", "Right: that is outcome bias."),
        ch("c", "Убыточная сделка — признак плохого решения", "A losing trade is a sign of a bad decision", "Нет: убыток бывает и при решении строго по хорошему плану.", "No: a loss also happens to decisions made strictly by a good plan."),
        ch("d", "Кто знает об этом искажении, ему не подвержен", "Anyone who knows about this bias is immune to it", "Нет: само знание не гарантирует защиты.", "No: knowing alone does not guarantee protection."),
      ],
      correct: ["a", "b"],
      explanation: l("Решение оценивают по процессу — соблюдён ли план, верно ли посчитан риск, — а результат смотрят отдельно и по серии сделок.", "A decision is judged on process — was the plan followed, was the risk sized right — and the outcome separately, over a series of trades."),
    },
    {
      id: "pr-biases-04", kind: "single", section: "loss-aversion",
      prompt: l("Что показало исследование Одина (1998) по счетам частных инвесторов?", "What did Odean's study (1998) of individual investors' accounts show?"),
      choices: [
        ch("a", "Прибыльные позиции фиксировались охотнее убыточных", "Profitable positions were realised more readily than losing ones", "Верно: это называют эффектом диспозиции.", "Right: this is called the disposition effect."),
        ch("b", "Убыточные позиции закрывались быстрее прибыльных", "Losing positions were closed faster than winning ones", "Наоборот: убытки держали дольше.", "The opposite: losses were held longer."),
        ch("c", "Частные инвесторы в среднем обыгрывают рынок", "Individual investors beat the market on average", "Исследование не об этом.", "The study is not about that."),
      ],
      correct: ["a"],
      explanation: l("В трейдинге это часто выглядит так: прибыль закрывают рано, убыток держат. Соотношение среднего выигрыша к среднему проигрышу от этого ухудшается.", "In trading it often looks like this: profits closed early, losses held. The ratio of average win to average loss gets worse."),
    },
    {
      id: "pr-biases-05", kind: "single", section: "loss-aversion",
      prompt: l("Где в этих словах результат исследования, а где перенос на трейдинг: «Потери ощущаются сильнее равных выигрышей, поэтому трейдер держит убыток»?",
        "In this sentence, which part is a research finding and which applies it to trading: «Losses feel larger than equal gains, so a trader holds a loss»?"),
      choices: [
        ch("a", "Обе части — результат теории перспектив", "Both parts are findings of prospect theory", "Теория описывает выбор между рискованными вариантами; торговые решения в ней не изучались.", "The theory describes choices between risky options; it did not study trading decisions."),
        ch("b", "Первая часть — результат исследования, «поэтому трейдер держит убыток» — интерпретация", "The first part is a research finding; «so a trader holds a loss» is an interpretation", "Верно: перенос правдоподобен, но это вывод, а не результат самой теории.", "Right: the application is plausible, but it is an inference, not a result of the theory itself."),
        ch("c", "Обе части — интерпретация, исследований на эту тему нет", "Both parts are interpretation; there is no research on this", "Неприятие потерь — результат теории перспектив (Канеман и Тверски, 1979).", "Loss aversion is a finding of prospect theory (Kahneman and Tversky, 1979)."),
      ],
      correct: ["b"],
      explanation: l("Разделять «что нашло исследование» и «как это применяют к трейдингу» — важная часть чтения любых советов о психологии.", "Separating «what the research found» from «how it is applied to trading» is a key part of reading any psychology advice."),
    },
    {
      id: "pr-biases-06", kind: "mistake", section: "defences",
      context: [
        l("1. До входа записал условие, при котором идея неверна.", "1. Wrote down before entry the condition that makes the idea wrong."),
        l("2. Сделка вне плана закрылась в плюс — похвалил себя за «чутьё».", "2. An off-plan trade closed in profit — praised myself for my «instinct»."),
        l("3. Держу убыток, пока цена не вернётся к входу.", "3. Holding a loss until price returns to entry."),
        l("4. Разбираю последние 20 сделок по процессу, а не по прибыли.", "4. Reviewing the last 20 trades on process, not profit."),
      ],
      prompt: l("Какие пункты — ошибки?", "Which points are mistakes?"),
      choices: [
        ch("a", "Пункт 1", "Point 1", "Не ошибка: это защита от предвзятости подтверждения.", "Not a mistake: it guards against confirmation bias."),
        ch("b", "Пункт 2", "Point 2", "Ошибка: прибыль не подтверждает решение, нарушившее план.", "A mistake: a profit does not validate a decision that broke the plan."),
        ch("c", "Пункт 3", "Point 3", "Ошибка: якорение на цене входа; выход определяет стоп из плана.", "A mistake: anchoring on the entry price; the plan's stop decides the exit."),
        ch("d", "Пункт 4", "Point 4", "Не ошибка: разбор серии по процессу — основа объективной оценки.", "Not a mistake: reviewing a series on process is the basis of an objective review."),
      ],
      correct: ["b", "c"],
      explanation: l("Искажения проявляются в конкретных действиях. Их замечают по записям и разбору, а не по ощущению «я так не делаю».", "Biases show in concrete actions. They are noticed through records and review, not a feeling of «I don't do that»."),
    },
  ],
};
