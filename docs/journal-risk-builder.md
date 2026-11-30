# J2.2-B — Risk Management Builder

> Исторический документ #242. Builder отключён в пользовательском Journal по решению владельца.
> Текущий интерфейс и правила сохранения: [простой Daily Risk Management](journal-risk-simplification.md).
> Данные SQL 0025/IndexedDB сохранены; этот документ не является инструкцией включить Builder.

## Аудит и границы

Основа: main `595ff8f64eaab9eadd15ddcc2e8aadc0075aed49` после #241. Один интегрированный Draft PR, без production действий. Q4.7/PERF/Auth/Prop/Process Score не изменяются.

- TradingPlan keyed только date, с shared limits/checklist; Account, Trade и Strategy имеют стабильные ID; strategy snapshots уже обеспечивают исторический Process Score.
- RiskPercent и riskAmount — отдельные сохранённые поля; realized R не planned RR; PnL net, комиссию повторно не вычитать. Исторического per-trade capital snapshot / broker exposure нет.
- Trade.status=open — запись журнала, а не подтверждённая позиция брокера. Настоящий live equity/exposure не выводится.
- Journal cloud: per-record outbox/base/conflicts; исключение journal_settings — timestamp LWW и sanitizePreferences. Старые клиенты могут убрать новые поля из settings. Поэтому risk bundle не встраивается в эту строку, стратегии/заметки и старую cloud-модель не подменяют risk storage.
- Отдельная локальная IndexedDB account/Guest; атомарные revision/CAS, append-only версии, назначения и результаты. Старые клиенты эту базу не меняют. Экспорт/импорт отдельного bundle сохраняет весь контекст; Guest не переносится автоматически.
- Опциональный отдельный облачный CAS-контракт: собственные таблицы/RPC с auth.uid/cloud_sync, проверкой ревизии и operationId. SQL только review, не production. При отсутствующем RPC — Local only, не Cloud Saved. Обычный Journal без Builder не зависит от этих объектов и не вызывает risk RPC.

## Финансовые определения

Никаких default финансовых значений: пользователь задаёт каждое правило сам. Все проверки относятся к конкретному Account. Дубликаты trade ID, невалидные даты, NaN/Infinity и недостающие обязательные поля → insufficient, не passed.

- Per-trade/instrument cap: сохранённый riskPercent или riskAmount в валюте счёта. Не выводится процент из текущего/startBalance счёта.
- Daily/weekly planned-risk budget: сумма **начального запланированного риска** открытых за окно записей, не net PnL и не «оставшийся убыток». Без сопоставимой базы не суммируются проценты разного капитала.
- Open risk: сумма известных riskAmount открытых записей журнала; не обещается брокерский exposure. Если невозможно восстановить статус на выбранный момент — insufficient.
- Drawdown: только по подтверждённым закрытым net PnL и точным closedAt, closed-balance peak-to-trough; не live equity. Без полной цепочки — insufficient.
- Trade count: записи выбранного счёта по openedAt, day/week в IANA timezone; max допустим, превышение — violation.
- Stop-loss pause: только явно сохранённый outcome=sl и closedAt; loss не подменяется Stop Loss. Loss stop/streak: известный net PnL, ноль прерывает серию; неизвестный результат не пропускается молча.
- Planned RR: существующий plannedRR по введённым entry/SL/TP; результат хранит эти исходные уровни, не называется реализованным R или первоначальным историческим планом без snapshot.
- Sessions: сохранённая trade.session, не предполагаемая сессия по UTC. Weekdays: календарный день profile timezone. Недостающий session → insufficient.
- Manual strategy/disciplines/checklist/bias/emotional rules — явный self-report, без автоматического определения паттернов и без утверждения о доказанной подготовке до входа.
- Position/exposure без необходимых рыночных/contract данных доступны как insufficient с причиной, не нулём.

## Версии и назначения

UUID не зависит от названия. Сохранение изменения создаёт новую неизменяемую версию. Назначение счёту фиксирует конкретную версию и effectiveAt; изменение шаблона не меняет назначения других счетов. Архив не удаляет версии или назначения. Старые сделки без действовавшего назначения не получают выдуманную историю.

