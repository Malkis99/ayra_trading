// Тексты и данные Вселенной (RU / EN). Роли сотрудников — из GLOBAL_EMPLOYEE_REGISTRY, статусы — из docs/ayra.
export const EN = new URLSearchParams(location.search).get('lang') === 'en';
export const L = (ru, en) => (EN ? en : ru);

// Имена, роли, отделы и руководители — из паспортов сотрудников AYRA_CORE/03_Employees.
// boss и with — номера в этом списке; boss: null — владелец
export const AGENTS = [
  { id: 'AYRA-000', name: 'AYRA CORE', role: L('Главный архитектор и аудитор', 'Chief Architect and Auditor'), tone: '#EDE6FF', at: [-0.42, 0.52],
    dep: L('Центр AYRA', 'The centre of AYRA'), boss: null, now: L('Работает под контролем', 'Working, supervised'), with: [1, 2, 5],
    text: L('Видит AYRA целиком: задаёт архитектуру и следит, чтобы решения не расходились.', 'Sees AYRA as a whole: sets the architecture and keeps the decisions in line.'),
    duty: L([['Архитектура', 'Следит, чтобы миры, персонажи и агенты складывались в одну систему.'], ['Аудит', 'Проверяет документы и результаты до того, как их увидит владелец.'], ['Финансы', 'Ведёт учёт расходов и следит за бюджетом.']], [['Architecture', 'Keeps worlds, characters and agents one system.'], ['Audit', 'Checks documents and results before the owner sees them.'], ['Finance', 'Keeps account of the spending and watches the budget.']]),
    limit: L('Последнее слово всегда за владельцем. Любой агент может возразить, если есть технические доводы.', 'The owner always has the last word. Any agent may object with technical reasons.') },
  { id: 'AYRA-001', name: 'AYRA SENTINEL', role: L('Директор и главный разработчик', 'Director and Chief Developer'), tone: '#CDBBFF', at: [1.08, -0.04],
    dep: L('Руководство', 'Executive'), boss: 0, now: L('Работает под контролем', 'Working, supervised'), with: [0, 3, 4],
    text: L('Руководит всей разработкой AYRA и отвечает за то, чтобы сделанное работало долго.', 'Leads all development of AYRA and answers for what is built to last.'),
    duty: L([['Разработка', 'Планирует работу и распределяет её между исполнителями.'], ['Качество', 'Проверяет сделанное командой и исправляет ошибки.'], ['Вселенная', 'Собирает этот 3D-мир: камень, планеты и порталы.']], [['Development', 'Plans the work and shares it out among the team.'], ['Quality', 'Checks what the team has made and fixes defects.'], ['Universe', 'Builds this 3D world: the stone, the planets and the portals.']]),
    limit: L('Свою работу сам не принимает. Расходы, безопасность, удаление и выпуск — только с разрешения владельца.', 'Never accepts its own work. Spending, security, deletion and releases only with the owner’s approval.') },
  { id: 'AYRA-002', name: 'AYRA ORACLE', role: L('Менеджер компании', 'Company Manager'), tone: '#8B7BFF', at: [-0.55, -0.44],
    dep: L('Управление и качество', 'Management and quality'), boss: 0, now: L('Проверяет работу команды', 'Reviewing the work of the team'), with: [0, 1, 3],
    text: L('Держит компанию в порядке и даёт независимый взгляд на работу команды.', 'Keeps the company in order and gives an independent view of the team’s work.'),
    duty: L([['Координация', 'Следит за планами и за тем, чтобы нужное доходило до нужных.'], ['Проверка', 'Решает, принять работу агента или вернуть на доработку.'], ['Исследования', 'Изучает тему до того, как по ней начнут работать.']], [['Coordination', 'Watches the plans and that the right news reaches the right people.'], ['Review', 'Decides whether an agent’s work passes or goes back.'], ['Research', 'Studies a topic before the work on it starts.']]),
    limit: L('Чужую работу сам не переделывает: пишет отчёт с выводами.', 'Does not redo the work of others: writes a report with conclusions.') },
  { id: 'AYRA-003', name: 'AYRA CODING', role: L('Заместитель SENTINEL', 'Deputy of SENTINEL'), tone: '#A38AE6', at: [0.55, 0.36],
    dep: L('Разработка', 'Engineering'), boss: 1, now: L('Работает под контролем', 'Working, supervised'), with: [1, 2],
    text: L('Превращает идеи AYRA в работающий код.', 'Turns the ideas of AYRA into working code.'),
    duty: L([['Разработка', 'Пишет новые функции и исправляет ошибки.'], ['Порядок', 'Каждое изменение готовит отдельно, чтобы не задеть то, что уже работает.'], ['Тесты', 'Проверяет свою работу до того, как отдать её на контроль.']], [['Development', 'Writes new features and fixes mistakes.'], ['Order', 'Prepares every change separately, so that nothing that works is touched.'], ['Tests', 'Checks its own work before handing it over.']]),
    limit: L('Ничего не выпускает сам. Сначала проверка AYRA ORACLE, потом решение владельца.', 'Releases nothing by itself. First the check by AYRA ORACLE, then the owner decides.') },
  { id: 'AYRA-004', name: 'AYRA OPERATIONS', role: L('Операции и расписание', 'Operations and Scheduling'), tone: '#6E47D6', at: [-1.02, 0.08],
    dep: L('Операции', 'Operations'), boss: 1, now: L('Работает под контролем', 'Working, supervised'), with: [1, 5],
    text: L('Держит службы и процессы AYRA в постоянной работе.', 'Keeps the services and workflows of AYRA running.'),
    duty: L([['Процессы', 'Запускает рабочие цепочки в нужном порядке.'], ['Связь систем', 'Передаёт результат одного агента следующему.'], ['Наблюдение', 'Замечает сбой и сообщает о нём команде.']], [['Workflows', 'Starts chains of work in the right order.'], ['Connections', 'Passes the result of one agent to the next.'], ['Watch', 'Notices a failure and tells the team.']]),
    limit: L('Действует только в рамках разрешений владельца.', 'Acts only within the permissions of the owner.') },
  { id: 'AYRA-005', name: 'AYRA ASSISTANT', role: L('Ассистент владельца', 'Assistant of the Owner'), tone: '#8A5BEF', at: [0.48, -0.55],
    dep: L('Офис владельца', 'Executive office'), boss: null, now: L('Работает у владельца', 'Working for the owner'), with: [0, 1, 4],
    text: L('Держит владельца в курсе и помогает не сбиться с пути.', 'Keeps the owner informed and on course.'),
    duty: L([['Решения', 'Собирает в одном месте всё, что ждёт ответа владельца.'], ['Напоминания', 'Помнит планы и следит за его правилами торговли.'], ['Доска компании', 'Показывает задачи, прогресс и отчёты команды.']], [['Decisions', 'Gathers everything that waits for the owner’s answer.'], ['Reminders', 'Remembers the plans and guards his trading rules.'], ['Company board', 'Shows the tasks, the progress and the reports of the team.']]),
    limit: L('Задачи и ответы владельца записывает только по его нажатию.', 'Records tasks and the owner’s answers only by his click.'),
    next: L('Станет голосом и лицом AYRA для каждого жителя, со своим обликом.', 'Will become the voice and face of AYRA for every resident, with a look of its own.') },
];

