// Тексты и данные Вселенной (RU / EN). Роли сотрудников — из GLOBAL_EMPLOYEE_REGISTRY, статусы — из docs/ayra.
export const EN = new URLSearchParams(location.search).get('lang') === 'en';
export const L = (ru, en) => (EN ? en : ru);

export const AGENTS = [
  { id: 'AYRA-000', name: 'Core', role: L('Главный ИИ и архитектор', 'Chief AI and architect'), tone: '#EDE6FF', at: [-0.42, 0.52],
    text: L('Держит общий замысел AYRA и распределяет задачи между остальными.', 'Holds the overall design of AYRA and hands out the tasks.') },
  { id: 'AYRA-001', name: 'Coding', role: L('Заместитель и технический директор', 'Deputy and technical director'), tone: '#A38AE6', at: [0.55, 0.36],
    text: L('Пишет код Вселенной и готовит изменения. Объединяет их только владелец.', 'Writes the code of the Universe and prepares changes. Only the owner merges them.') },
  { id: 'AYRA-002', name: 'Operations', role: L('Директор операций', 'Director of operations'), tone: '#6E47D6', at: [-1.02, 0.08],
    text: L('Следит, чтобы все системы были связаны и работали по порядку.', 'Keeps every system connected and running in order.') },
  { id: 'AYRA-003', name: 'Claude', role: L('Развитие агентов и аудит', 'Agent development and audit'), tone: '#CDBBFF', at: [1.08, -0.04],
    text: L('Развивает команду агентов, проверяет технику и безопасность. Облик Вселенной собирает он.', 'Develops the team of agents, checks the engineering and security. Builds the look of the Universe.') },
  { id: 'AYRA-004', name: 'Gemini', role: L('Исследования и контроль качества', 'Research and quality control'), tone: '#8B7BFF', at: [-0.55, -0.44],
    text: L('Исследует, хранит знания и независимо проверяет работу остальных.', 'Researches, keeps the knowledge and checks the others independently.') },
  { id: 'AYRA-005', name: 'Assistant', role: L('Ассистент', 'Assistant'), tone: '#8A5BEF', at: [0.48, -0.55],
    text: L('Сейчас помогает владельцу. Во Вселенной станет личным проводником каждого жителя, со своим обликом.', 'Helps the owner today. In the Universe it will guide every resident, with a look of its own.') },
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