Результат проверки содержит версию, accountId/tradeId/day, timestamp, проверенные исходные значения и состояния; изменение текущих правил не переписывает receipt. Ручное подтверждение — новое событие с прежним receipt как родителем, не изменение исторического факта. Явное повторное вычисление не заменяет старый результат.

## Интеграции

Accounts → карточка → вложенная рабочая область Builder, без новой глобальной вкладки. Daily Plan/Review и компактная Dashboard summary читают личную систему отдельно от старых shared limits и Prop. Новые дневные ограничения хранятся по accountId/date в immutable day records; максимум можно только уменьшить, минимум RR — увеличить. Старые shared limits не используются engine Builder. Без назначений поведение старого Journal не меняется.

Add/Edit: компактный preview, нарушения не блокируют запись. Сохранённые результаты должны соответствовать подтверждённой записи; сбой risk storage не выдаётся за успешное сохранение правил и не должен создавать второй trade при Retry. Ручные проверки не влияют на Process Score, XP или Coins.

## Проверки перед первым push

Model/engine: финансовые границы, account/timezone/day/week, неполные поля, отсутствие двойного счёта/новой исторической оценки. Persistence: IDB CAS/reload/two tabs/space switches/storage failures/unknown contract, immutable history, экспорт/импорт. Cloud: CAS/idempotency/conflicts/offline/old clients/feature off/missing migration; изолированный PostgreSQL RLS/concurrency и fake-Supabase. UI RU/EN 360/390/1024/1440, полные критические сценарии Accounts→Plan→Trade→Review→version change→reload.

Изменённые UI consumers предварительно проверяются на устаревшие selectors в обоих E2E-наборах и unit; CI один запуск на финальном HEAD без polling. SQL, миграции production, merge/deploy и flags не выполняются.

## Доступные проверки и честные ограничения

| Правило | Основание проверки |
|---|---|
| Риск сделки / инструмента | Сохранённый riskPercent либо initial riskAmount; не текущий баланс |
| Дневной / недельный риск | Сумма initial riskAmount входов выбранного счёта по локальному дню / неделе с понедельника; не net loss |
| Просадка | Существующий расчёт maxDrawdownMoney по подтверждённым закрытиям net PnL, упорядоченным по closedAt; не equity |
| Открытый риск / позиции | Записанные в Journal сделки, открытые на момент входа; не состояние брокера |
| Экспозиция | Insufficient: нет contract/broker exposure данных |
| Количество входов | По openedAt, выбранному счёту и IANA timezone; кандидат учитывается один раз |
| Серия убытков / остановка | Отрицательный net PnL предыдущих закрытий; BE прерывает серию, неизвестный порядок не выдумывается |
| Минимальный RR | Существующий plannedRR из entry/SL/TP, не realized R |
| Сессии / дни / стратегия | Явно сохранённые session / openedAt / strategyId+version |
| Пауза после SL | Только явный outcome=sl; неизвестная причина отрицательного закрытия → insufficient |
| Checklist / Bias / Emotional / Custom | Pending до явного self-report; никакого автоматического распознавания |

Неизвестные суммы, даты, порядок одинаковых закрытий, NaN/Infinity не превращаются в ноль или compliance. Денежные вычисления не объединяют валюты разных счетов. Система с денежным лимитом, назначенная USD и EUR, использует этот лимит отдельно в валюте каждого счёта, без FX-конвертации. Для сравнения чисел допускается только погрешность бинарного представления (8 машинных epsilon), без изменения исходных сумм или добавления бизнес-допуска; небезопасные числовые величины дают insufficient.

## Сохранение сделки и проверки

JSON-хранилище Journal и новая IndexedDB не имеют общей транзакции. Поэтому перед сохранением сделки создаётся **локальный receipt intent**, который не считается проверкой и не отправляется в облако. После подтверждённого сохранения сделки проверяются ID счёта/сделки и совпадение всех зафиксированных входных полей. Затем одна IDB-транзакция добавляет immutable receipt и его cloud delta, удаляя intent.

