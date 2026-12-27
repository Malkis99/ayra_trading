import type { NudgeId } from "./nudges";
import type { Accent, Closed, CompanionLively, CompanionSkin, Edge, Page, Ring, Step } from "./model";
import type { EntryKind } from "./desk";
import type { PlaceId } from "./places";
import type { ReactionId } from "./reactions";

/** Texts of the companion's window, tools and walks. Same tone as messages.ts: no blame, no pressure, no signals. */
export const windowRu = {
  handle: "Открыть окно помощника",
  pages: { now: "Сегодня", market: "Рынок", diary: "Дневник", calendar: "Календарь", tools: "Инструменты", guide: "Где что", settings: "Настройки" } satisfies Record<Page | "settings", string>,
  head: { show: "Показать, что есть на странице", walk: "Гуляет по страницам", pin: "Закрепить окно", settings: "Настройки", move: "Потяни, чтобы перенести окно к другому краю", tickle: "Поговорить", back: "Назад" },
  rings: { level: "Уровень", quests: "Задания", limit: "Лимит", session: "Сессия", closed: "Закрыт", trades: "Сделки", rest: "Отдых" } satisfies Record<Ring | "closed" | "trades" | "rest", string>,
  time: { h: "{n} ч", m: "{n} мин", hm: "{h} ч {m} мин", d: "{n} дн" },
  market: {
    line: "Сессии сегодня, время {zone}", now: "Сейчас {time}", open: "ещё {left}", next: "через {left}", weekend: "Рынок закрыт до понедельника", news: "Важные события", none: "В ближайшие полтора дня важных событий нет",
    unknown: "Календарь не загрузился. Попробую ещё раз сам.", loading: "Загружаю календарь", before: "Прошлое значение {value}", passed: "вышло", all: "Весь календарь", countries: { us: "США", eu: "Еврозона", gb: "Британия" } as Record<string, string>, toMarket: "Открыть рынок",
  },
  diary: {
    none: "Начни со счёта: потом сделки, лимиты и статистика появятся здесь.", create: "Открыть счета", all: "Все", today: "Сегодня", noTrades: "Сделок сегодня нет", left: "На день осталось {money}", noLimit: "Лимиты не заданы", balance: "Баланс {money}",
    gate: "Перед сделкой", add: "Записать сделку", stats: "Все отчёты", periods: { day: "День", week: "Неделя", month: "Месяц", all: "Всё" }, total: "Итог", inR: "в R", rate: "Винрейт", n: "Сделок", factor: "Профит-фактор", average: "Средний R", dip: "Просадка, R", streak: "Дней без ошибок",
    curve: "Результат по сделкам, R", empty: "За этот период закрытых сделок нет", open: "открыта", slices: { instrument: "Инструменты", session: "Сессии", dayOfWeek: "Дни недели" }, last: "Последние сделки", other: "Без сессии",
  },
  calendar: {
    prev: "Прошлый месяц", next: "Следующий месяц", today: "Сегодня", isToday: "сегодня", kinds: { plan: "План", goal: "Цель", note: "Заметка" } satisfies Record<EntryKind, string>, placeholder: "14:30 разобрать сделки", quick: "Дело или мысль на сегодня", quickHint: "Со временем станет планом, и я напомню. Без времени это заметка. Всё видно в календаре.", hint: "Время в начале строки: напомню в этот час. О завтрашнем скажу вечером.",
    add: "Добавить", empty: "На этот день записей нет", done: "Сделано", remove: "Убрать", dayPlan: "План дня в журнале", hasPlan: "План есть", noPlan: "Плана нет", result: "Итог дня {r} R, сделок: {n}", limit: "На один день помещается {n} записей", has: "есть записи",
  },
  tools: {
    find: "Найти инструмент или место", nothing: "Не нашёл. Попробуй другое слово.", tools: "Инструменты", places: "Места на сайте", soon: "Идёт {what}, осталось {left}",
    names: { gate: "Перед сделкой", risk: "Риск и лот", reserve: "Запас прочности", list: "Чек-лист дня", breath: "Дыхание", calc: "Калькулятор", alarm: "Будильник", focus: "Фокус и таймер", reminders: "Напоминания", trade: "Новая сделка", note: "Новая заметка", diary: "Дневник", calendar: "Календарь", market: "Рынок", settings: "Настройки" },
    words: { gate: "проверка правила сетап вход", reserve: "просадка серия убытков стопы лимит", list: "план подготовка пункты правила", breath: "спокойствие пауза минута стресс", risk: "объём позиция стоп лоты", calc: "посчитать проценты", alarm: "время разбудить", focus: "помодоро пауза секундомер", reminders: "привычки напомнить", trade: "записать добавить", note: "мысль запись", diary: "статистика винрейт", calendar: "план цель завтра", market: "сессии новости", settings: "облик цвет окно голос" },
  },
  risk: {
    instrument: "Инструмент", entry: "Вход", stop: "Стоп", target: "Цель", risk: "Риск, {cur}", value: "Движение на 1.0 при 1 лоте, {cur}", valueHint: "У брокеров контракты разные. Сверь это число один раз со своим терминалом, я запомню.", share: "{pct}% от баланса",
    lots: "лот", buy: "Покупка", sell: "Продажа", loss: "Убыток по стопу", win: "Прибыль по цели", rr: "Риск к прибыли", fill: "Впиши вход, стоп и риск", small: "Меньше 0.01 лота. Риск слишком мал для такого стопа.", side: "Цель стоит не с той стороны от входа", record: "Записать в дневник", note: "Это только расчёт по твоим числам. Не является финансовой рекомендацией.",
  },
  reserve: {
    risk: "Риск на сделку, %", day: "Стопов до дневного лимита", all: "Стопов до общей просадки", openToo: "Без учёта открытых сделок", run: "Убытков подряд", lost: "Потеря от баланса", back: "Нужно заработать, чтобы вернуться", fill: "Впиши риск на одну сделку", note: "Это только расчёт по твоим числам. Не является финансовой рекомендацией.",
  },
  breath: { ready: "Начнём?", in: "Вдох", out: "Выдох", over: "Готово", round: "Круг {n} из {all}", hint: "Одна спокойная минута: вдох четыре секунды, выдох шесть. Если станет неприятно, просто остановись.", after: "Минута прошла. Теперь можно спокойно вернуться к плану.", start: "Начать", stop: "Остановить", again: "Ещё раз", toDay: "К торговому дню" },
  /** After something real: friend, mentor, coach, analyst. */
  react: {
    closed: ["День закрыт, итог есть. Можно отдыхать!", "День закрыт. Итог, записанный сегодня, поможет завтра.", "Финиш! День закрыт, отдыхай.", "Торговый день закрыт."],
    level: ["Новый уровень: {level}! Ура!", "Уровень {level}. Это время, вложенное в себя.", "Уровень {level}! Так держать!", "Достигнут уровень {level}."],
    list: ["Чек-лист готов целиком. Красота!", "Чек-лист пройден. Подготовка сделана.", "Чек-лист закрыт полностью. Есть!", "Все пункты чек-листа отмечены."],
    quests: ["Все задания на сегодня сделаны. Горжусь!", "Задания дня выполнены. Можно выдохнуть.", "Все задания закрыты! Отличный темп.", "Задания дня: выполнены все."],
    review: ["Разбор записан. Это дороже, чем кажется.", "Разбор есть. Из таких записей и складывается опыт.", "Разбор сделан. Ещё один шаг!", "Разбор сделки сохранён."],
    trade: ["Сделка записана. Спасибо, что не откладываешь.", "Сделка в журнале. Запись важна при любом результате.", "Записал сделку сразу. Так и надо!", "Сделка добавлена в журнал."],
  } satisfies Record<ReactionId, [string, string, string, string]>,
  planDays: "Дней с планом подряд: {n}",
  back: "С возвращением, {name}! Не спеши, начнём спокойно.",
  calc: { field: "Выражение", copy: "Скопировать", copied: "Скопировано", back: "Стереть знак", clear: "Очистить", last: "Последние расчёты", wrong: "Проверь выражение", equals: "Посчитать" },
  alarm: {
    time: "Время", label: "О чём", placeholder: "Лондон, проверить план", once: "Один раз", add: "Поставить", quick: ["Через 15 минут", "Через 30 минут", "Через час"], empty: "Будильников нет", remove: "Убрать", on: "Включён", siteOnly: "Звонит, пока сайт открыт хотя бы в одной вкладке.", limit: "Можно поставить {n} будильников",
    ring: "Будильник", stop: "Стоп", snooze: "Ещё 5 минут", late: "Будильник {at} прошёл, пока сайт был закрыт. {label}",
  },
  focus: { focus: "Фокус", timer: "Таймер", hint: "Во время фокуса я молчу. Останутся только будильники.", min: "{n} мин", own: "Свои минуты", start: "Начать", stop: "Остановить", left: "осталось", doneFocus: "Фокус завершён: {n} мин. Передохни.", doneTimer: "Таймер {n} мин закончился" },
  guide: {
    lead: "Нажми на место: я дойду туда и покажу пальцем.", here: "Показать эту страницу", next: "Дальше", got: "Понятно", stop: "Хватит", missing: "Сейчас этого места не видно. Возможно, раздел ещё загружается или пуст.", of: "{n} из {all}",
    sections: "Разделы сайта", parts: { "/": "Главная", "/journal": "Журнал", "/market": "Рынок", "/quests": "Задания", "/academy": "Академия", "/profile": "Профиль", "/community": "Сообщество" } as Record<string, string>,
    offer: "Показать, что где на этой странице?", yes: "Покажи", no: "Не надо",
    places: {
      add: ["Быстрое добавление", "Отсюда одним нажатием записываются сделка, заметка и задание."], homeQuests: ["Задания дня", "Здесь твои задания на сегодня. Выполнил дело, отметь его тут."], homePlan: ["План на сегодня", "Здесь видно, есть ли план на день. Его лучше написать до открытия сессии."],
      search: ["Поиск", "Поиск по всему сайту: раздел, сделка, заметка."], dashboard: ["Обзор журнала", "Тут общая картина: результат, дисциплина и кривая по сделкам."], plan: ["План дня", "Сюда впиши направление, уровни и свои лимиты. Я буду сверять сделки с этим планом."],
      trades: ["Сделки", "Все твои сделки. Открой любую и допиши, что сработало, а что нет."], strategies: ["Стратегии", "Здесь правила твоего входа. Из них получается проверка перед сделкой."], reports: ["Отчёты", "Отчёты показывают, где ты зарабатываешь, а где теряешь: по дням, сессиям и инструментам."],
      accounts: ["Счета", "Здесь счета и лимиты проп-фирмы. Впиши их, и я предупрежу, когда лимит близко."], import: ["Импорт", "Загрузи историю из терминала, чтобы не вносить сделки руками."], sessions: ["Торговые сессии", "Какая сессия идёт и сколько осталось до следующей."],
      important: ["Важное сегодня", "Главные события дня. Возле них рынок бывает резким."], news: ["Экономический календарь", "Полный календарь. Загляни сюда перед входом."], quests: ["Все задания", "Задания, награды и прогресс. Начни с одного самого полезного."],
      lessons: ["Уроки", "Материалы по темам. Читай в своём порядке."], practice: ["Практика", "Задачи, чтобы проверить себя без риска."], person: ["Твой персонаж", "Это ты в мире AYRA. Он растёт вместе с твоей дисциплиной."], wardrobe: ["Мой облик", "Здесь меняются мой вид, цвет и аксессуар."], community: ["Сообщество", "Здесь люди, которые идут тем же путём."],
    } satisfies Record<PlaceId, [string, string]>,
  },
  settings: {
    sections: { pet: "Персонаж", talk: "Характер", window: "Окно", data: "Данные" }, walk: "Гуляет по страницам", walkHint: "Не мешает нажимать: обходит кнопки и поля", walkOff: "Сейчас движение выключено в настройках твоего устройства", lively: "Как гуляет", chat: "Говорит о разном", chatHint: "Мысли о торговле и шутки, изредка", spot: "Вернуть в угол",
    edge: "Где стоит окно", along: "Место у края", width: "Ширина окна", height: "Высота окна", heightHint: "Окно одного размера на всех вкладках. Что не поместилось, прокручивается внутри.", keys: "Открыть и закрыть с клавиатуры", text: "Размер текста", accent: "Цвет", glass: "Прозрачный фон", pin: "Не закрывать, когда работаю со страницей", closed: "Когда окно закрыто", pages: "Какие разделы показывать", rings: "Какие кольца показывать", reset: "Вернуть окно как было",
    phone: "На телефоне окно открывается снизу или сверху.", stored: "Напоминания, записи календаря, будильники и вид хранятся в этом браузере, отдельно для каждого аккаунта. На другом устройстве их пока не будет.", wipe: "Удалить записи календаря и будильники", wipeSure: "Точно удалить? Вернуть не получится", wiped: "Удалено",
  },
  lively: { calm: "Спокойно", normal: "Обычно", lively: "Непоседа" } satisfies Record<CompanionLively, string>,
  edges: { right: "Справа", left: "Слева", bottom: "Снизу", top: "Сверху" } satisfies Record<Edge, string>,
  accents: { violet: "Фиолетовый", blue: "Синий", green: "Зелёный", gold: "Золотой", rose: "Розовый" } satisfies Record<Accent, string>,
  closed: { handle: "Узкая ручка", strip: "Полоса с кольцами", none: "Ничего" } satisfies Record<Closed, string>,
  steps: { s: "Меньше", m: "Обычный", l: "Больше" } satisfies Record<Step, string>,
  /** Of its own accord: the same for all characters, then the character's own. */
  chat: {
    all: ["Пропустить плохую сделку тоже работа.", "Лимит дня нужен, чтобы завтра тоже можно было торговать.", "Хороший вход скучный: всё уже написано в плане.", "Одна запись после сделки ценнее десяти мыслей о ней.", "Если рука тянется отыграться, лучше встать и пройтись.", "Рынок будет и завтра.", "Сначала стоп, потом размер. Не наоборот.", "План на день помещается в три строки.", "Вода рядом? Плечи расслаблены? Продолжаем."],
    fox: ["Хвост опять убежал. Догоню и вернусь.", "Чихнула звёздами. Уберу потом.", "Я не подглядываю. Я слежу за планом."], bot: ["Голова закреплена на 99%.", "Рекорд в змейку: 7. Горжусь.", "Моя батарея полна. А твоя?"],
    octo: ["Чай есть. Как снять шлем, не помню.", "Восемь рук, а дел всё равно девять.", "Кто-то стукнул по стеклу. А, это я."], owl: ["Терпение тоже позиция. Ух.", "Очки сползают от волатильности.", "Сделка без плана это перо по ветру."],
  } satisfies Record<CompanionSkin | "all", string[]>,
};

