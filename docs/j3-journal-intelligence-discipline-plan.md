# J3 — Journal Intelligence & Discipline Integration

## Обновление J3-B — 3 декабря 2026

На базе `c1d449f2bc01b30f2efd682893af2f4c214af2a6` (J3-A merged) реализован ограниченный read-only adapter и Plan vs Actual в существующем Reports → Process. Evidence 1.1, сохранённый Process Score и финансовые проекции переиспользованы. [Аудит, контракт, проверки и ограничения J3-B](j3b-plan-actual-process-implementation.md). J3-C и любые новые оценки/награды не реализуются. Ниже сохраняется исходный исторический план.

Статус: **исходный архитектурный план; ограниченный Evidence Foundation J3-A реализуется отдельно. J3-B/J3-C не начаты**.
Дата: 2 декабря 2026. Проверенная база main: `ccda0edbd7b995256411843e28ddad901d3a60f7` (PERF-05). Reports: `30a58435cd60946ef2834f3cddfd33efaf7023d1`, Draft PR #251.

Документ был подготовлен отдельно от Reports PR и публикуется в ветке J3-A. Production, SQL, RLS, Auth, облачная синхронизация и экономика не изменялись. Аудит использует исходный код и синтетические локальные проверки; production DB не читалась. Это не сертификат безопасности всех возможных сценариев.

## Обновление после PERF-06 — J3-A

Актуальная база: f70a105325cf3a078e7ea8a4ac7aa878dd6183ac, merge #254. Reports #251 уже merged (a31acbef65df758c8c3db6ef298ff04864196325). PERF-04 lazy editor/Auth, PERF-05 timezone и PERF-06 Market lazy/reconnect сохраняются.

Проверка main показала, что планирование, revisions/locks/drafts, executionEvidence, financial projections и большая часть plan-facts уже реализованы. Их повторной реализации нет. Узкий J3-A уточняет методологию фактов 1.1: typed coverage units/reasons, asOf/opened basis, релевантное provenance, строгие временные границы и unknown для отсутствующих оценок. Полный readiness/owner-generation adapter, новые представления Reports/Profile/Identity, исторические snapshots и любая экономика остаются последующими этапами после отдельного согласования.

[Контракт, найденные пробелы, тесты и ограничения J3-A](j3a-evidence-foundation-implementation.md). Текст ниже сохраняет исходный аудит и предложенную последовательность; публикация документа не означает разрешение J3-B/J3-C.

## 1. Рекомендация

J3 следует расширять **существующий слой `plan-facts`**, а не создавать вторую систему дисциплины. Сначала согласовать контекст выборки и доказательность, затем подключить Reports/Profile. Исторический контроль риска без сохранённой до входа версии плана остаётся Unknown. Новый сводный Discipline Score, формулы XP/Coins и server producers в первый этап не входят.

Нужно различать три самостоятельные вещи:

1. Дисциплина исполнения: наблюдения о плане, сделках и ручной оценке, с покрытием и происхождением.
2. Игровая характеристика Discipline: текущая функция игрового прогресса, не процент соблюдения торгового плана.
3. Trading Identity: описание подтверждённых/записанных действий и особенностей практики, не рейтинг прибыльности и не новое основание награды.

**Подтверждённых P0-инцидентов потери данных/утечки этот аудит не выявил.** P0 ниже — обязательные архитектурные gates перед выпуском J3; P1 — выявленные семантические проблемы/основные интеграции; P2 — следующие возможности. Отсутствие найденного P0 не доказывает отсутствие любых дефектов.

## 2. Что уже есть и что переиспользовать