Сбой risk storage не запрещает обычную запись сделки. Если receipt не удалось сохранить, редактор явно сообщает об этом, повторное сохранение самой сделки отключено, доступен отдельный Retry receipt. Подготовленный intent переживает reload и доступен в Daily Review; Retry разрешён только при совпадении фактической записи. Если IDB не позволила сохранить даже intent, редактор сохраняет предупреждение и возможность Retry, но закрытие/потеря вкладки может оставить сделку **без проверки** — приложение не заявляет обратное. Переписывать журнал ради атомарности двух независимых хранилищ не стали.

Повтор неизменённой сделки не создаёт новый результат и не сбрасывает ручные подтверждения. Изменение входных данных создаёт новое событие с parentId; прежнее сохраняется. Комментарий/психология, не участвующие в проверке, не фабрикуют новую оценку. Ручная коррекция тоже append-only, на актуальном leaf; stale parent отклоняется CAS. Snapshot включает версию, actual/limit/reason/evidence, выбранные поля сделки, копию day limits, timezone и SHA-256 источников расчёта. Это аудит записей пользователя на момент проверки, не доказательство состояния терминала в прошлом.

Реакции warn/record/review/confirm отражаются в preview и сохранённой проверке. Confirm запрашивает отдельное ознакомление с предупреждениями, сохраняемое в inputs; оно не делает нарушение соблюдением и не запрещает базовую запись сделки. Все ручные правила доступны для самоотчёта в Daily Review. Личные правила не меняют Process Score, XP, Coins или условия Prop.

## Локальное и облачное хранение

Прямой доступ к браузерному хранилищу находится в `lib/storage/journal-risk-store.ts`; доменная точка входа — `lib/journal/risk/store.ts`. Отдельная база `ayra-journal-risk-v1`, версия 1, store spaces, ключ guest либо account:UUID. Нет переноса Guest → Auth и нет изменений старой схемы Journal/Watchlist/Focus.

Каждое изменение применяет expected local revision внутри readwrite-транзакции. Saved on device показывается после oncomplete. Для аккаунтов изменения помещаются в долговечную очередь per-entity deltas, для Guest очередь облака не создаётся. Generation ticket защищает A → B → Guest → A, а не только равенство текущего ID. Запрос RPC привязан к захваченному access token; поздние ответы не применяются в новом пространстве. Повторы ограничены одним проходом по исходной длине очереди; потерянный ответ повторяется с тем же operationId.

SQL 0025 **не применён**. Пока его нет или cloud_sync=false, интерфейс сохраняет локальные правила, явно различая local / pending / unavailable / cloud-confirmed / conflict. В Trades без настроенного риска новые RPC не вызываются; открытие Builder/Plan при разрешённой синхронизации выполняет read для обнаружения cloud-настроек. Auto/manual следует существующим настройкам Journal; есть явная кнопка синхронизации. Счета/сделки должны сначала существовать в Journal cloud; dependency error не выдаётся за успешный upload.

Cloud CAS сериализован по user_id серверной блокировкой. Version/assignment/receipt/day immutable, system/catalog mutable только через expected server revision. Идемпотентность не зависит от клиентского времени. При конфликте обе версии сохраняются локально. «Принять облако» требует подтверждения и сохраняет прежний bundle в backups; его можно отдельно экспортировать. Автоматического слияния противоречащих изменений нет. Не следует удалять локальные данные при Pending/Conflict.

Серверная структура: private risk_internal.heads, objects, operations; public journal_risk_read / journal_risk_cas. Включён RLS, прямые schema/table grants для PUBLIC/anon/authenticated/service_role отсутствуют. Узкие SECURITY DEFINER RPC с пустым search_path проверяют auth.uid, cloud_sync и принадлежность Journal ссылок. Новые policies для существующих таблиц не создаются. Один объект до 256 KiB, существующий предел Journal; чтение первоначального набора пока целиком. Это ограничение для очень длинной истории: пагинация/compaction потребует отдельного ревью; история и receipts автоматически не удаляются.

