import type { Material } from "../types";
import { l } from "./l";
import { sources } from "./sources";

export const material: Material = {
  topic: "topic_psychology",
  version: "1.0",
  reviewedAt: "2026-12-03",
  outcomes: [
    l("Узнавать FOMO, страх убытка и импульс по их признакам до сделки", "Recognise FOMO, fear of loss and impulse by their signs before a trade"),
    l("Понимать, как они меняют вход, размер позиции и выход", "Understand how they change entry, size and exit"),
    l("Использовать паузу и правило «если — то» вместо силы воли", "Use a pause and an «if–then» rule instead of willpower"),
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
          "Барбер и Один (2008) показали, что частные инвесторы чаще покупают бумаги, которые привлекают внимание: в новостях, с необычным объёмом торгов или экстремальным дневным изменением цены.",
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
          "Потери ощущаются сильнее равных выигрышей (теория перспектив, 1979). Отсюда два противоположных поведения: страх войти по сигналу и нежелание закрыть убыток.",
          "Losses feel larger than equal gains (prospect theory, 1979). This leads to two opposite behaviours: being afraid to enter on a signal and being reluctant to close a loss.") },
        { kind: "table", head: [l("Как проявляется", "How it shows"), l("Что происходит", "What happens")], rows: [
          [l("Пропуск сигнала после серии убытков", "Skipping a signal after a losing streak"), l("Статистика системы искажается: пропущены именно сделки, которые могли её восстановить", "The system's statistics get distorted: the very trades that could recover it are missed")],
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
          "Желание «отыграться» после убытка — одна из самых дорогих причин сделок. Если вы это заметили, лучшее действие — пауза.",
          "The urge to «win it back» after a loss is one of the most expensive reasons to trade. If you notice it, the best action is a pause.") },
      ],
    },
    {
      id: "pause",
      title: l("Пауза и правило «если — то»", "The pause and the «if–then» rule"),
      blocks: [
        { kind: "claim", claim: "fact", sources: ["gollwitzerSheeran2006"], text: l(
          "Мета-анализ Голлвитцера и Шиирана (2006, 94 независимых проверки) показал, что заранее сформулированные планы вида «если ситуация X — я делаю Y» в среднем заметно повышают достижение целей.",
          "A meta-analysis by Gollwitzer and Sheeran (2006, 94 independent tests) found that plans formed in advance as «if situation X, then I do Y» noticeably improve goal attainment on average.") },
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
    { mistake: l("Бороться с импульсом силой воли", "Fighting impulse with willpower"),
      instead: l("Используйте заранее записанные правила «если — то» и паузу.", "Use pre-written «if–then» rules and a pause.") },
  ],
  takeaways: [
    l("FOMO и страх убытка меняют вход, объём и выход.", "FOMO and fear of loss change entry, size and exit."),
    l("Внимание к движению и новостям — не сигнал.", "Attention on a move or the news is not a signal."),
    l("Правило «если — то», записанное заранее, работает лучше силы воли.", "An «if–then» rule written in advance works better than willpower."),
    l("После убытка лучший шаг часто — пауза.", "After a loss the best step is often a pause."),
  ],
  sources: sources("barberOdean2008", "kt1979", "gollwitzerSheeran2006"),
};