| Область | Источник / функции | Текущая роль и границы |
|---|---|---|
| Trade / Plan / Week / Note | [`types.ts`](../lib/journal/types.ts) | Journal schema 6; записи с updatedAt/tombstone. Plan общий для торговых счетов внутри пространства владельца |
| Подтверждённые локальные записи | [`repository.ts`](../lib/journal/repository.ts): `stampFirstSave`, `saveTradingPlan`, `saveWeekPlan`, `saveTrade`, `importTrades` | JSON `ayra_journal_v1` через AppStorage; сохранение/readback, UUID planRevision, firstSavedAt и reviewedAt без придумывания прошлых событий |
| Daily/Weekly editor | [`TradingPlanTab.tsx`](../components/journal/TradingPlanTab.tsx): `TradingPlanEditor`, `savePlanAndCheck` | UI, копирование, review, recovery; отдельная генерация редактора по owner scope. Reward hooks находятся в write path, не должны попадать в read model |
| Надёжная запись Plan | [`plan-persistence.ts`](../lib/journal/plan-persistence.ts): `ReliablePlanQueue`, `withPlanLock`, `mergePlan` | IDB draft до confirmed save, Web Lock, трёхсторонний merge, conflict. Массивы атомарны, несовместимые изменения требуют решения пользователя |
| Drafts / backup | [`plan-drafts.ts`](../lib/storage/plan-drafts.ts), [`plan-backup.ts`](../lib/journal/plan-backup.ts) | IDB — несохранённое намерение, не второй Journal. Restore additive, не оживляет tombstone/не запускает награды |
| Cloud | [`records.ts`](../lib/journal/cloud/records.ts), [`sync-engine.ts`](../lib/journal/cloud/sync-engine.ts), [`cloud-repository.ts`](../lib/journal/cloud/cloud-repository.ts) | Day/week/trades/notes/settings, outbox, версии и конфликты; engine привязан к user и проверяет активность до/после async шагов |
| Дневные факты | [`plan-facts.ts`](../lib/journal/plan-facts.ts): `planDayFactsV1`, `planPeriodFacts`, `weekPlanFacts` | Методология 1.0, source IDs/versions, owner/account scope, timezone, asOf, coverage, evidence/reason. Открытия, а не финансовые закрытия |
| Исполнение | [`dashboard.ts`](../lib/journal/dashboard.ts): `executionEvidence` | Только явные passed/failed; NA/пустые не успех и не провал. Среднее сохранённых score; известный 0 сохраняется |
| Process Score | [`process-score.ts`](../lib/journal/process-score.ts), [`score-review.ts`](../lib/journal/score-review.ts), AddTradeModal | Сохранённый snapshot/formulaVersion; защита исторической оценки через `canReviewScore`. Не objective risk proof |
| Финансы | [`dashboard-finance.ts`](../lib/journal/dashboard-finance.ts), [`reports.ts`](../lib/journal/reports.ts) | Переиспользовать как есть: net P&L, R/%, coverage, сопоставимость валют, PF/Unknown. Комиссии повторно не вычитать |
| Представления Plan | [`PlanProgress.tsx`](../components/journal/PlanProgress.tsx), PlanFactsCard, PlanZone | Общая read-only проекция в Plan, Dashboard, Profile Overview/Stats; без producers и новых наград |
| Reports | [`ReportsTab.tsx`](../components/journal/ReportsTab.tsx), `reportSummary`, `reportBacktests` | Восемь разделов, единая финансовая выборка. Process использует trade evidence; plans/weekPlans напрямую здесь не потребляются |
| Profile | [`StatsTab.tsx`](../components/profile/StatsTab.tsx), [`stats.ts`](../lib/stats.ts) | PlanProgress + старый calculateJournalStats + отдельный calculateStats для RPG. Это разные методологии |
| Identity / achievements | [`identity-evidence.ts`](../lib/journal/identity-evidence.ts) | Read-only achievement views; `planActionEvidence` со стабильным owner/date/action ID и `rewardEligible:false`. Producer не реализован |
| Backtests | [`backtest.ts`](../lib/journal/backtest.ts): `readBacktest`, `validateBacktest`, `backtestFingerprint` | Структурированные результаты Notes, aggregate setups/wins/losses/BE/optional average R; не список broker fills |
| Время | [`day-key.ts`](../lib/day-key.ts), [`timezones.ts`](../lib/timezones.ts), profile timezone | IANA хранится как ID; labels локализованы. PERF-05 не меняет календарную семантику и не создаёт историческую zone snapshot |
| Награды / Chronicle | [`game.ts`](../lib/game.ts), [`game-context.tsx`](../lib/game-context.tsx), economy-mode, server achievements | Старые predicates/authority guards; не вызываются из новой аналитики. Chronicle не является полным журналом версий Plan |

### Что изменилось после старого аудита J2.3