## Экспорт, импорт и совместимость

Отдельная кнопка экспорта включает полный risk bundle, резервные копии и prepared intents. Каждую резервную копию можно экспортировать отдельно. Импорт основной истории — явное аддитивное объединение по стабильным ID; конфликтующие объекты, неизвестная версия или отсутствующие account/trade IDs отклоняются без перезаписи. Импорт не создаёт торговые счета/сделки и не меняет существующий Journal export/import. Неизвестные поля сохранённых контрактов сохраняются. Более новый schemaVersion открывается только как ошибка/read-only; исходная IndexedDB не сбрасывается.

SQL и прежние клиенты не удаляют строки риска; текущие Journal root/Cloud settings сохраняют старый формат. Старый клиент не читает отдельную базу и RPC. Вернувшись на старую версию приложения, нельзя считать новые risk receipts созданными для сделок, записанных там: функция там отсутствует. Резервный экспорт следует сохранить перед откатом клиента или очисткой браузера. Risk данные не входят автоматически в ранее существующий синхронный общий exportProfileDataJSON: для них предусмотрен явно подписанный отдельный экспорт. Очистка всего site storage удалит и локальные risk данные; это не серверная резервная копия.

Технические границы UI: название 160 символов, описание 1000; это ограничения ввода, не финансовые рекомендации или новые лимиты торговли. Новые системы пусты, числовые ограничения пользователь задаёт самостоятельно. Собственные шаблоны и копии поддерживаются, навязанных Conservative/Balanced процентов нет.

## SQL 0025: порядок отдельного применения владельцем

1. Без изменений production: сверить SHA файла review SQL с утверждённым PR, убедиться, что risk_internal и оба RPC ещё отсутствуют, номер 0025 не занят другой веткой. Проверить фактические auth.uid(), user_features, journal_accounts, journal_trades; наличие корректного cloud_sync, ID и tombstones. Не подставлять stub вместо production объектов.
2. Подготовить актуальный backup и подтвердить отдельное восстановление. Существование функции Backup не является доказательством восстановления.
3. Только после отдельного разрешения владельца: применить утверждённый BEGIN…COMMIT целиком. При ошибке ROLLBACK; не выполнять непроверенных исправлений production.
4. Read-only post-check: три таблицы с RLS, два definer RPC с пустым search_path; EXECUTE только authenticated; прямые права отсутствуют; исходные policies/grants/Journal rows не изменились. Число risk объектов сразу после DDL — 0. SQL не создаёт пользовательские данные.
5. Функциональный CAS/RLS можно проверять в изолированном восстановлении. Записи production — только по отдельному разрешению на контролируемый тестовый аккаунт. После установки облачный код может отправить ранее накопленную очередь пользователя при его следующем использовании/Sync; это следует учесть при rollout.

Read-only запросы для preflight/post-check:

```sql
SELECT to_regnamespace('risk_internal'), to_regprocedure('public.journal_risk_read()'),
       to_regprocedure('public.journal_risk_cas(bigint,uuid,jsonb)');
SELECT n.nspname,c.relname,c.relrowsecurity,c.relacl
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='risk_internal' AND c.relkind='r';
SELECT p.oid::regprocedure,p.prosecdef,p.proconfig,p.proacl
FROM pg_proc p WHERE p.oid IN
('public.journal_risk_read()'::regprocedure,'public.journal_risk_cas(bigint,uuid,jsonb)'::regprocedure);
SELECT count(*) FROM risk_internal.objects;
SELECT has_schema_privilege('authenticated','risk_internal','USAGE'),
 has_table_privilege('authenticated','risk_internal.objects','SELECT,INSERT,UPDATE,DELETE');
```

При проблеме отключить доступ к новым RPC утверждённым `0025_journal_personal_risk.down.sql` (отдельное разрешение на production SQL), остановить отправку/откатить клиент по отдельному разрешению. Down сохраняет все таблицы, версии, операции и историю: DROP/DELETE отсутствуют. До принятия решения экспортировать несинхронизированные устройства. Отзыв прав не отменяет уже выполненные транзакции и не заменяет полноценный rollback deployment.

