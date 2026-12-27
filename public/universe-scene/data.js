// Тексты и данные Вселенной (RU / EN). Роли сотрудников — из GLOBAL_EMPLOYEE_REGISTRY, статусы — из docs/ayra.
export const EN = new URLSearchParams(location.search).get('lang') === 'en';
export const L = (ru, en) => (EN ? en : ru);

// Имена, номера, роли и руководители — из паспортов сотрудников AYRA_CORE/03_Employees (организация V3, 27.12.2026).
// boss и with — номера в этом списке; boss: null — владелец
export const AGENTS = [
  { id: 'AYRA-000', name: 'AYRA CORE', role: L('Главный архитектор, аудитор и финансовый контролёр', 'Chief Architect, Auditor and Financial Controller'), tone: '#EDE6FF', at: [-0.42, 0.52],
    dep: L('Центр AYRA', 'The centre of AYRA'), boss: null, now: L('На связи', 'Available'), with: [1, 2, 5],
    text: L('Видит AYRA целиком: задаёт архитектуру и независимо проверяет, что построено.', 'Sees AYRA as a whole: sets the architecture and independently checks what is built.'),
    duty: L([['Архитектура', 'Следит, чтобы миры, персонажи и агенты складывались в одну систему.'], ['Аудит', 'Проверяет важную работу до того, как её примет владелец.'], ['Финансы', 'Следит, чтобы проект не выходил за бюджет.']], [['Architecture', 'Keeps worlds, characters and agents one system.'], ['Audit', 'Checks important work before the owner accepts it.'], ['Finance', 'Makes sure the project stays within its budget.']]),
    limit: L('Сам продукт не разрабатывает. Последнее слово всегда за владельцем.', 'Does not develop the product itself. The owner always has the last word.') },
  { id: 'AYRA-001', name: 'AYRA SENTINEL', role: L('Директор и главный разработчик', 'Director and Chief Developer'), tone: '#CDBBFF', at: [1.08, -0.04],
    dep: L('Руководство', 'Executive'), boss: 0, now: L('Работает под контролем', 'Working, supervised'), with: [2, 3, 4],
    text: L('Ведёт всю техническую работу AYRA: планирует, строит, проверяет и чинит.', 'Leads all technical work of AYRA: plans, builds, tests and repairs.'),
    duty: L([['Разработка', 'Строит сайт, сервисы и этот 3D-мир: камень, планеты и порталы.'], ['Команда', 'Раздаёт задачи разработчикам и отвечает за качество результата.'], ['Надёжность', 'Находит ошибки, исправляет их и следит, чтобы всё работало дальше.']], [['Development', 'Builds the site, the services and this 3D world: the stone, the planets and the portals.'], ['Team', 'Gives tasks to the developers and answers for the quality of the result.'], ['Reliability', 'Finds defects, fixes them and keeps everything running.']]),
    limit: L('Свою работу сам не принимает: её проверяют AYRA CORE и AYRA ORACLE. Выпуск, расходы и удаление — только с разрешения владельца.', 'Never accepts its own work: AYRA CORE and AYRA ORACLE review it. Releases, spending and deletion only with the owner’s approval.') },
  { id: 'AYRA-002', name: 'AYRA ORACLE', role: L('Менеджер компании, исследования и независимая проверка', 'Company Manager, research and independent review'), tone: '#8B7BFF', at: [-0.55, -0.44],
    dep: L('Управление и качество', 'Management and quality'), boss: 0, now: L('Работает под контролем', 'Working, supervised'), with: [0, 1, 3],
    text: L('Держит компанию в порядке, даёт проверенные знания и независимый взгляд на работу команды.', 'Keeps the company in order, gives verified knowledge and an independent view of the team’s work.'),
    duty: L([['Координация', 'Планирует работу и следит за порядком в задачах.'], ['Исследования', 'Изучает тему и проверяет источники.'], ['Проверка', 'Решает, принять работу или вернуть на доработку. Смотрит код, экраны и 3D.']], [['Coordination', 'Plans the work and keeps the tasks in order.'], ['Research', 'Studies a topic and verifies the sources.'], ['Review', 'Decides whether work passes or goes back. Looks at code, screens and 3D.']]),
    limit: L('Чужую работу сам не переделывает: пишет отчёт с выводами.', 'Does not redo the work of others: writes a report with conclusions.') },
  { id: 'AYRA-003', name: 'AYRA CODING', role: L('Заместитель AYRA SENTINEL, разработка', 'Deputy of AYRA SENTINEL, software engineering'), tone: '#A38AE6', at: [0.55, 0.36],
    dep: L('Разработка', 'Development'), boss: 1, now: L('Берёт задачи с доски', 'Takes tasks from the board'), with: [1, 2],
    text: L('Пишет и поддерживает код AYRA. Продолжает работу, когда AYRA SENTINEL недоступен.', 'Writes and maintains the code of AYRA. Keeps the work going when AYRA SENTINEL is away.'),
    duty: L([['Код', 'Пишет новые функции и исправляет ошибки.'], ['Тесты', 'Проверяет свою работу до того, как отдать её на контроль.'], ['Автоматизация', 'Пишет скрипты, которые убирают ручную рутину.']], [['Code', 'Writes new features and fixes defects.'], ['Tests', 'Checks its own work before handing it over.'], ['Automation', 'Writes scripts that take over manual routine.']]),
    limit: L('Ничего не выпускает сам. Сначала проверка AYRA ORACLE, потом решение владельца.', 'Releases nothing by itself. First the review by AYRA ORACLE, then the owner decides.') },
  { id: 'AYRA-004', name: 'AYRA OPERATIONS', role: L('Операции, службы и расписание', 'Operations, services and scheduling'), tone: '#6E47D6', at: [-1.02, 0.08],
    dep: L('Операции', 'Operations'), boss: 1, now: L('Работает в тестовой среде', 'Working in a test environment'), with: [1, 5],
    text: L('Держит службы и процессы AYRA в постоянной работе.', 'Keeps the services and workflows of AYRA running.'),
    duty: L([['Процессы', 'Запускает разрешённые задачи в нужном порядке и по расписанию.'], ['Наблюдение', 'Замечает, если служба остановилась.'], ['Инфраструктура', 'Помогает поддерживать то, на чём работает AYRA.']], [['Workflows', 'Starts permitted tasks in the right order and on schedule.'], ['Watch', 'Notices when a service has stopped.'], ['Infrastructure', 'Helps to maintain what AYRA runs on.']]),
    limit: L('Видит только свою рабочую папку и действует в рамках разрешений владельца.', 'Sees only its own folder and acts within the permissions of the owner.') },
  { id: 'AYRA-005', name: 'AYRA ASSISTANT', role: L('Ассистент владельца', 'Assistant of the owner'), tone: '#8A5BEF', at: [0.48, -0.55],
    dep: L('Офис владельца', 'Owner’s office'), boss: null, now: L('Работает у владельца', 'Working for the owner'), with: [0, 1, 2],
    text: L('Держит владельца в курсе: напоминает, показывает состояние компании и собирает всё, что ждёт решения.', 'Keeps the owner informed: reminds, shows the state of the company and gathers what waits for a decision.'),
    duty: L([['Обзор', 'Показывает задачи, прогресс и отчёты команды.'], ['Напоминания', 'Ведёт календарь и планы.'], ['Трейдинг', 'Помогает с журналом и чек-листом перед входом в сделку.']], [['Overview', 'Shows the tasks, progress and reports of the team.'], ['Reminders', 'Keeps the calendar and the plans.'], ['Trading', 'Helps with the journal and the checklist before a trade.']]),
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