[`journal-plan-discipline-identity-audit.md`](journal-plan-discipline-identity-audit.md) — исторический аудит, не актуальный список неисправленного. J2.3 уже добавил planRevision, durable drafts/locks/conflicts, единые факты, explicit marker Review и отказ от фиктивных 100% без оценок. Это **переиспользуемые выполненные решения**, а не задачи на повторную реализацию. PERF-04/05 lazy editor, Auth/profile reads и локализация зон сохраняются.

## 3. Путь данных и authority

```mermaid
flowchart TD
  UI[Plan / Trade editor] --> D[Owner-scoped durable draft]
  D --> L[Plan lock + merge + confirmed local Journal]
  UI --> T[Trade repository / review stamp]
  L --> J[Journal Context: current owner snapshot]
  T --> J
  L --> O[Existing cloud outbox / conflicts]
  O --> C[Existing cloud tables]
  C --> J
  J --> X[Proposed shared evidence context]
  X --> P[Existing plan-facts]
  X --> E[Existing executionEvidence]
  X --> F[Unchanged finance projections]
  X --> B[Backtest Notes projection]
  P --> V[Plan / Reports / Profile / Identity views]
  E --> V
  F --> V
  B --> V
  UI --> G[Existing explicit action reward hooks]
  G --> A[Existing game / server authority / Chronicle]
```

Между чтением X/P/E/F/B/V и G/A **не должно быть ребра**. Просмотр, фильтрация, drill-down, export, reload, повторный расчёт, cloud pull и импорт аналитических представлений не создают награды.

Слово `confirmed` в текущем PlanFact означает соответствие сохранённым данным AYRA. Оно **не доказывает** broker execution, истинность ручного ответа или серверное происхождение client timestamp. Cloud ACK — подтверждение переноса, не верификация торгового решения.

## 4. Матрица имеющихся данных и отсутствующих связей

| Данные | Уже собираются / используются | Допустимая связь в J3 | Что не доказано |
|---|---|---|---|
| Daily date, firstSavedAt, createdAt, planRevision | Editor/repository → Plan facts, Quests | Есть ли записанный plan до первого recorded open | Полное содержание плана в тот момент; createdAt draft не заменяет firstSavedAt |
| Bias instrument/direction/note | Plan/Today/coverage | Покрытие заявленных инструментов фактическими открытиями | Правильность направления рынка, качество решения, соблюдение стратегии |
| Levels price/label, Events time/text | Plan, counts sections | Наличие заполненных полей / переход к оригиналу | Достижение POI, обработка новости, торговый сигнал |
| maxTrades, maxRiskPerTrade, maxDailyLoss | Plan, AddTrade defaults/current comparisons | Current-plan сравнение числа recorded opens, с подписью scope | Исторический cap и фактический риск без pre-entry версии/сопоставимой базы |
| Checklist IDs/key/text/done | Plan/Today | Ручное выполнение, done/total, явное покрытие | Объективная подготовка; 0/0 не 100% |
| prepConfirmedAt | Plan/quests/facts | Ручное подтверждение актуальности в profile-day | Внешняя верификация анализа |
| Review completedAt | Plan, facts, existing achievements | Записано нажатие Complete | Качество review и соблюдение плана |
| followedPlan + followedPlanConfirmedAt | Plan facts | Явная самооценка отдельно от Complete | Default/legacy yes не является ответом |
| Review rating/emotions/worked/improve/lesson | Plan; facts содержит 6 групп полноты | Полнота полей и частоты самоотчётов; ссылка на review | Качество текста, психологический диагноз, эффективность стратегии |
| Week goals/focus/summary | Weekly, weekPlanFacts | Наличие целей/итога, агрегация дневных фактов | Автоматическое достижение целей из наличия текста |
| Trade account/instrument/open/close/status/source/verification | Trades/Dashboard/Reports | Recorded activity и closed financial outcomes раздельно | Broker verification для manual/import; отсутствующий close timestamp |
| riskPercent/riskAmount/SL, account startBalance | Editor, finance, Process Score | Доступность полей/сохранённые значения | Начальный риск в деньгах из SL; текущий баланс не историческая база |
| strategyId/version, ruleChecks, score snapshot | Editor, Process/Reports/Profile | Оценённые правила, coverage, сохранённая оценка/версия | Восстановление удалённых старых правил из текущей strategy |
| mistakes/emotions/executionRating/reviewedAt | Trade, Profile, Reports, Quests | Частоты тегов и наличие review | Отсутствие тегов не доказывает отсутствие ошибок; import не доказывает новое review |
| NoTradeEntry reason/date/account/instrument | Journal/game; напрямую не в plan-facts/Reports | Отдельная ручная запись осознанного отказа | Отсутствие Trade само по себе не такое действие и не провал |
| Backtest Notes + conclusion/links | Academy/Notes/Reports/mission checks | Отдельная практика и её coverage, drill-down в Note | Live returns/equity, intraday дисциплина, точная версия стратегии или поштучные outcomes |
| Achievements/Chronicle/game counters | Profile/Character/game authority | Read-only статус/источник действия | Новая reward eligibility из аналитики; Chronicle не immutable Plan history |

