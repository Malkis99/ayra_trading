import type { PracticeSet } from "../types";
import { ch, l } from "./h";

export const practice: PracticeSet = {
  topic: "topic_psychology",
  version: "1.2",
  reviewedAt: "2026-12-03",
  tasks: [
    {
      id: "pr-psychology-01", kind: "scenario", section: "what-is-fomo",
      context: [l("EUR/USD вырос на 80 пунктов за час после новости. Сигнала по плану не было. Хочется купить сейчас — и двойным объёмом, «чтобы наверстать».",
        "EUR/USD rose 80 pips in an hour after a news item. There was no plan signal. You want to buy now — with double size, «to catch up».")],
      prompt: l("Какое действие соответствует уроку?", "Which action follows the lesson?"),
      choices: [
        ch("a", "Купить: сильное движение само по себе сигнал", "Buy: a strong move is a signal in itself", "Движение и шум вокруг него — повод проверить план, а не сигнал.", "A move and the noise around it are a reason to check the plan, not a signal."),
        ch("b", "Купить обычным объёмом, раз уж движение сильное", "Buy with normal size, since the move is strong", "Объём исправлен, но вход всё равно вне плана.", "The size is fixed, but the entry is still off plan."),
        ch("c", "Проверить план; если ситуации из плана нет — не входить, пропущенное движение не убыток", "Check the plan; if no planned situation is present, stay out — a missed move is not a loss", "Верно. Это не прогноз, что цена развернётся: она может расти дальше. Решение — по вашим правилам.", "Right. It is not a forecast that price will turn: it may keep rising. The decision follows your rules."),
      ],
      correct: ["c"],
      explanation: l("FOMO толкает входить поздно, без сигнала и с большим объёмом. Правильность решения здесь определяется планом, а не тем, куда пойдёт цена дальше.", "FOMO pushes you to enter late, without a signal and with bigger size. Here the decision is judged by the plan, not by where price goes next."),
    },
    {
      id: "pr-psychology-02", kind: "multiple", section: "impulse",
      prompt: l("Какие признаки указывают на импульсивную сделку?", "Which signs point to an impulsive trade?"),
      choices: [
        ch("a", "Вход решён за секунды, причину трудно сказать одной фразой", "The entry was decided in seconds and the reason is hard to state in one sentence", "Верно.", "Right."),
        ch("b", "Стоп и цель не определены до входа", "Stop and target were not set before entry", "Верно.", "Right."),
        ch("c", "Вход после закрытия свечи по чек-листу плана", "An entry after a candle close, by the plan's checklist", "Нет: это вход по заранее заданным правилам.", "No: that is an entry by rules set in advance."),
        ch("d", "Объём больше обычного, «надо отыграться»", "Size bigger than usual, «I need to win it back»", "Верно.", "Right."),
      ],
      correct: ["a", "b", "d"],
      explanation: l("Признаки замечают до сделки — тогда есть время на паузу. После сделки их видно в журнале.", "The signs are noticed before the trade — when there is still time for a pause. After it they show in the journal."),
    },
    {
      id: "pr-psychology-03", kind: "single", section: "what-is-fomo",
      prompt: l("Что показали Барбер и Один (2008)?", "What did Barber and Odean (2008) show?"),
      choices: [
        ch("a", "Что частные инвесторы — чистые покупатели бумаг, привлекающих внимание (покупают их больше, чем продают): в новостях, с необычным объёмом или резким дневным изменением цены", "That individual investors are net buyers of attention-grabbing stocks: in the news, with unusual volume or an extreme one-day return", "Верно: это результат исследования; связь с FOMO — наша интерпретация.", "Right: that is the finding; the link to FOMO is our interpretation."),
        ch("b", "Что FOMO приводит к убыткам у трейдеров Forex", "That FOMO causes losses for Forex traders", "Исследование не изучало FOMO у трейдеров Forex.", "The study did not examine FOMO among Forex traders."),
        ch("c", "Что покупки на новостях прибыльнее остальных", "That buying on news is more profitable than other buying", "Исследование не об этом.", "The study is not about that."),
      ],
      correct: ["a"],
      explanation: l("Внимание к движению и новостям влияет на покупки — но это ещё не торговый сигнал.", "Attention on moves and news affects buying — but that is not a trading signal."),
    },
    {
      id: "pr-psychology-04", kind: "single", section: "pause",
      prompt: l("Какое правило записано в форме «если — то» с условием, которое можно проверить по фактам?", "Which rule is written in «if–then» form with a condition you can check against facts?"),
      choices: [
        ch("a", "«Стараюсь не торговать на эмоциях»", "«I try not to trade on emotion»", "Это пожелание: после сделки нельзя ответить «да» или «нет».", "That is a wish: you cannot answer «yes» or «no» after the trade."),
        ch("b", "«Если два убытка подряд — перерыв 30 минут без новых сделок»", "«If two losses in a row — a 30-minute break with no new trades»", "Верно: ситуация и действие заданы заранее.", "Right: the situation and the action are set in advance."),
        ch("c", "«Если чувствую уверенность — удваиваю объём»", "«If I feel sure — I double the size»", "Форма «если — то» есть, но условие — ощущение, его не проверить по фактам. И объём здесь растёт от эмоции, а не от риска.", "It has the «if–then» form, but the condition is a feeling that cannot be checked against facts. And size grows from emotion, not from risk."),
        ch("d", "«Быть дисциплинированным»", "«Be disciplined»", "Пожелание без условия и действия.", "A wish with no condition and no action."),
      ],
      correct: ["b"],
      explanation: l("Числа в правиле выбираете вы. Важно, что решение принято заранее, а не в момент эмоции.", "You choose the numbers in the rule. What matters is that the decision is made in advance, not in the moment of emotion."),
    },
    {
      id: "pr-psychology-05", kind: "single", section: "pause",
      prompt: l("Что можно утверждать на основе мета-анализа Голлвитцера и Шиирана (2006)?", "What can be claimed from Gollwitzer and Sheeran's meta-analysis (2006)?"),
      choices: [
        ch("a", "Правила «если — то» повышают прибыль трейдеров", "«If–then» rules raise traders' profits", "Мета-анализ не изучал торговлю и прибыль.", "The meta-analysis did not study trading or profit."),
        ch("b", "Сила воли не работает", "Willpower does not work", "Такого вывода в мета-анализе нет.", "The meta-analysis draws no such conclusion."),
        ch("c", "Заранее сформулированные планы «если — то» в среднем заметно повышали достижение целей (94 независимых проверки)", "Plans formed in advance as «if–then» noticeably improved goal attainment on average (94 independent tests)", "Верно. Применение к трейдингу — методика, которую проверяют по своему журналу.", "Right. Using it in trading is a method you check against your own journal."),
      ],
      correct: ["c"],
      explanation: l("Результат исследования и его применение — разные уровни уверенности. Первое подтверждено данными, второе — разумная гипотеза.", "A research finding and its application carry different levels of certainty. The first is backed by data, the second is a reasonable hypothesis."),
    },
    {
      id: "pr-psychology-06", kind: "scenario", section: "fear-of-loss",
      context: [l("После четырёх убытков подряд трейдер «по ощущению» пропускает следующие два сигнала своей системы.", "After four losses in a row a trader skips the next two signals of the system «by feel».")],
      prompt: l("Что верно о последствиях?", "What is true of the consequences?"),
      choices: [
        ch("a", "Пропущенные сигналы точно оказались бы прибыльными", "The skipped signals would certainly have been profitable", "Неизвестно: они могли быть и прибыльными, и убыточными.", "Unknown: they could have won or lost."),
        ch("b", "Результаты перестают соответствовать правилам: уже не понять, как работает сама система", "Results stop matching the rules: you can no longer tell how the system itself performs", "Верно. Если доверия нет, план может снизить риск по правилу, а не выбирать сделки по ощущению.", "Right. If trust is gone, the plan can reduce risk by a rule rather than pick trades by feel."),
        ch("c", "Пропуски улучшают статистику, потому что после серии убытков рынок «неблагоприятный»", "Skipping improves the statistics, because after a losing streak the market is «unfavourable»", "Это предположение без проверки; серии убытков бывают и у прибыльных систем.", "An untested assumption; losing streaks happen to profitable systems too."),
      ],
      correct: ["b"],
      explanation: l("Страх убытка после серии — понятная реакция. Её переводят в правило плана (например, снижение риска), чтобы результаты оставались сопоставимыми.", "Fear of loss after a streak is an understandable reaction. It is turned into a plan rule (for example, lower risk) so that results stay comparable."),
    },
  ],
};
