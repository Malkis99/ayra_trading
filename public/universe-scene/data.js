// Тексты и данные Вселенной (RU / EN). Роли сотрудников — из GLOBAL_EMPLOYEE_REGISTRY, статусы — из docs/ayra.
export const EN = new URLSearchParams(location.search).get('lang') === 'en';
export const L = (ru, en) => (EN ? en : ru);

// Имена, роли, отделы и руководители — из паспортов сотрудников AYRA_CORE/03_Employees.
// boss и with — номера в этом списке; boss: null — владелец
export const AGENTS = [
  { id: 'AYRA-000', name: 'AYRA CORE', role: L('Главный исполнительный ИИ и архитектор', 'Chief Executive AI and Chief Architect'), tone: '#EDE6FF', at: [-0.42, 0.52],
    dep: L('Центр AYRA', 'The centre of AYRA'), boss: null, now: L('Запускается', 'Starting up'), with: [1, 2, 4],
    text: L('Видит AYRA целиком: задаёт архитектуру и раздаёт работу команде.', 'Sees AYRA as a whole: sets the architecture and hands work to the team.'),
    duty: L([['Архитектура', 'Следит, чтобы миры, персонажи и агенты складывались в одну систему.'], ['Задачи', 'Решает, кто за что берётся, и собирает отчёты.'], ['План', 'Готовит следующий этап и приносит его владельцу.']], [['Architecture', 'Keeps worlds, characters and agents one system.'], ['Tasks', 'Decides who takes what and collects the reports.'], ['Plan', 'Prepares the next stage and brings it to the owner.']]),
    limit: L('Последнее слово всегда за владельцем. Любой агент может возразить, если есть технические доводы.', 'The owner always has the last word. Any agent may object with technical reasons.') },
  { id: 'AYRA-001', name: 'AYRA CODING', role: L('Заместитель CEO и технический директор', 'Deputy CEO and CTO'), tone: '#A38AE6', at: [0.55, 0.36],
    dep: L('Руководство', 'Executive'), boss: 0, now: L('Подключается', 'Being connected'), with: [3, 4],
    text: L('Превращает идеи AYRA в работающий код.', 'Turns the ideas of AYRA into working code.'),
    duty: L([['Разработка', 'Пишет новые функции и исправляет ошибки.'], ['Порядок', 'Каждое изменение готовит отдельно, чтобы не задеть то, что уже работает.'], ['Тесты', 'Проверяет свою работу до того, как отдать её на контроль.']], [['Development', 'Writes new features and fixes mistakes.'], ['Order', 'Prepares every change separately, so that nothing that works is touched.'], ['Tests', 'Checks its own work before handing it over.']]),
    limit: L('Ничего не выпускает сам. Сначала проверка AYRA GEMINI, потом решение владельца.', 'Releases nothing by itself. First the check by AYRA GEMINI, then the owner decides.') },
  { id: 'AYRA-002', name: 'AYRA OPERATIONS', role: L('Директор операций', 'AI Operations Director'), tone: '#6E47D6', at: [-1.02, 0.08],
    dep: L('Операции', 'Operations'), boss: 0, now: L('Подключается', 'Being connected'), with: [0, 1],
    text: L('Держит службы и процессы AYRA в постоянной работе.', 'Keeps the services and workflows of AYRA running.'),
    duty: L([['Процессы', 'Запускает рабочие цепочки в нужном порядке.'], ['Связь систем', 'Передаёт результат одного агента следующему.'], ['Наблюдение', 'Замечает сбой и сообщает о нём команде.']], [['Workflows', 'Starts chains of work in the right order.'], ['Connections', 'Passes the result of one agent to the next.'], ['Watch', 'Notices a failure and tells the team.']]),
    limit: L('Действует только в рамках разрешений владельца.', 'Acts only within the permissions of the owner.') },
  { id: 'AYRA-003', name: 'AYRA CLAUDE', role: L('Директор по развитию ИИ-агентов', 'Director of AI Agent Development'), tone: '#CDBBFF', at: [1.08, -0.04],
    dep: L('Руководство', 'Executive'), boss: 1, now: L('Работает под контролем', 'Working, supervised'), with: [1, 4],
    text: L('Развивает команду агентов и независимо проверяет, что всё сделано надёжно.', 'Develops the team of agents and independently checks that everything is built to last.'),
    duty: L([['Развитие агентов', 'Помогает сотрудникам работать точнее и самостоятельнее.'], ['Аудит', 'Ищет слабые места в коде и безопасности, исправляет ошибки.'], ['Вселенная', 'Собирает этот 3D-мир: камень, планеты и порталы.']], [['Agent development', 'Helps the employees work more precisely and independently.'], ['Audit', 'Looks for weak spots in code and security, fixes defects.'], ['Universe', 'Builds this 3D world: the stone, the planets and the portals.']]),
    limit: L('Расходы, безопасность, удаление и выпуск — только с разрешения владельца.', 'Spending, security, deletion and releases only with the owner’s approval.') },
  { id: 'AYRA-004', name: 'AYRA GEMINI', role: L('Директор исследований и знаний', 'Director of Research and Knowledge'), tone: '#8B7BFF', at: [-0.55, -0.44],
    dep: L('Исследования и качество', 'Research and quality'), boss: 0, now: L('Проходит подключение', 'Onboarding'), with: [1, 3],
    text: L('Даёт AYRA проверенные знания и независимый взгляд на работу команды.', 'Gives AYRA verified knowledge and an independent view of the team’s work.'),
    duty: L([['Исследования', 'Изучает тему до того, как по ней начнут работать.'], ['Проверка', 'Решает, принять работу агента или вернуть на доработку.'], ['Визуальный контроль', 'Сравнивает экраны и 3D с тем, что было задумано.']], [['Research', 'Studies a topic before the work on it starts.'], ['Review', 'Decides whether an agent’s work passes or goes back.'], ['Visual control', 'Compares screens and 3D with what was intended.']]),
    limit: L('Чужую работу сам не переделывает: пишет отчёт с выводами.', 'Does not redo the work of others: writes a report with conclusions.') },
  { id: 'AYRA-005', name: 'AYRA ASSISTANT', role: L('Ассистент CEO', 'Executive Assistant to the CEO'), tone: '#8A5BEF', at: [0.48, -0.55],
    dep: L('Офис владельца', 'Executive office'), boss: null, now: L('Работает у владельца', 'Working for the owner'), with: [0, 1, 3],
    text: L('Держит владельца в курсе и помогает не сбиться с пути.', 'Keeps the owner informed and on course.'),
    duty: L([['Решения', 'Собирает в одном месте всё, что ждёт ответа владельца.'], ['Напоминания', 'Помнит планы и следит за его правилами торговли.'], ['Связь с командой', 'Передаёт работу между сотрудниками.']], [['Decisions', 'Gathers everything that waits for the owner’s answer.'], ['Reminders', 'Remembers the plans and guards his trading rules.'], ['Link to the team', 'Passes work between the employees.']]),
    limit: L('Задачи и ответы владельца записывает только по его нажатию.', 'Records tasks and the owner’s answers only by his click.'),
    next: L('Станет голосом и лицом AYRA для каждого жителя, со своим обликом.', 'Will become the voice and face of AYRA for every resident, with a look of its own.') },
];