## Аудит затронутых тестов

Проверены consumers Accounts, Add/Edit Trade, Daily Plan/Review, Dashboard и оба Journal Settings набора; прежние selectors, 8 фильтров, два режима таблицы, Copy previous plan, Process Score/Prop и финансовые assertions не изменены. Новые UI-блоки не появляются в старом сценарии без систем (кроме карточки входа в настройку на Accounts). Регрессия `journal.spec`, `journal-t6b`, `journal-navigation-trades-v2`, `journal-professional-trades`, `journal-daily-plan`, `add-trade-drawer`, `risk-toasts`, `achievement-unlock` — 68 PASS. Новый cloud contract проверяется отдельно от реального Supabase: production тестовых записей нет.

## Результаты локальной приёмки

- Полный unit-набор проекта: **1988 PASS, 1 SKIP**, 205 файлов. Локальный `work/**` исключён: это посторонние scratch/backup инструменты, не исходники проекта. Стандартный чистый CI запускает обычный `npx vitest run`.
- Новая доменная модель/storage/cloud/receipts: **39 PASS**. Аудиты i18n и запрета прямого browser storage: **19 PASS**.
- TypeScript, lint, production build: PASS. Lint сохраняет прежние предупреждения в нетронутых Login/DeviceDataCard/AttachmentManager/LightboxViewer/NoteModal.
- Mock-auth Journal regression: **68 PASS**. Текущие 12 сценариев Risk Builder также проверены, включая отдельный lifecycle библиотеки (шаблон, копия, архив, multi-account assignment, export/import).
- Fake-Supabase: **10 PASS** (новый риск + Journal settings/setup); финальные два новых cloud-сценария проверены ещё раз отдельно после корректировки кнопки подтверждения.
- PostgreSQL 16, контейнер без внешней сети: PASS. 12 параллельных первых CAS → один commit/11 conflicts; 12 одинаковых повторов → один operation. Проверены RLS/grants, anon, cloud off, own/foreign references, 256 KiB, immutability, rollback без удаления и отсутствие изменений существующих rows/policies/trigger.
- Полный GitHub CI запускается один раз при открытии Draft PR на конечном HEAD; результат на момент публикации нужно смотреть по ссылке run в PR. Никакого ожидания/polling CI внутри этой задачи.

Локальная диагностическая ошибка: одновременные mock/cloud запуски имели вложенные каталоги trace-артефактов; очистка mock каталога вызвала ENOENT при cloud teardown. Повтор выполнен последовательно с отдельным outputDir. Конфигурация CI уже выполняет наборы последовательно и не изменена в этом отношении. Assertions, timeout/retries старых тестов не ослаблены.

## Реальные скриншоты

Все данные синтетические; даты — фиксированный тестовый контекст, не production. RU/EN geometry проверена на 360/390/1024/1440. Скриншоты интерфейса, без генерации/подстановки изображений:

- [Accounts RU](screenshots/j22b-risk-builder/ru-accounts-1440.png) / [Accounts EN](screenshots/j22b-risk-builder/en-accounts-1440.png).
- [Новая система](screenshots/j22b-risk-builder/ru-new-system-1440.png), [категории](screenshots/j22b-risk-builder/ru-categories-1440.png), [лимит риска](screenshots/j22b-risk-builder/ru-risk-rule-1440.png), [своё ручное условие](screenshots/j22b-risk-builder/ru-manual-rule-1440.png).
- [Назначение версии](screenshots/j22b-risk-builder/ru-assignment-1440.png), [Daily Plan](screenshots/j22b-risk-builder/ru-daily-plan-1440.png), [Trade preview](screenshots/j22b-risk-builder/ru-trade-preview-1440.png), [Daily Review](screenshots/j22b-risk-builder/ru-daily-review-1440.png).
- [Desktop RU, редактирование/назначение](screenshots/j22b-risk-builder/ru-builder-1440.png) / [desktop EN](screenshots/j22b-risk-builder/en-builder-1440.png).
- [Mobile RU 390](screenshots/j22b-risk-builder/ru-builder-390.png) / [mobile EN 360](screenshots/j22b-risk-builder/en-builder-360.png).
- [Мастер RU 390](screenshots/j22b-risk-builder/ru-risk-rule-390.png) / [мастер EN 360](screenshots/j22b-risk-builder/en-risk-rule-360.png).