export const windowEn: typeof windowRu = {
  handle: "Open the companion's window",
  pages: { now: "Today", market: "Market", diary: "Journal", calendar: "Calendar", tools: "Tools", guide: "Find it", settings: "Settings" },
  head: { show: "Show what is on this page", walk: "Walks over the pages", pin: "Pin the window", settings: "Settings", move: "Drag to move the window to another edge", tickle: "Talk", back: "Back" },
  rings: { level: "Level", quests: "Quests", limit: "Limit", session: "Session", closed: "Closed", trades: "Trades", rest: "Rest" },
  time: { h: "{n} h", m: "{n} min", hm: "{h} h {m} min", d: "{n} d" },
  market: {
    line: "Sessions today, {zone} time", now: "Now {time}", open: "{left} left", next: "in {left}", weekend: "The market is closed until Monday", news: "Key events", none: "No key events in the next day and a half",
    unknown: "The calendar did not load. I will try again by myself.", loading: "Loading the calendar", before: "Previous value {value}", passed: "released", all: "Full calendar", countries: { us: "USA", eu: "Eurozone", gb: "UK" }, toMarket: "Open the market",
  },
  diary: {
    none: "Start with an account: trades, limits and statistics will appear here.", create: "Open accounts", all: "All", today: "Today", noTrades: "No trades today", left: "{money} left for the day", noLimit: "No limits set", balance: "Balance {money}",
    gate: "Before a trade", add: "Record a trade", stats: "All reports", periods: { day: "Day", week: "Week", month: "Month", all: "All" }, total: "Result", inR: "in R", rate: "Win rate", n: "Trades", factor: "Profit factor", average: "Average R", dip: "Drawdown, R", streak: "Clean days",
    curve: "Result by trades, R", empty: "No closed trades in this period", open: "open", slices: { instrument: "Instruments", session: "Sessions", dayOfWeek: "Weekdays" }, last: "Latest trades", other: "No session",
  },
  calendar: {
    prev: "Previous month", next: "Next month", today: "Today", isToday: "today", kinds: { plan: "Plan", goal: "Goal", note: "Note" }, placeholder: "14:30 review the trades", quick: "A task or a thought for today", quickHint: "With a time it becomes a plan and I will remind you. Without one it is a note. Everything is in the calendar.", hint: "Start with a time and I will remind you then. About tomorrow I tell you in the evening.",
    add: "Add", empty: "Nothing written for this day", done: "Done", remove: "Remove", dayPlan: "Day plan in the journal", hasPlan: "Plan is ready", noPlan: "No plan", result: "Day result {r} R, trades: {n}", limit: "One day holds {n} entries", has: "has entries",
  },
  tools: {
    find: "Find a tool or a place", nothing: "Nothing found. Try another word.", tools: "Tools", places: "Places on the site", soon: "{what} is on, {left} left",
    names: { gate: "Before a trade", risk: "Risk and lots", reserve: "Safety margin", list: "Day checklist", breath: "Breathing", calc: "Calculator", alarm: "Alarm", focus: "Focus and timer", reminders: "Reminders", trade: "New trade", note: "New note", diary: "Journal", calendar: "Calendar", market: "Market", settings: "Settings" },
    words: { gate: "check rules setup entry", reserve: "drawdown losing streak stops limit", list: "plan prepare items rules", breath: "calm pause minute stress", risk: "size position stop lot", calc: "count percent", alarm: "time wake", focus: "pomodoro pause stopwatch", reminders: "habits remind", trade: "record add", note: "thought write", diary: "statistics win rate", calendar: "plan goal tomorrow", market: "sessions news", settings: "look colour window voice" },
  },
  risk: {
    instrument: "Instrument", entry: "Entry", stop: "Stop", target: "Target", risk: "Risk, {cur}", value: "Move of 1.0 on 1 lot, {cur}", valueHint: "Contracts differ between brokers. Check this number once in your terminal and I will remember it.", share: "{pct}% of the balance",
    lots: "lots", buy: "Buy", sell: "Sell", loss: "Loss at the stop", win: "Profit at the target", rr: "Risk to reward", fill: "Fill in the entry, the stop and the risk", small: "Less than 0.01 lots. The risk is too small for this stop.", side: "The target is on the wrong side of the entry", record: "Record in the journal", note: "This is only a calculation from your numbers. Not financial advice.",
  },
  reserve: {
    risk: "Risk per trade, %", day: "Stops before the daily limit", all: "Stops before the total drawdown", openToo: "Open trades are not counted", run: "Losses in a row", lost: "Lost from the balance", back: "Gain needed to come back", fill: "Fill in the risk of one trade", note: "This is only a calculation from your numbers. Not financial advice.",
  },
  breath: { ready: "Shall we?", in: "Breathe in", out: "Breathe out", over: "Done", round: "Round {n} of {all}", hint: "One calm minute: in for four seconds, out for six. If it feels unpleasant, just stop.", after: "The minute is over. You can calmly go back to the plan.", start: "Start", stop: "Stop", again: "Once more", toDay: "To the trading day" },
  react: {
    closed: ["The day is closed and summed up. Time to rest!", "The day is closed. What you wrote today will help tomorrow.", "Finish! The day is closed, get some rest.", "The trading day is closed."],
    level: ["New level: {level}! Hooray!", "Level {level}. This is time invested in yourself.", "Level {level}! Keep it up!", "Level {level} reached."],
    list: ["The whole checklist is ready. Lovely!", "The checklist is complete. The preparation is done.", "The checklist is closed in full. Yes!", "All checklist items are ticked."],
    quests: ["All of today's quests are done. Proud of you!", "The day's quests are complete. Take a breath.", "All quests closed! Great pace.", "Quests of the day: all complete."],
    review: ["The review is written. It is worth more than it seems.", "The review is there. Experience is made of such notes.", "Review done. One more step!", "The trade review is saved."],
    trade: ["The trade is written down. Thanks for not putting it off.", "The trade is in the journal. A record matters with any result.", "You recorded the trade right away. That is the way!", "The trade was added to the journal."],
  },
  planDays: "Days with a plan in a row: {n}",
  back: "Welcome back, {name}! No rush, we will start calmly.",
  calc: { field: "Expression", copy: "Copy", copied: "Copied", back: "Delete a character", clear: "Clear", last: "Latest sums", wrong: "Check the expression", equals: "Calculate" },
  alarm: {
    time: "Time", label: "About", placeholder: "London, check the plan", once: "Once", add: "Set", quick: ["In 15 minutes", "In 30 minutes", "In an hour"], empty: "No alarms", remove: "Remove", on: "On", siteOnly: "Rings while the site is open in at least one tab.", limit: "You can set {n} alarms",
    ring: "Alarm", stop: "Stop", snooze: "5 more minutes", late: "The {at} alarm passed while the site was closed. {label}",
  },
  focus: { focus: "Focus", timer: "Timer", hint: "I am silent during focus. Only alarms stay.", min: "{n} min", own: "Own minutes", start: "Start", stop: "Stop", left: "left", doneFocus: "Focus is over: {n} min. Take a breath.", doneTimer: "The {n} min timer is over" },
  guide: {
    lead: "Press a place: I will go there and point at it.", here: "Show me this page", next: "Next", got: "Got it", stop: "Enough", missing: "This place is not visible now. The section may still be loading or empty.", of: "{n} of {all}",
    sections: "Sections of the site", parts: { "/": "Home", "/journal": "Journal", "/market": "Market", "/quests": "Quests", "/academy": "Academy", "/profile": "Profile", "/community": "Community" },
    offer: "Shall I show you around this page?", yes: "Show me", no: "No, thanks",
    places: {
      add: ["Quick add", "A trade, a note or a quest is added from here in one press."], homeQuests: ["Daily quests", "Your quests for today. When something is done, tick it here."], homePlan: ["Plan for today", "Here you see whether the day has a plan. It is best written before the session opens."],
      search: ["Search", "Search over the whole site: a section, a trade, a note."], dashboard: ["Journal overview", "The whole picture: result, discipline and the curve of your trades."], plan: ["Day plan", "Write the direction, levels and your limits here. I will compare trades with this plan."],
      trades: ["Trades", "All your trades. Open any of them and add what worked and what did not."], strategies: ["Strategies", "The rules of your entry live here. The check before a trade is made from them."], reports: ["Reports", "Reports show where you earn and where you lose: by days, sessions and instruments."],
      accounts: ["Accounts", "Accounts and prop firm limits. Fill them in and I will tell you when a limit is close."], import: ["Import", "Load the history from your terminal instead of typing trades by hand."], sessions: ["Trading sessions", "Which session is on and how long until the next one."],
      important: ["Important today", "The main events of the day. The market can move sharply around them."], news: ["Economic calendar", "The full calendar. Look here before an entry."], quests: ["All quests", "Quests, rewards and progress. Start with the most useful one."],
      lessons: ["Lessons", "Materials by topic. Read in your own order."], practice: ["Practice", "Tasks to test yourself without risk."], person: ["Your character", "This is you in the AYRA world. It grows with your discipline."], wardrobe: ["My look", "My shape, colour and accessory change here."], community: ["Community", "People who walk the same way."],
    },
  },
  settings: {
    sections: { pet: "Character", talk: "Manner", window: "Window", data: "Data" }, walk: "Walks over the pages", walkHint: "Never in the way: it goes around buttons and fields", walkOff: "Motion is turned off in your device settings", lively: "How it walks", chat: "Talks about things", chatHint: "Thoughts on trading and jokes, now and then", spot: "Back to the corner",
    edge: "Where the window stands", along: "Place along the edge", width: "Window width", height: "Window height", heightHint: "The window keeps one size on every tab. What does not fit is scrolled inside.", keys: "Open and close from the keyboard", text: "Text size", accent: "Colour", glass: "See-through background", pin: "Stay open while I work with the page", closed: "While the window is closed", pages: "Sections to show", rings: "Rings to show", reset: "Reset the window",
    phone: "On a phone the window opens from the bottom or the top.", stored: "Reminders, calendar entries, alarms and the look are kept in this browser, separately for each account. Another device does not have them yet.", wipe: "Delete calendar entries and alarms", wipeSure: "Delete for sure? This cannot be undone", wiped: "Deleted",
  },
  lively: { calm: "Calm", normal: "Normal", lively: "Restless" },
  edges: { right: "Right", left: "Left", bottom: "Bottom", top: "Top" },
  accents: { violet: "Violet", blue: "Blue", green: "Green", gold: "Gold", rose: "Pink" },
  closed: { handle: "Narrow handle", strip: "Strip with rings", none: "Nothing" },
  steps: { s: "Smaller", m: "Normal", l: "Larger" },
  chat: {
    all: ["Skipping a bad trade is work too.", "The daily limit is there so that you can trade tomorrow.", "A good entry is boring: the plan already says it all.", "One line after a trade is worth ten thoughts about it.", "If you want to win it back, stand up and take a walk.", "The market will be here tomorrow.", "First the stop, then the size. Not the other way round.", "A day plan fits into three lines.", "Water nearby? Shoulders down? Let us go on."],
    fox: ["My tail ran away again. I will catch it.", "I sneezed stars. Will clean up later.", "I am not peeking. I am watching the plan."], bot: ["Head attached: 99%.", "My snake record is 7. Proud of it.", "My battery is full. And yours?"],
    octo: ["I have tea. How to take the helmet off, I forgot.", "Eight arms and still nine things to do.", "Somebody knocked on the glass. Oh, it was me."], owl: ["Patience is a position too. Hoot.", "My glasses slide off from volatility.", "A trade without a plan is a feather in the wind."],
  },
};
export type WindowMessages = typeof windowRu;
export const windowMessages = (lang: string): WindowMessages => (lang === "ru" ? windowRu : windowEn);