## 5. Выявленные ограничения и риски с воспроизведением

Приоритеты относятся к J3. Ниже нет утверждения о production-инциденте, которого аудит не наблюдал.

| ID / приоритет | Доказательство в текущем коде / сценарий | Требуемое решение |
|---|---|---|
| A01 / P1 | `lib/stats.ts:389–409`, calculateJournalStats: `nowMs - tradeTime <= periodMs` без нижней границы, finite R fallback 0. Синтетический future open 2027 при asOf 2026 входит в period; единственный неизвестный R возвращает 0. Probes PASS подтверждает текущее ограничение | Отдельный Profile adapter с asOf/coverage/Unknown. Не менять финансовые функции Reports/Dashboard |
| A02 / P1 | `stats.ts:438+`: activity dates через `openedAt.split('T')[0]`, streak — локальные Date устройства. Profile NY/device Tokyo может группировать не так, как plan-facts/profile day | Общие day keys/context для новых Profile facts; activity streak не переименовывать в discipline streak |
| A03 / P1 | `StatsTab.tsx:380–383`: PlanProgress следует statsPeriod, journal block явно имеет постоянный 30d и соответствующую подпись. `calculateStats` отдельно использует weeklyQuestCount/other RPG counters | Явные scope/period labels; не выдавать блок 30d за выбранный период и RPG Discipline за trading compliance. Согласовать, должен ли journal block следовать фильтру |
| A04 / P1 | `ReportsTab.tsx:114,1088+`: Process получает trades/executionEvidence, plans/weekPlans не потребляются. PlanProgress уже есть в Plan/Profile/Dashboard | Добавить Plan vs Actual в существующий Process section через те же facts, без второго score/новой навигационной системы |
| A05 / P1 | `process-score.ts:43–78`: legacy risk component может дать 100 при наличии SL и отсутствии сопоставимой денежной базы. Probe подтверждает; plan-facts при этом корректно оставляет riskCompliance Unknown | Сохранённый score показывать как историческую оценку. Не использовать его компонент как objective risk compliance и не пересчитывать прошлое |
| A06 / P1 | `plan-facts.ts:60–66`: maxTrades сравнивается с выбранными account rows. Два открытия разных broker accounts при cap=1 → all exceeded, выбранный один → within. Это current-scope comparison, а не глобальный shared cap compliance | Явное comparison scope; отдельный owner-wide count для ответа о shared cap, если владелец утвердит. Не называть filtered within доказательством полного соблюдения |
| A07 / P1 | `PlanProgress.tsx:14–16`: чтение plans/trades без ready/cloudSettled gate; новый раздел без gate рискует показывать начальные нули до загрузки или на переходе owner | Shared selector обязан получать readiness/owner generation, distinct loading/partial/pending/conflict, не успешный ноль |
| A08 / P1 | `game.ts:1080+`: legacy Plan XP сравнивает createdAt; `plan-facts.ts:38+` — firstSavedAt. `game.ts:832+` firstReview определяется Complete, не полнотой полей | Сохранить старые награды и отдельные подписи; новую аналитику не подключать к старым reward hooks. Изменение eligibility — отдельное экономическое согласование |
| A09 / P2 | `identity-evidence.ts:18+`: planActionEvidence — read-only adapter; production consumer поиском не найден. IDs стабильны, rewardEligible=false; полноценного producer/ledger нет | Переиспользовать adapter для read-only Identity, не выдавать наличие функции за внедрённую синхронизацию событий |
| A10 / P2 | TradingPlan не хранит исторический timezone и список предшествующих версий. UUID planRevision — версия текущей записи, не event log. Смена timezone профиля меняет grouping фактических открытий | Сохранить date keys и показывать текущую зону пересчёта. Исторический режим только с явно согласованным prospective snapshot |
| A11 / P2 | `backtest.ts`, `types.ts:436+`: агрегаты Notes, нет account ownership торговли или strategyVersion; `reportBacktests` отклоняет account/session/direction/source/verification filters и требует весь research period внутри range | Явные независимые research filters, не переносить live account scope на Notes, не складывать live trades и setups |
| A12 / P2 | `plan-persistence.ts`, storage drafts и sync-engine защищают актуальные клиенты. Старый клиент без Web Lock, IDB failure или закрытие до durable commit не дают полных гарантий | Не обещать защиту произвольных старых вкладок; удержание draft/error и предложение reload. Новые derived caches не должны стать вторым хранилищем фактов |