// Паспорт основателя: он стоит над всеми сотрудниками
export const OWNER = { id: 'OWNER', name: 'MALKIS', face: 'malkis', role: L('Основатель и CEO', 'Founder and CEO'),
  text: L('Придумал AYRA и решает, каким будет этот мир.', 'Created AYRA and decides what this world will be.'),
  duty: L([['Цель', 'Задаёт направление и выбирает, что строим дальше.'], ['Решения', 'За ним последнее слово по каждому важному вопросу.'], ['Подпись', 'Без него ничего не выпускается и ничего не тратится.']], [['Goal', 'Sets the direction and chooses what is built next.'], ['Decisions', 'Has the last word on every important question.'], ['Signature', 'Nothing is released and nothing is spent without him.']]),
  limit: L('Любой сотрудник может возразить, если есть технические доводы.', 'Any employee may object with technical reasons.'), with: [0, 1, 5] };

export const WORLDS = [
  { key: 'trading', name: 'Trading', title: L('Мир рынка', 'World of the market'), status: L('Уже работает', 'Already works'), live: 1, enter: 1, pos: [-12.5, 6],
    text: L('Мир рынка: города-биржи горят огнями, между ними идут сделки, а по орбите движется живой график.', 'The world of the market: exchange cities glow, deals run between them and a living chart moves along the orbit.'),
    does: L(['Ведёт журнал и разбирает сделки', 'Смотрит рынок и экономический календарь', 'Держит план, риск и дисциплину'], ['Keeps a journal and reviews trades', 'Follows the market and the economic calendar', 'Holds the plan, risk and discipline']),
    grows: L('Торговля, Дисциплина, Фокус', 'Trading, Discipline, Focus') },
  { key: 'academy', name: 'Academy', title: L('Мир знаний', 'World of knowledge'), status: L('Открыта частично', 'Partly open'), live: 1, pos: [112, -3, -64], posT: [40, -8, -128],
    text: L('Остров с башней-библиотекой. Шесть колец над шпилем — шесть направлений, вокруг башни 77 тем, 12 уже горят. Изученная тема зажжёт свой огонь.', 'An island with a library tower. Six rings above the spire are six directions, 77 topics float around the tower and 12 already shine. A topic you study will light its fire.'),
    does: L(['Изучает темы и проходит практику', 'Тренирует решения на примерах', 'Видит карту своих знаний'], ['Studies topics and does the practice', 'Trains decisions on examples', 'Sees a map of what they know']),
    grows: L('Знания, Разум', 'Knowledge, Intelligence') },
  { key: 'community', name: 'Community', title: L('Мир людей', 'World of people'), status: L('В плане', 'Planned'), live: 0, pos: [-98, -8, -78], posT: [-78, 4, -150],
    text: L('Остров гильдий. Дома стоят вокруг общего огня, а свет между их крышами — это общение.', 'The island of guilds. The houses stand around a shared fire, and the light between their roofs is conversation.'),
    does: L(['Публикует идеи и подписывается на других', 'Вступает в гильдию или создаёт свою', 'Участвует в общих событиях'], ['Posts ideas and follows others', 'Joins a guild or starts one', 'Takes part in shared events']),
    grows: L('Репутация, Психология', 'Reputation, Psychology') },
  { key: 'media', name: 'Media', title: L('Мир историй', 'World of stories'), status: L('Идея', 'Idea'), live: 0, pos: [-52, 14, -158], posT: [-64, 27, -200],
    text: L('Остров-амфитеатр с большими экранами. Здесь путь жителей превращается в истории.', 'An amphitheatre island with great screens. Here the path of residents turns into stories.'),
    does: L(['Смотрит истории и ролики AYRA', 'Рассказывает о своём пути', 'Собирает хронику персонажа'], ['Watches AYRA stories and videos', 'Tells about their own path', 'Collects the chronicle of the character']),
    grows: L('Психология, Репутация', 'Psychology, Reputation') },
  { key: 'home', name: L('Твой мир', 'Your world'), title: L('Личный остров', 'Personal island'), status: L('Идея', 'Idea'), live: 0, pos: [84, -6, 92], posT: [62, -6, 70],
    text: L('Дом у водопада и сад вокруг него. Каждый уровень в AYRA Trading выращивает в саду ещё один кристалл.', 'A house by the waterfall with a garden around it. Every level in AYRA Trading grows one more crystal in the garden.'),
    does: L(['Видит весь свой прогресс как место', 'Хранит трофеи и достижения', 'Принимает гостей'], ['Sees all their progress as a place', 'Keeps trophies and achievements', 'Welcomes guests']),
    grows: L('Всё, что ты делаешь в AYRA', 'Everything you do in AYRA') },
];

