import type { Material } from "../types";
import { l } from "./l";
import { sources } from "./sources";

export const material: Material = {
  topic: "topic_psychology",
  version: "1.2",
  reviewedAt: "2026-12-03",
  outcomes: [
    l("Узнавать FOMO, страх убытка и импульс по их признакам до сделки", "Recognise FOMO, fear of loss and impulse by their signs before a trade"),
    l("Понимать, как они меняют вход, размер позиции и выход", "Understand how they change entry, size and exit"),
    l("Использовать паузу и заранее записанное правило «если — то», а не полагаться только на силу воли", "Use a pause and an «if–then» rule written in advance rather than relying on willpower alone"),
  ],
  sections: [
    {
      id: "what-is-fomo",
      title: l("FOMO: страх упустить движение", "FOMO: the fear of missing the move"),
      blocks: [
        { kind: "definition", term: l("FOMO (от англ. fear of missing out — страх упустить)", "FOMO (fear of missing out)"), text: l(
          "Тревога, что движение пройдёт без вас. Толкает входить поздно, без сигнала по плану и с увеличенным объёмом, «чтобы наверстать».",
          "Anxiety that a move will happen without you. It pushes you to enter late, without a planned signal and with a bigger size «to catch up».") },
        { kind: "claim", claim: "fact", sources: ["barberOdean2008"], text: l(
          "Барбер и Один (2008) показали, что частные инвесторы — чистые покупатели бумаг, которые привлекают внимание (покупают их больше, чем продают): в новостях, с необычным объёмом торгов или экстремальным дневным изменением цены.",
          "Barber and Odean (2008) showed that individual investors are net buyers of attention-grabbing stocks: those in the news, with unusual trading volume or an extreme one-day return.") },
        { kind: "p", text: l(
          "Сильное движение и шум вокруг него сами по себе не являются сигналом. Это повод проверить, есть ли ситуация из вашего плана.",
          "A strong move and the noise around it are not a signal in themselves. They are a reason to check whether a situation from your plan is present.") },
      ],
    },
    {
      id: "fear-of-loss",
      title: l("Страх убытка", "Fear of loss"),
      blocks: [
        { kind: "claim", claim: "fact", sources: ["kt1979"], text: l(
          "В теории перспектив (Канеман и Тверски, 1979) потери весят в оценке сильнее равных по размеру выигрышей.",
          "In prospect theory (Kahneman and Tversky, 1979) losses weigh more in evaluation than gains of the same size.") },
        { kind: "claim", claim: "interpretation", text: l(
          "В трейдинге это часто связывают с двумя противоположными поведениями: страхом войти по сигналу после убытков и нежеланием закрыть убыток. Это перенос идеи на торговлю, а не результат самой теории: торговые сигналы в ней не изучались.",
          "In trading this is often linked to two opposite behaviours: fear of entering on a signal after losses and reluctance to close a loss. This applies the idea to trading; it is not a result of the theory itself, which did not study trading signals.") },
        { kind: "table", head: [l("Как проявляется", "How it shows"), l("Что происходит", "What happens")], rows: [
          [l("Пропуск сигнала после серии убытков", "Skipping a signal after a losing streak"), l("Результаты перестают соответствовать правилам системы: пропущенные сделки могли быть и прибыльными, и убыточными, и по ним уже не понять, как работает система", "Results stop matching the system's rules: the skipped trades could have won or lost, and you can no longer tell how the system performs")],
          [l("Перенос стопа дальше", "Moving the stop further away"), l("Риск сделки растёт сверх плана", "The trade's risk grows beyond the plan")],
          [l("Ранняя фиксация прибыли", "Taking profit too early"), l("Средний выигрыш падает, соотношение риска к прибыли ухудшается", "The average win falls, risk/reward gets worse")],
        ] },
      ],
    },
    {
      id: "impulse",
      title: l("Импульсивная сделка: признаки", "The impulsive trade: its signs"),
      blocks: [
        { kind: "list", items: [
          l("Вход принят за секунды, причину трудно сформулировать одной фразой.", "The entry was decided in seconds and the reason is hard to state in one sentence."),
          l("Стоп и цель не определены до входа.", "The stop and target were not set before entry."),
          l("Объём больше обычного «потому что уверен» или «надо отыграться».", "The size is bigger than usual «because I'm sure» or «I need to win it back»."),
          l("Сделка сразу после убытка или после пропущенного движения.", "The trade comes right after a loss or a missed move."),
        ] },
        { kind: "callout", tone: "warning", text: l(
          "Желание «отыграться» после убытка толкает к сделке вне плана и с большим объёмом. Если вы это заметили, сделайте паузу по правилу из своего плана.",
          "The urge to «win it back» after a loss pushes towards an off-plan trade with a bigger size. If you notice it, take a pause by your plan's rule.") },
      ],
    },
    {
      id: "pause",
      title: l("Пауза и правило «если — то»", "The pause and the «if–then» rule"),
      blocks: [
        { kind: "claim", claim: "fact", sources: ["gollwitzerSheeran2006"], text: l(
          "Мета-анализ Голлвитцера и Шиирана (2006, 94 независимых проверки) показал, что заранее сформулированные планы вида «если ситуация X — я делаю Y» в среднем заметно повышают достижение целей.",
          "A meta-analysis by Gollwitzer and Sheeran (2006, 94 independent tests) found that plans formed in advance as «if situation X, then I do Y» noticeably improve goal attainment on average.") },
        { kind: "claim", claim: "method", text: l(
          "Применение к трейдингу — методика, а не доказанный эффект: мета-анализ не изучал торговлю и не показывает, что такие правила улучшают торговый результат. Проверяйте по своему журналу, соблюдаете ли вы правило и что оно меняет.",
          "Using it in trading is a method, not a proven effect: the meta-analysis did not study trading and does not show that such rules improve trading results. Check in your journal whether you keep the rule and what it changes.") },
        { kind: "example", title: l("Правила, которые можно записать сегодня", "Rules you can write down today"),
          steps: [
            l("Если хочу войти вне плана — жду закрытия текущей свечи и проверяю чек-лист.", "If I want to enter outside the plan — I wait for the current candle to close and check the checklist."),
            l("Если два убытка подряд — перерыв 30 минут, без новых сделок.", "If two losses in a row — a 30-minute break with no new trades."),
            l("Если движение уже ушло дальше, чем моя цель, — не вхожу.", "If the move has already gone further than my target — I don't enter."),
          ],
          result: l("Числа в правилах выбираете вы. Важно, что решение принято заранее, а не в момент эмоции.", "You choose the numbers in the rules. What matters is that the decision is made in advance, not in the moment of emotion.") },
        { kind: "details", summary: l("Короткая проверка перед входом", "A short check before entry"), blocks: [
          { kind: "list", ordered: true, items: [
            l("Есть ли ситуация из моего плана?", "Is there a situation from my plan?"),
            l("Где стоп и сколько я теряю в деньгах?", "Where is the stop and how much do I lose in money?"),
            l("Вошёл бы я, если бы не видел предыдущего движения?", "Would I enter if I had not seen the previous move?"),
            l("Что я сейчас чувствую — и как это отмечу в журнале?", "What do I feel right now — and how will I note it in the journal?"),
          ] },
        ] },
      ],
    },
  ],
  mistakes: [
    { mistake: l("Входить, «чтобы не упустить», после сильного движения", "Entering «so as not to miss it» after a strong move"),
      instead: l("Проверьте, есть ли сигнал по плану. Пропущенное движение — не убыток.", "Check for a planned signal. A missed move is not a loss.") },
    { mistake: l("Увеличивать объём, чтобы отыграть убыток", "Increasing size to win back a loss"),
      instead: l("Размер позиции считается от риска, а не от желания вернуть деньги.", "Position size comes from risk, not from wanting the money back.") },
    { mistake: l("Пропускать сигналы после серии убытков", "Skipping signals after a losing streak"),
      instead: l("Если система верна, пропуски искажают её результат. Если доверия нет — уменьшите риск по плану, а не выбирайте сделки на эмоции.", "If the system is sound, skipping distorts its results. If trust is gone — reduce risk by plan rather than picking trades on emotion.") },
    { mistake: l("Полагаться только на силу воли в момент импульса", "Relying on willpower alone in the moment of impulse"),
      instead: l("Добавьте заранее записанные правила «если — то» и паузу: решение принимается до эмоции.", "Add pre-written «if–then» rules and a pause: the decision is made before the emotion.") },
  ],
  takeaways: [
    l("FOMO и страх убытка меняют вход, объём и выход.", "FOMO and fear of loss change entry, size and exit."),
    l("Внимание к движению и новостям — не сигнал.", "Attention on a move or the news is not a signal."),
    l("Правило «если — то», записанное заранее, переносит решение из момента эмоции; для трейдинга это методика, а не доказанный эффект.", "An «if–then» rule written in advance moves the decision out of the emotional moment; for trading it is a method, not a proven effect."),
    l("Многие планы предусматривают паузу после убытка.", "Many plans include a pause after a loss."),
  ],
  sources: sources("barberOdean2008", "kt1979", "gollwitzerSheeran2006"),
};