### Подтверждение ограничений

6 локальных read-only probes на pure functions + 48 существующих unit-регрессий (`plan-facts`, `identity-evidence`, `plan-persistence`, `plan-backup`, `process-score`, `backtest`) — **54/54 PASS**. Audit-probes проверяют ограничение старого поведения, а не его исправление. Временный файл `work/j3-evidence-audit.test.ts`, лог `work/j3-evidence-audit.log`; они не включены в Reports PR.

Отдельно проверены: future Profile vs plan-facts exclusion; неизвестный R → 0 в legacy Profile; SL-only risk score vs Unknown historical compliance; null на пустых оценках и сохранённый score=0; shared cap/all-vs-selected account; owner-scoped action IDs без мутаций/наград. Отсутствие consumer и readiness gate установлено статическим чтением, не новым production-инцидентом.

## 6. Архитектурный контракт J3

### 6.1. Один контекст выборки

Предлагаемый адаптер (имя условное) `journal-evidence-context` получает **уже загруженный snapshot текущего владельца** из Journal Context. Не открывает второе cloud-подключение и не создаёт собственную очередь.

Обязательные поля контекста:

- ownerSpace (`guest` / `account:<userId>`) и generation/epoch текущего входа; одинаковый userId после A → B → A не означает ту же операцию;
- отдельный broker account selection (`all` / stable account IDs), active/deleted account policy;
- calendar `from/to`, profile IANA timezone, фиксированный `asOf`, basis `opened`/`closed`/`research-period`;
- readiness и состояние источника: loading, local, pending, cloud-confirmed, partial/error, conflict;
- methodology version, source IDs/versions и invalidation fingerprint. Включать tombstones, изменение исходных полей/профиля/фильтра, а не полагаться только на время или длину массива.

Перевод RU/EN и UTC offset — только presentation. ID зоны не заменяется переведённым названием и не выводится как debug text. Финансовый close-date и поведенческий open-date могут давать разные дневные числа — это допустимо при явной подписи; не исправлять финансовую методологию ради визуального равенства.

Для новых поведенческих периодов использовать calendar day keys. Существующий финансовый rolling-window contract Dashboard не менять в этом этапе. Решение об общей смене period semantics требует отдельного согласования и тестов.

### 6.2. Факты и отсутствие данных

Переиспользовать PlanFact: `value/evidence/reason/sourceIds/sourceVersions/scope/period/timezone/methodology/coverage`. Не создавать новый score. `confirmed` относится к записи, self_reported — к ответу человека; unknown и not_applicable самостоятельны.

