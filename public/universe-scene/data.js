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
    duty: L([['Разработка', 'Планирует работу и распределяет её между исполнителями.'], ['Качество', 'Проверяет сделанное командой и исправляет ошибки.'], ['Вселенная', 'Собирает этот 3D-мир: камень, город и платформы миров.']], [['Development', 'Plans the work and shares it out among the team.'], ['Quality', 'Checks what the team has made and fixes defects.'], ['Universe', 'Builds this 3D world: the stone, the city and the platforms of the worlds.']]),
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
  { key: 'trading', name: 'Trading', title: L('Мир рынка', 'World of the market'), status: L('Уже работает', 'Already works'), live: 1, enter: 1, pos: [-100, -10, 58], posTall: [-50, -50, 64], face: -.62,
    text: L('Планета рынка парит над биржей. Вокруг неё небоскрёбы-свечи поднимаются по тренду, а по орбите движется живой график.', 'The planet of the market floats above the exchange. Candle skyscrapers around it rise along the trend and a living chart moves along the orbit.'),
    does: L(['Ведёт журнал и разбирает сделки', 'Смотрит рынок и экономический календарь', 'Держит план, риск и дисциплину'], ['Keeps a journal and reviews trades', 'Follows the market and the economic calendar', 'Holds the plan, risk and discipline']),
    grows: L('Торговля, Дисциплина, Фокус', 'Trading, Discipline, Focus') },
  { key: 'academy', name: 'Academy', title: L('Мир знаний', 'World of knowledge'), status: L('Открыта частично', 'Partly open'), live: 1, pos: [-114, 16, -46], posTall: [-78, 34, -52], face: -0.95, eye: 17, far: 1.1,
    text: L('Библиотека знаний: огромная раскрытая книга, по сторонам веером стоят башни-тома. Из страниц поднимаются 77 тем, 12 уже горят. Шесть колец наверху — шесть направлений. Изученная тема зажжёт свой огонь.', 'The library of knowledge: a huge open book with towers standing like volumes in a fan. 77 topics rise from its pages and 12 already shine. The six rings above are six directions. A topic you study will light its fire.'),
    does: L(['Изучает темы и проходит практику', 'Тренирует решения на примерах', 'Видит карту своих знаний'], ['Studies topics and does the practice', 'Trains decisions on examples', 'Sees a map of what they know']),
    grows: L('Знания, Разум', 'Knowledge, Intelligence') },
  { key: 'community', name: 'Community', title: L('Мир людей', 'World of people'), status: L('В плане', 'Planned'), live: 0, pos: [118, 6, -48], posTall: [82, 14, -50], face: 0.95, eye: 12, far: 1,
    text: L('Девять павильонов гильдий соединены мостами и склоняются к общей площади. Шар над площадью — это люди: каждая точка — человек, каждая линия — разговор.', 'Nine guild pavilions joined by bridges lean towards a shared square. The sphere above the square is people: every dot is a person, every line is a conversation.'),
    does: L(['Публикует идеи и подписывается на других', 'Вступает в гильдию или создаёт свою', 'Участвует в общих событиях'], ['Posts ideas and follows others', 'Joins a guild or starts one', 'Takes part in shared events']),
    grows: L('Репутация, Психология', 'Reputation, Psychology') },
  { key: 'media', name: 'Media', title: L('Мир историй', 'World of stories'), status: L('Идея', 'Idea'), live: 0, pos: [140, 57, -88], posTall: [16, 88, -96], face: -.26, eye: 11, far: 1,
    text: L('Портал историй: огромное кольцо-экран и террасы для зрителей. Лента кадров вьётся вокруг платформы, и на каждом кадре своя история жителя.', 'The portal of stories: a huge ring screen and terraces for viewers. A ribbon of frames winds around the platform and every frame holds a story of a resident.'),
    does: L(['Смотрит истории и ролики AYRA', 'Рассказывает о своём пути', 'Собирает хронику персонажа'], ['Watches AYRA stories and videos', 'Tells about their own path', 'Collects the chronicle of the character']),
    grows: L('Психология, Репутация', 'Psychology, Reputation') },
  { key: 'home', name: L('Твой мир', 'Your world'), title: L('Личный дом', 'Personal home'), status: L('Идея', 'Idea'), live: 0, pos: [104, -14, 50], posTall: [56, -66, 50], face: .66, eye: 7, far: 0.86,
    text: L('Вилла у воды и дерево под стеклянным куполом. Каждый уровень в AYRA Trading выращивает на дереве ещё один кристалл.', 'A villa by the water and a tree under a glass dome. Every level in AYRA Trading grows one more crystal on the tree.'),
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