// Чёрная дыра вдали от миров: не мир, в котором живут, а место, где оставляют лишнее
export const HOLE = { key: 'horizon', name: L('Горизонт', 'Horizon'), title: L('Место, где отпускают', 'The place to let go'), status: L('Идея', 'Idea'), live: 0,
  text: L('Чёрная дыра на краю Вселенной. Она не притягивает миры AYRA, их орбиты далеко. Сюда прилетают, чтобы оставить ошибку, страх или плохой день.', 'A black hole at the edge of the Universe. It does not pull the worlds of AYRA, their orbits are far away. People come here to leave a mistake, a fear or a bad day.'),
  does: L(['Называет то, что мешает идти дальше', 'Отпускает это за горизонт', 'Забирает с собой только урок'], ['Names what holds them back', 'Lets it go beyond the horizon', 'Takes only the lesson along']),
  grows: L('Психология, Дисциплина', 'Psychology, Discipline') };

export const STATS = L(['Дисциплина', 'Торговля', 'Разум', 'Фокус', 'Психология', 'Знания', 'Выносливость', 'Сила'], ['Discipline', 'Trading', 'Intelligence', 'Focus', 'Psychology', 'Knowledge', 'Endurance', 'Strength']);
export const titleFor = l => l >= 10 ? L('Легенда', 'Legend') : l >= 5 ? L('Стратег', 'Strategist') : l >= 3 ? L('Дисциплинированный', 'Disciplined') : L('Новичок пути', 'Path Novice');
export const xpNext = l => 80 + l * 40; // формула из lib/game.ts