| Метрика для J3 | Определение / знаменатель | Пустые и неполные данные |
|---|---|---|
| Plan before first recorded open | firstSavedAt <= earliest valid openedAt в profile-day | Нет trade → N/A; legacy без firstSavedAt → Unknown; не pre-entry content proof |
| Checklist progress | done / существующие валидные пункты | 0 пунктов → «нет чек-листа», не 100%; manual |
| Assessed rule adherence | passed / (passed + failed) из executionEvidence | NA/unanswered не знаменатель; 0 assessed → Unknown; показывать assessed/available coverage |
| Saved Process Score | Существующая средняя только finite сохранённых 0…100 | Рядом rated/eligible trades; не заменять 0 на отсутствие и не заполнять пустые 100 |
| Current cap comparison | Число recorded opens vs текущий shared maxTrades | Подпись «текущий план», выбранный scope; maxTrades=0 валиден; без лимита Unknown |
| Historical risk/cap compliance | Только если есть сопоставимые данные и версия до входа | В текущей модели остаётся Unknown; ни P&L, ни наличие SL не заменяют доказательство |
| Declared instrument coverage | Число уникальных фактических symbols, имеющих выбранный Bias | Только instrument coverage; не процент верных направлений |
| Review | Complete, полнота 6 групп, explicit followedPlan отдельно | Complete ≠ quality; default yes ≠ явная самооценка |
| Recorded no-trade action | Сохранённый NoTradeEntry с reason | День без сделок не создаёт такое действие автоматически |
| Practice / Backtests | Valid Notes, setups, coverage, отдельный период исследования | Не считать setups сделками Live; не строить достоверную equity по агрегатам |

Для месячной/недельной агрегации раскрывать числитель и знаменатель; не усреднять проценты дней с разными знаменателями без выбранной методологии. Новая составная формула Discipline Score **не предлагается как утверждённая**. Self-assessment не повышает objective compliance.

### 6.3. История и инвалидирование

- Старые планы/Trade/Notes читаются без записи и backfill. Отсутствующие firstSavedAt/reviewedAt/explicit marker не синтезируются из import/reload/createdAt.
- `processScoreSnapshot` и strategyVersion сохраняются; текущая strategy не переписывает исторические правила. Missing/archived references показываются как недоступная версия.
- Edit/delete/undo import/restore/cloud pull инвалидируют проекции по исходным записям; удаление источника пересчитывает отображение, но не отзывает и не начисляет награду.
- Смена timezone профиля не переносит сохранённые date-only планы/Weekly автоматически. Пересчитываемые факты явно относятся к текущей выбранной зоне; исторический immutable контекст сейчас отсутствует.
- Draft не включается в подтверждённые факты. Local saved не выдаётся за cloud ACK. Conflict сохраняет обе версии и видимый статус; график не выбирает «удобную» версию скрыто.
- Кэш по умолчанию только в памяти, очищается при owner generation. Persisted derived facts не нужны первому этапу; если понадобятся, это disposable cache с fingerprint, не источник истории.

### 6.4. Identity / Character / rewards

Сначала только read-only факты и существующие achievement views с source/status (`local`, `server`, `pending_review`, `legacy_accepted`). Не повышать локальный архив до server verified. Не менять Level/Power/Attributes на основании просмотра, пустых оценок или денежного результата.

`planActionEvidence` можно использовать для drill-down и объяснения источника. Его stable ID не заменяет idempotent server reward ledger. Сохранение Plan и Game остаётся разными операциями; J3 не обещает их общую атомарность. Новые event producer, Chronicle append, XP/Coins eligibility/caps — вне текущего разрешения.

## 7. План независимых этапов

Каждый этап — отдельный небольшой PR после одобрения архитектуры, без включения в #251. Независимость означает возможность проверить и откатить этап отдельно; явные зависимости сохраняются.

