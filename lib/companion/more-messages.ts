/** Texts of the switch, «My data», the briefing and the line of COMPANION-08. */
export const moreRu = {
  off: {
    title: "Помощник AYRA", label: "Показывать помощника", on: "Помощник гуляет по страницам, напоминает и отвечает на твои действия.", off: "Помощник выключен. На страницах его нет, он ничего не говорит и не звонит. Настройки и записи сохранены.",
    button: "Выключить помощника", sure: "Точно выключить?", hint: "Включить снова можно в настройках сайта, раздел «Интерфейс», или в профиле.", done: "Помощник выключен. Вернуть его можно в настройках, раздел «Интерфейс».", back: "Помощник снова с тобой", open: "Открыть помощника", wake: "Включить помощника", home: "Настройки сайта",
  },
  sheet: "Потяни вниз, чтобы закрыть",
  sync: {
    title: "Записи помощника",
    on: "Напоминания, календарь, будильники и облик помощника общие на всех твоих устройствах. Удаление тоже действует везде.", guest: "Записи помощника хранятся в этом браузере. Войди в аккаунт, чтобы они были на всех устройствах.", waiting: "Записи помощника синхронизируются.",
    flagOff: "Синхронизация аккаунта выключена, записи помощника хранятся в этом браузере.", noTable: "Записи помощника хранятся в этом браузере, отдельно для каждого аккаунта.", offline: "Нет связи, записи помощника отправятся позже.", refused: "Записи помощника не синхронизировались. Они сохранены в этом браузере.",
  },
  mine: {
    title: "Всё моё в AYRA", hint: "Здесь то же, что на сайте. Помощник читает данные сайта и не делает копий.", open: "Открыть", soon: "Строится", worlds: "Миры AYRA",
    categories: { person: "Профиль", quests: "Задания на сегодня", journal: "Журнал", market: "Рынок", academy: "Академия" },
    level: "Уровень", coins: "Монеты", streak: "Дней подряд", unread: "Новых уведомлений", rest: "Сегодня день отдыха", noQuests: "Заданий на сегодня нет",
    accounts: "Счета", noAccounts: "Счетов пока нет", trades: "Сделок всего", openTrades: "Открытых", strategies: "Стратегий", notes: "Заметок", plans: "Планов дня", lastNote: "Последняя заметка",
    watch: "Мой список", noWatch: "Список инструментов пуст", marketNotes: "Заметок к инструментам", studied: "Изучено тем", practice: "Практика", going: "В работе", ofAll: "{done} из {total}",
    cloud: { local: "Журнал хранится на этом устройстве", waitingInitialSync: "Журнал ждёт первой синхронизации", syncing: "Журнал синхронизируется", synced: "Журнал в облаке, данные общие на всех устройствах", offline: "Нет связи, журнал отправится позже", error: "Журнал не синхронизировался", manual: "Синхронизация журнала включается вручную" },
  },
  brief: {
    title: "Сводка дня", plan: "План", planYes: "План готов", planNo: "Плана ещё нет", focus: "Фокус: {text}", session: "Сессии", news: "Важные новости", newsNone: "Важных новостей впереди нет", newsUnknown: "Новости не загрузились, проверь календарь", newsLoading: "Новости загружаются",
    limit: "Лимит", limitLeft: "Осталось {pct}% дневного лимита", limitNone: "Дневной лимит не задан", lesson: "Прошлый урок", tasks: "Дела на сегодня", tasksNone: "Дел на сегодня нет", old: "Осталось с прошлых дней", oldMove: "Всё на сегодня", quests: "Задания", moved: "Перенесено: {n}", full: "В этом дне уже нет места", note: "Это факты по твоим данным, а не финансовая рекомендация.",
  },
  move: { today: "Перенести на сегодня", tomorrow: "Перенести на завтра" },
  habit: { row: "Дней подряд: {n}", week: "Последние 7 дней: сделано {n}", today: "Напоминания на сегодня" },
  line: {
    label: "Скажи, что сделать", placeholder: "завтра 14:30 разобрать сделки", hint: "Понимаю и так: будильник 7:30, таймер 25, фокус 50, каждый день 21:00 дневник, 1500*2%, открой отчёты.", run: "Готово",
    entry: "Запишу на {day}: {text}", alarm: "Будильник на {at}", timer: "Таймер на {n} мин", focus: "Фокус на {n} мин", daily: "Каждый день в {at}: {text}", sum: "Ответ: {result}", open: "Покажу: {place}", nowhere: "Такого места не нашёл", saved: "Записано", started: "Запущено", limit: "Больше не помещается, сначала удали лишнее", today: "сегодня", tomorrow: "завтра",
  },
};
export const moreEn: typeof moreRu = {
  off: {
    title: "AYRA companion", label: "Show the companion", on: "The companion walks over the pages, reminds you and answers to what you do.", off: "The companion is off. It is not on the pages, says nothing and does not ring. Settings and entries are kept.",
    button: "Turn the companion off", sure: "Turn it off?", hint: "You can turn it on again in the site settings, section Interface, or in your profile.", done: "The companion is off. Turn it on again in the settings, section Interface.", back: "The companion is with you again", open: "Open the companion", wake: "Turn the companion on", home: "Site settings",
  },
  sheet: "Pull down to close",
  sync: {
    title: "Entries of the companion",
    on: "Reminders, calendar, alarms and the look of the companion are the same on all your devices. Deleting works everywhere too.", guest: "The entries of the companion are kept in this browser. Sign in to have them on all your devices.", waiting: "The entries of the companion are syncing.",
    flagOff: "Account sync is off, the entries of the companion are kept in this browser.", noTable: "The entries of the companion are kept in this browser, separately for each account.", offline: "No connection, the entries of the companion will be sent later.", refused: "The entries of the companion did not sync. They are saved in this browser.",
  },
  mine: {
    title: "All my AYRA", hint: "The same as on the site. The companion reads the data of the site and makes no copies.", open: "Open", soon: "Being built", worlds: "Worlds of AYRA",
    categories: { person: "Profile", quests: "Today's quests", journal: "Journal", market: "Market", academy: "Academy" },
    level: "Level", coins: "Coins", streak: "Days in a row", unread: "New notifications", rest: "Today is a rest day", noQuests: "No quests for today",
    accounts: "Accounts", noAccounts: "No accounts yet", trades: "Trades in all", openTrades: "Open", strategies: "Strategies", notes: "Notes", plans: "Day plans", lastNote: "Last note",
    watch: "My list", noWatch: "The list of instruments is empty", marketNotes: "Notes on instruments", studied: "Topics studied", practice: "Practice", going: "In progress", ofAll: "{done} of {total}",
    cloud: { local: "The journal is kept on this device", waitingInitialSync: "The journal waits for its first sync", syncing: "The journal is syncing", synced: "The journal is in the cloud, the same on all your devices", offline: "No connection, the journal will be sent later", error: "The journal did not sync", manual: "Journal sync is turned on by hand" },
  },
  brief: {
    title: "Briefing", plan: "Plan", planYes: "The plan is ready", planNo: "No plan yet", focus: "Focus: {text}", session: "Sessions", news: "Key news", newsNone: "No key news ahead", newsUnknown: "The news did not load, check the calendar", newsLoading: "The news is loading",
    limit: "Limit", limitLeft: "{pct}% of the daily limit is left", limitNone: "No daily limit is set", lesson: "Last lesson", tasks: "Tasks for today", tasksNone: "No tasks for today", old: "Left from earlier days", oldMove: "Move all to today", quests: "Quests", moved: "Moved: {n}", full: "That day is full", note: "These are facts from your own data, not financial advice.",
  },
  move: { today: "Move to today", tomorrow: "Move to tomorrow" },
  habit: { row: "Days in a row: {n}", week: "Last 7 days: done {n}", today: "Reminders for today" },
  line: {
    label: "Tell me what to do", placeholder: "tomorrow 14:30 review the trades", hint: "I also understand: alarm 7:30, timer 25, focus 50, every day 21:00 diary, 1500*2%, open reports.", run: "Done",
    entry: "I will write for {day}: {text}", alarm: "Alarm at {at}", timer: "Timer for {n} min", focus: "Focus for {n} min", daily: "Every day at {at}: {text}", sum: "Answer: {result}", open: "I will show: {place}", nowhere: "I did not find such a place", saved: "Written down", started: "Started", limit: "No room left, remove something first", today: "today", tomorrow: "tomorrow",
  },
};
export const moreMessages = (lang: "ru" | "en") => (lang === "ru" ? moreRu : moreEn);