## Оставшиеся ограничения

Cloud требует отдельного применения review SQL владельцем; production не проверялся записями. Обновления не являются realtime-потоком: явный Sync / открытие конструктора / локальные изменения / восстановление сети запускают ограниченный обмен. Противоречащие изменения требуют явного выбора и резервной копии. Нет брокерской блокировки, equity/exposure monitoring, валютной конвертации или подтверждения ICT-паттернов. Старый текстовый план и его legacy limits остаются общими по date; новые дневные ограничения риска строго привязаны к accountId/date и не берутся из legacy limits. Prepared intents не объявляются подтверждёнными checks. При утрате всего локального site storage неподтверждённую очередь можно восстановить только из заранее сохранённого экспорта.

## Дополнение к ревью: Builder × Daily Plan

### Источник правил и границы старой модели

Аудит подтвердил дефект исходной интеграции: engine читал `plan.limits.maxRiskPerTrade/maxTrades` из общего date-keyed TradingPlan. Это не позволяло определить принадлежность ограничения конкретному счёту. Такая зависимость удалена. Основной источник постоянных правил — immutable RiskVersion, назначенная счёту через effective-dated RiskAssignment.

Новый блок Plan содержит один выбор счёта для дневных ограничений и Daily Review. Выбор сохраняется в URL `planAccount`, не меняя Journal preferences или облачную модель прежних настроек. Для каждого поддерживаемого правила рядом показаны база, дополнительный дневной ввод и эффективное значение. Нет выключателя базовой системы. «Настроить систему» открывает существующий вложенный Builder этого счёта.

Старые TradingPlan, WeeklyPlan, их limits, checklist, review и финансовые записи не мигрируются и не переписываются. При назначенной системе старые общий обзор/лимиты спрятаны в явно подписанные legacy-блоки; без системы прежний Plan продолжает работать и показывается ненавязчивое предложение настроить риск. Нельзя достоверно приписать старый общий лимит одному из счетов, поэтому он **не переносится автоматически** в новый account-scoped слой.

### Дневной контракт

В существующий отдельный RiskBundle добавлено необязательное `days`; старые bundles без поля читаются как прежде. Каждая RiskDay — append-only запись со стабильным UUID: accountId, date, timezone, currency, assignmentId, versionId, effectiveAt, sequence, overrides по ID исходных правил и необязательный copiedFrom. В ней нет копии независимого набора правил: база читается по versionId.

Используется прежняя IndexedDB version 1/store spaces, без destructive upgrade. Local revision/CAS, account/Guest keys, очередь compact deltas, scoped async tickets, conflict backup и экспорт/импорт охватывают days. Cloud object kind `day` добавлен в тот же review SQL 0025 и fake contract, а не в новую migration. Server day immutable, FK проверяет свой счёт/assignment/version; receipt с дневным snapshot должен ссылаться на точный сохранённый объект. Production SQL/RLS/grants не выполнялись и не менялись.

Для tradeRisk/dailyRisk/dailyTrades применяется меньший максимум; для minRR — больший минимум. Несовместимые единицы отклоняются. UI не позволяет сохранить ослабление, а engine дополнительно ограничивает значение базой. Пустой дневной ввод оставляет постоянное правило в силе. Новое сохранение создаёт новую запись, не заменяя старую. Деньги фиксируют валюту счёта; при смене валюты денежный override не переименовывается и даёт insufficient, а UI требует явной новой привязки.

**Ограничение:** aggregate daily planned risk поддерживается только в валюте счёта. Процентный дневной budget из примера нельзя достоверно получить суммой riskPercent разных входов без подтверждённой общей исторической базы капитала. Такие проценты не вычисляются и не конвертируются. Минимальный RR остаётся planned RR из цен; realized R не подставляется.

