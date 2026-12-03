import type { Material } from "../types";
import { l } from "./l";
import { sources } from "./sources";

export const material: Material = {
  topic: "topic_biases",
  version: "1.1",
  reviewedAt: "2026-12-03",
  outcomes: [
    l("Объяснить, почему решения в условиях неопределённости систематически отклоняются от расчёта", "Explain why decisions under uncertainty systematically deviate from calculation"),
    l("Узнать в своих сделках подтверждение, якорение, неприятие потерь и ошибку оценки по результату", "Recognise confirmation, anchoring, loss aversion and outcome bias in your own trades"),
    l("Применить простые приёмы, которые снижают влияние искажений", "Use simple techniques that reduce the effect of biases"),
  ],
  sections: [
    {
      id: "two-modes",
      title: l("Почему мозг ошибается предсказуемо", "Why the mind errs predictably"),
      blocks: [
        { kind: "p", text: l(
          "Чтобы быстро принимать решения, люди пользуются упрощёнными правилами — **эвристиками**. Обычно они полезны, но в определённых условиях дают систематические ошибки — **когнитивные искажения**. Эмоции (страх, азарт, раздражение) усиливают их.",
          "To decide quickly, people use simplified rules — **heuristics**. They are usually useful, but under certain conditions they produce systematic errors — **cognitive biases**. Emotions (fear, excitement, irritation) amplify them.") },
        { kind: "claim", claim: "fact", sources: ["tk1974"], text: l(
          "Тверски и Канеман (1974) описали эвристики, которыми люди оценивают вероятности и величины, и показали, что они ведут к предсказуемым ошибкам.",
          "Tversky and Kahneman (1974) described the heuristics people use to judge probabilities and values and showed that they lead to predictable errors.") },
        { kind: "callout", tone: "note", text: l(
          "Знание об искажении само по себе не гарантирует защиты. Этот урок предлагает практическую методику: правила, записанные заранее, и разбор решений после.",
          "Knowing about a bias does not by itself guarantee protection. This lesson offers a practical method: rules written in advance and reviewing decisions afterwards.") },
      ],
    },
    {
      id: "confirmation",
      title: l("Подтверждение: видим то, во что верим", "Confirmation: seeing what we believe"),
      blocks: [
        { kind: "definition", term: l("Предвзятость подтверждения", "Confirmation bias"), text: l(
          "Склонность искать, замечать и толковать информацию так, чтобы она подтверждала уже имеющееся мнение.",
          "The tendency to seek, notice and interpret information so that it confirms a view already held.") },
        { kind: "claim", claim: "fact", sources: ["nickerson1998"], text: l(
          "Обзор Никерсона (1998) собрал множество экспериментальных и практических свидетельств того, что эта склонность широко распространена и проявляется в разных формах.",
          "Nickerson's review (1998) gathered a wide range of experimental and real-world evidence that this tendency is widespread and appears in many forms.") },
        { kind: "example", title: l("Как это выглядит в трейдинге", "What it looks like in trading"),
          steps: [
            l("Вы открыли покупку и начинаете читать только аналитику «за рост».", "You opened a long and start reading only bullish analysis."),
            l("Новый минимум вы называете «ложным пробоем», а не сигналом выхода.", "You call a new low a «false breakout» rather than an exit signal."),
          ],
          result: l("Приём: до входа запишите, что докажет, что вы неправы, — и проверяйте именно это.", "Technique: before entering, write down what would prove you wrong — and check exactly that.") },
      ],
    },
    {
      id: "anchoring",
      title: l("Якорение: первая цифра тянет за собой", "Anchoring: the first number pulls the rest"),
      blocks: [
        { kind: "claim", claim: "fact", sources: ["tk1974"], text: l(
          "При оценке люди отталкиваются от исходного числа и недостаточно отходят от него — даже если число случайно.",
          "When estimating, people start from an initial number and adjust away from it too little — even when the number is arbitrary.") },
        { kind: "list", items: [
          l("Цена входа становится «справедливой ценой», и выход ниже неё кажется невозможным.", "The entry price becomes the «fair price», and exiting below it feels impossible."),
          l("Вчерашний максимум кажется «правильным» уровнем, хотя рынок изменился.", "Yesterday's high feels like the «right» level although the market has changed."),
        ] },
      ],
    },
    {
      id: "loss-aversion",
      title: l("Неприятие потерь", "Loss aversion"),
      blocks: [
        { kind: "figure", figure: "value-function", caption: l(
          "Функция ценности теории перспектив: потери ощущаются сильнее равных по размеру выигрышей. Качественная схема без шкалы.",
          "The prospect theory value function: losses feel larger than gains of the same size. A qualitative sketch without a scale.") },
        { kind: "claim", claim: "fact", sources: ["kt1979"], text: l(
          "В теории перспектив (Канеман и Тверски, 1979) функция ценности вогнута для выигрышей, выпукла для потерь и круче для потерь: потеря ощущается сильнее такого же выигрыша.",
          "In prospect theory (Kahneman and Tversky, 1979) the value function is concave for gains, convex for losses and steeper for losses: a loss feels larger than an equal gain.") },
        { kind: "claim", claim: "fact", sources: ["odean1998"], text: l(
          "Один из выводов исследования Одина (1998) по счетам частных инвесторов: прибыльные позиции фиксировались охотнее убыточных — это называют эффектом диспозиции.",
          "One finding of Odean's study (1998) of individual investors' accounts: profitable positions were realised more readily than losing ones — known as the disposition effect.") },
        { kind: "p", text: l(
          "В трейдинге это часто выглядит так: прибыль закрывают рано, «пока не ушла», а убыток держат, «пока не вернётся». Соотношение среднего выигрыша к среднему проигрышу от этого ухудшается.",
          "In trading it often looks like this: profits are closed early, «before they vanish», and losses are held «until they come back». The ratio of average win to average loss gets worse as a result.") },
      ],
    },
    {
      id: "outcome-bias",
      title: l("Оценка по результату", "Judging by outcome"),
      blocks: [
        { kind: "claim", claim: "fact", sources: ["baronHershey1988"], text: l(
          "В экспериментах Бэрона и Херши (1988) одно и то же решение оценивали лучше, если оно закончилось хорошо, хотя информация в момент решения была одинаковой.",
          "In Baron and Hershey's experiments (1988) the same decision was rated better when it ended well, although the information at the moment of deciding was identical.") },
        { kind: "p", text: l(
          "Прибыльная сделка не обязательно была хорошим решением, а убыточная — плохим. При вероятностном результате оценивать нужно процесс: соблюдён ли план, верно ли посчитан риск.",
          "A winning trade was not necessarily a good decision, nor a losing one a bad decision. With probabilistic outcomes the process is what to judge: was the plan followed, was the risk sized correctly.") },
      ],
    },
    {
      id: "defences",
      title: l("Что помогает на практике", "What helps in practice"),
      blocks: [
        { kind: "claim", claim: "method", text: l(
          "Не полагаться только на силу воли, а опираться на процедуру: решения принимаются по записанным правилам и разбираются по процессу, а не по прибыли. Это способ организовать работу, а не доказанное средство от искажений.",
          "Do not rely on willpower alone; lean on a procedure: decisions follow written rules and are reviewed on process, not profit. It is a way to organise the work, not a proven cure for biases.") },
        { kind: "list", items: [
          l("Чек-лист входа и условие, при котором идея неверна, — до сделки.", "An entry checklist and the condition that makes the idea wrong — before the trade."),
          l("Стоп и размер позиции задаются до входа и не сдвигаются против себя.", "Stop and size are set before entry and never moved against you."),
          l("Запись эмоции и уверенности в журнале при входе.", "Recording emotion and confidence in the journal at entry."),
          l("Разбор серии сделок, а не одной: что было в процессе, а не только в результате.", "Reviewing a series of trades, not one: what happened in the process, not just the result."),
        ] },
      ],
    },
  ],
  mistakes: [
    { mistake: l("Считать, что знание об искажениях делает вас неуязвимым", "Thinking that knowing about biases makes you immune"),
      instead: l("Само знание не гарантирует, что искажение не повлияет на решение. Опирайтесь на правила и разбор.", "Knowing alone does not guarantee a bias will not affect the decision. Rely on rules and review.") },
    { mistake: l("Держать убыток, потому что «цена вернётся к входу»", "Holding a loss because «price will return to entry»"),
      instead: l("Цена входа — якорь, а не ориентир. Выход определяет стоп из плана.", "Entry price is an anchor, not a guide. The plan's stop decides the exit.") },
    { mistake: l("Хвалить себя за прибыльную сделку, нарушившую план", "Praising yourself for a winning trade that broke the plan"),
      instead: l("Прибыль не подтверждает решение, нарушившее план. Отмечайте нарушение в журнале.", "A profit does not validate a decision that broke the plan. Mark the breach in the journal.") },
    { mistake: l("Искать только подтверждения своей позиции", "Looking only for confirmation of your position"),
      instead: l("Заранее запишите, что опровергнет идею, и проверяйте это первым.", "Write down in advance what would refute the idea and check it first.") },
  ],
  takeaways: [
    l("Искажения — систематические ошибки, эмоции их усиливают.", "Biases are systematic errors; emotions amplify them."),
    l("Подтверждение, якорение и неприятие потерь прямо влияют на вход и выход.", "Confirmation, anchoring and loss aversion directly affect entries and exits."),
    l("Оценивайте решение по процессу, а не по результату одной сделки.", "Judge a decision by process, not by the result of one trade."),
    l("Практическая методика — правила до сделки и разбор после; знание об искажениях само по себе их не устраняет.", "The practical method is rules before the trade and review after; knowing about biases does not remove them by itself."),
  ],
  sources: sources("tk1974", "nickerson1998", "kt1979", "odean1998", "baronHershey1988"),
};