| Этап / приоритет | Зависимости | Конкретные задачи | Критерии приёмки |
|---|---|---|---|
| J3.0 / P0 — контракт | Одобрение владельца | Зафиксировать context, evidence, coverage, открытие/закрытие/research dates, shared Plan scope, режим исторических неизвестных | Fixtures пустых/legacy/partial/zero/mixed currency; одна таблица определений; никакого нового Score/reward rule |
| J3.1 / P0 — shared read adapter | J3.0 | Обернуть plan-facts/executionEvidence, owner epoch/readiness/status; invalidation на исходные revisions/tombstones/zone | A→B→Guest→A и A→B→A с delayed response; loading не 0; две вкладки/устройства/offline; ноль новых cloud writes от чтения |
| J3.2 / P1 — Reports Plan vs Actual | J3.1 | Расширить существующий Process section: timing, checklist, Review, assessed coverage, current shared cap; source drill-down в Plan/Trade | Одинаковый context даёт те же факты в Plan/Reports/Profile; пустое не успех; financial snapshots #246/#251 неизменны; RU/EN, пять ширин |
| J3.3 / P1 — Profile consistency | J3.1; решение о period block | Отдельный evidence adapter для Profile; исправить будущие записи/Unknown/zone streak на уровне presentation consumer; отделить RPG Discipline от trade discipline | 30d label или выбранный period — однозначно; R unknown не 0; score0 сохранён; calendar keys profile; история/XP/Coins не меняются |
| J3.4 / P1 — Trading Identity read view | J3.1; можно параллельно J3.2 | Переиспользовать identity-evidence, source/status и action IDs; показать практики/полноту без новой оценки навыков | Повторный просмотр/reload/filter/export не пишет Game/Chronicle/Inbox и не платит; legacy/server статусы не повышаются; account isolation |
| J3.5 / P2 — research/Backtest связь | J3.0; J3.1 для общего UI | Отдельный research scope, link Note→strategy/instrument; честные coverage/period labels и сравнение без объединения выборок | Нет Live → Backtest остаётся доступным; одинаковые Notes не превращаются в новые fills; Unknown R/отсутствующая версия не реконструируются |
| J3.6 / P2 — prospective historical evidence, проект | Решение владельца после J3.2 | Только технический проект pre-entry plan/risk/timezone/strategy snapshots и provenance/correction policy | No historical backfill, оценка cloud JSON size/совместимости/экспорта; отдельное разрешение любых schema/SQL изменений; не обещать существующую доказательность |

Рекомендуемый первый implementation scope: **J3.0 → J3.1 → J3.2**, затем J3.3/J3.4. J3.5 не блокирует Plan/Discipline. J3.6 и любые награды можно полностью отложить.

### Общий test gate каждого этапа

1. Pure facts: пустые массивы, known0/null/undefined, legacy schema, partial coverage, будущие/invalid даты, deleted/tombstone, zero maxTrades, отсутствующая strategy version.
2. Temporal: profile != device; UTC/Tbilisi/New York/London, spring gap/fall fold, midnight/week/month/year; asOf фиксирован. Нет фиксированных UTC offsets в арифметике.
3. Ownership: user A/B/Guest и broker accounts внутри каждого; multi-select, logout/login, delayed/stale/duplicate events, A→B→A, две вкладки и независимое устройство.
4. Persistence: confirmed vs draft, Web Lock conflict, cloud disabled, offline→online, failed write/ACK, reload/import/export/restore/undo. Старые записи и unknown fields не теряются.
5. Purity: снимки Journal/Game/Chronicle/награды до и после чтения; HTTP mutations отсутствуют. Разделить фоновые sync-вызовы существующего приложения и новые эффекты feature.
6. Finance: golden regression Dashboard/Reports; нет двойной комиссии, FX-смешения, fake capital или замены Unknown нулём.
7. UI: RU/EN ×360/390/768/1024/1440, keyboard/ARIA, pending/error/empty, без horizontal page overflow; локальные целевые unit/E2E, TS/lint/build и один полный CI на финальном HEAD.

## 8. Решения владельца до реализации

1. Утвердить J3.0–J3.2 как первый scope, без нового Discipline Score и без изменения экономики.
2. Подтвердить: дисциплина трейдинга и RPG Discipline — разные представления; их автоматическая конвертация отсутствует.
3. Выбрать поведение Profile journal block: оставить явно фиксированные 30d или связать с выбранным period. Не менять финансовый contract Dashboard/Reports попутно.
4. Для shared maxTrades: показывать owner-wide actual count наряду с filtered count либо оставить только явно маркированное current-filter comparison. Нельзя выдавать filtered within за глобальное соблюдение.
5. Подтвердить текущую profile timezone для пересчёта старых открытий и отсутствие автоматического переноса Plan date keys; prospective historical snapshots — отдельный этап.
6. Выбрать минимальное место Identity view в существующем Profile; не создавать новую верхнюю навигацию без отдельного UX-решения.
7. Решить позже, нужна ли полная историческая доказательность риска/плана. Для неё нужен отдельный контракт данных, а не более уверенная подпись текущего score.

Новая формула Discipline, изменение firstPlan/firstReview, серверные события, награды и SQL требуют **отдельного явного утверждения**. Просмотр аналитики остаётся без XP/Coins. После архитектурного ревью можно начинать только выбранный независимый этап.