### История и проверка сделки

RiskDay фиксирует версию/назначение и календарный контекст. Engine выбирает систему, действовавшую **на время входа**, и только совместимую дневную запись того же account/assignment/version, уже вступившую в силу к этому входу. Более поздняя корректировка дня не применяется к более ранней сделке. При смене системы существующий план сохраняет ссылку на прежнюю версию; явная привязка к текущей системе сбрасывает дополнительные значения в новом черновике и действует только для последующих входов. Новые базовые правила невозможно отключить старой дневной записью.

Прошлые даты в дневном редакторе read-only; обычный текст старого плана по-прежнему можно редактировать. Неизменённая сделка сохраняет исходный receipt, даже если поменялись настройки или появились другие записи. Изменение её расчётных полей создаёт новую immutable проверку с историческим as-of контекстом, сохраняя прежнее событие. В receipt.inputs хранится точный дневной snapshot, а каждый check содержит systemLimit/dayLimit/dayId/limitSource. Одно исходное правило даёт один check: отдельные дубли «базовое нарушение + дневное нарушение» не создаются. Preview и Daily Review подписывают источник эффективного лимита. Prop и Process Score не изменяются.

### Копирование и ошибки

Прежняя кнопка «Копировать предыдущий план» сохраняет прежнюю date-based логику: копирует общие limits и структуру checklist без отметок, не переносит новые risk days. Для дополнительных ограничений предусмотрена отдельная подписанная кнопка с подтверждением: выбирает предыдущую дату только того же счёта, версии и валюты, подставляет overrides в черновик, не назначает новую базу и не пишет до Save. copiedFrom сохраняет происхождение; новые account/date/effectiveAt задаются заново. Общей атомарной транзакции между JSON-планом и IDB не имитируем.

Save подтверждается после IDB oncomplete. При stale local revision черновик сохраняется, показывается Conflict, доступно подтверждённое перечитывание. Смена account/date не подменяет идентификаторы незавершённого сохранения. Cloud подтверждается только после RPC; Offline/Pending/Unavailable не объявляются Cloud Saved. Открытие Plan при разрешённой синхронизации теперь выполняет безопасное чтение optional risk-контракта, чтобы второе устройство увидело назначенную систему автоматически; Guest/cloud_sync=false не создают cloud-записей.

### Проверки дополнения

- 75 целевых unit/audit PASS, включая 16 тестов дневной модели и 9 cloud-тестов: два счёта на одну дату, lower max / higher min, неправильные units/значения, валютная граница, effectiveAt, копирование, rebind, прошлые версии, export/cloud roundtrip, IDB reload/CAS и потерянный ответ.
- 57 целевых mock-auth E2E PASS: Daily/Weekly Plan и Copy previous day, Builder, новый day editor, trade receipt/source, профессиональная таблица/редактор, риск-предупреждения и достижения. Assertions старых E2E не ослаблены.
- TypeScript/lint/build PASS; остались только прежние lint warnings в нетронутых файлах.
- Изолированная PostgreSQL 16 PASS: immutable day, foreign-account/reference rejection, точный дневной snapshot в receipt, concurrent day CAS; прежние RLS/grants/Journal rows сохранены. Production не использовался.

Новые скриншоты дневной интеграции: [RU desktop](screenshots/j22b-risk-builder/ru-account-day-limits-1440.png), [EN desktop](screenshots/j22b-risk-builder/en-account-day-limits-1440.png), [RU 360](screenshots/j22b-risk-builder/ru-account-day-limits-360.png), [RU 390](screenshots/j22b-risk-builder/ru-account-day-limits-390.png), [EN 360](screenshots/j22b-risk-builder/en-account-day-limits-360.png), [EN 390](screenshots/j22b-risk-builder/en-account-day-limits-390.png).

- Финальный fake-Supabase набор: **12 PASS** — новый account/day sync на втором устройстве, сохранность базовой версии, conflict/offline/missing RPC, прежние Journal settings/setup и cloud flag off. Никаких production-записей.