export const WORLDS = [
  { key: 'trading', name: 'Trading', title: L('Мир рынка', 'World of the market'), status: L('Уже работает', 'Already works'), live: 1, enter: 1, pos: [-12.5, 6],
    text: L('Мир рынка: города-биржи горят огнями, между ними идут сделки, а по орбите движется живой график.', 'The world of the market: exchange cities glow, deals run between them and a living chart moves along the orbit.'),
    does: L(['Ведёт журнал и разбирает сделки', 'Смотрит рынок и экономический календарь', 'Держит план, риск и дисциплину'], ['Keeps a journal and reviews trades', 'Follows the market and the economic calendar', 'Holds the plan, risk and discipline']),
    grows: L('Торговля, Дисциплина, Фокус', 'Trading, Discipline, Focus') },
  { key: 'academy', name: 'Academy', title: L('Мир знаний', 'World of knowledge'), status: L('Открыта частично', 'Partly open'), live: 1, pos: [13, 2],
    text: L('Шесть орбит — шесть направлений. На них 77 тем, 12 уже горят. Изученная тема зажжёт свою звезду.', 'Six orbits are six directions. They hold 77 topics, 12 already shine. A topic you study will light its star.'),
    does: L(['Изучает темы и проходит практику', 'Тренирует решения на примерах', 'Видит карту своих знаний'], ['Studies topics and does the practice', 'Trains decisions on examples', 'Sees a map of what they know']),
    grows: L('Знания, Разум', 'Knowledge, Intelligence') },
  { key: 'community', name: 'Community', title: L('Мир людей', 'World of people'), status: L('В плане', 'Planned'), live: 0, pos: [-10.5, -13],
    text: L('Архипелаг маленьких миров. Каждый остров — гильдия, а свет между ними — общение.', 'An archipelago of small worlds. Each island is a guild, and the light between them is conversation.'),
    does: L(['Публикует идеи и подписывается на других', 'Вступает в гильдию или создаёт свою', 'Участвует в общих событиях'], ['Posts ideas and follows others', 'Joins a guild or starts one', 'Takes part in shared events']),
    grows: L('Репутация, Психология', 'Reputation, Psychology') },
  { key: 'media', name: 'Media', title: L('Мир историй', 'World of stories'), status: L('Идея', 'Idea'), live: 0, pos: [11.5, -15],
    text: L('Планета-сияние из живых лент. Здесь путь жителей превращается в истории.', 'An aurora planet of living ribbons. Here the path of residents turns into stories.'),
    does: L(['Смотрит истории и ролики AYRA', 'Рассказывает о своём пути', 'Собирает хронику персонажа'], ['Watches AYRA stories and videos', 'Tells about their own path', 'Collects the chronicle of the character']),
    grows: L('Психология, Репутация', 'Psychology, Reputation') },
  { key: 'home', name: L('Твой мир', 'Your world'), title: L('Личная планета', 'Personal planet'), status: L('Идея', 'Idea'), live: 0, pos: [3, 11.5],
    text: L('Сначала это пустой камень. Каждый уровень в AYRA Trading выращивает на нём ещё один кристалл.', 'It starts as bare rock. Every level in AYRA Trading grows one more crystal on it.'),
    does: L(['Видит весь свой прогресс как место', 'Хранит трофеи и достижения', 'Принимает гостей'], ['Sees all their progress as a place', 'Keeps trophies and achievements', 'Welcomes guests']),
    grows: L('Всё, что ты делаешь в AYRA', 'Everything you do in AYRA') },
];

export const STATS = L(['Дисциплина', 'Торговля', 'Разум', 'Фокус', 'Психология', 'Знания', 'Выносливость', 'Сила'], ['Discipline', 'Trading', 'Intelligence', 'Focus', 'Psychology', 'Knowledge', 'Endurance', 'Strength']);
export const titleFor = l => l >= 10 ? L('Легенда', 'Legend') : l >= 5 ? L('Стратег', 'Strategist') : l >= 3 ? L('Дисциплинированный', 'Disciplined') : L('Новичок пути', 'Path Novice');
export const xpNext = l => 80 + l * 40; // формула из lib/game.ts