/** Remarks about own calendar entries: friend, mentor, coach, analyst. */
export const entrySayRu = {
  entry: ["Ты записал на сейчас: {text}", "Пришло время записи: {text}", "Время: {text}", "Запись календаря: {text}"],
  tomorrow: ["На завтра записано: {n}. Первое: {text}", "Завтра тебя ждёт записей: {n}. Начнём с этого: {text}", "Завтра в планах: {n}. Первое: {text}", "Записей на завтра: {n}. Первая: {text}"],
  soon: ["Через {min} мин: {text}", "Скоро, через {min} мин: {text}", "Готовься, через {min} мин: {text}", "Через {min} мин по календарю: {text}"],
  brief: ["Доброе утро, {name}! Показать, что сегодня важно?", "Начнём день спокойно: вот короткая сводка.", "Доброе утро! Сводка дня готова, минута, и ты в курсе.", "Сводка на сегодня готова."],
  close: ["Сегодня осталось: {n}. Например, «{text}». Перенести на завтра?", "Не всё успевается, и это нормально. Осталось: {n}. Перенести на завтра?", "Осталось дел: {n}. Переносим на завтра и отдыхаем?", "Открытых дел на сегодня: {n}. Перенести на завтра?"],
  old: ["С прошлых дней осталось: «{text}». Что с ним делаем?", "«{text}» ещё ждёт. Берём сегодня или отпускаем?", "Осталось с прошлых дней: «{text}». Берём сегодня?", "Открытая запись прошлых дней: «{text}»."],
} satisfies Partial<Record<NudgeId, [string, string, string, string]>>;
export const entrySayEn: typeof entrySayRu = {
  entry: ["You wrote this down for now: {text}", "It is time for your entry: {text}", "Time for: {text}", "Calendar entry: {text}"],
  tomorrow: ["Written for tomorrow: {n}. First: {text}", "Entries waiting tomorrow: {n}. Start with: {text}", "Tomorrow's plan: {n}. First: {text}", "Entries for tomorrow: {n}. The first one: {text}"],
  soon: ["In {min} min: {text}", "Soon, in {min} min: {text}", "Get ready, in {min} min: {text}", "In {min} min by the calendar: {text}"],
  brief: ["Good morning, {name}! Shall I show what matters today?", "Let us start calmly: here is a short briefing.", "Good morning! The briefing is ready, one minute and you know it all.", "Today's briefing is ready."],
  close: ["Left for today: {n}. For example, «{text}». Move to tomorrow?", "Not everything fits into a day, and that is fine. Left: {n}. Move to tomorrow?", "Tasks left: {n}. Move them to tomorrow and rest?", "Open tasks for today: {n}. Move to tomorrow?"],
  old: ["Left from earlier days: «{text}». What do we do with it?", "«{text}» is still waiting. Take it today or let it go?", "Left from earlier days: «{text}». Take it today?", "An open entry of earlier days: «{text}»."],
};

/** «1 ч 20 мин», «45 мин». */
export function spanText(w: WindowMessages, ms: number): string {
  const min = Math.max(0, Math.ceil(ms / 60_000)), h = Math.floor(min / 60), m = min % 60;
  const put = (t: string, v: Record<string, number>) => t.replace(/\{(\w)\}/g, (_, k: string) => String(v[k]));
  return h >= 48 ? put(w.time.d, { n: Math.round(h / 24) }) : h && m ? put(w.time.hm, { h, m }) : h ? put(w.time.h, { n: h }) : put(w.time.m, { n: m });
}
