# J3-A — Evidence Foundation: implementation report

## База и восстановленный прогресс

Base: `f70a105325cf3a078e7ea8a4ac7aa878dd6183ac`, merge PR #254. Ветка: `codex/j3a-evidence-foundation`.

После остановки рабочая ветка оставалась Reports (`30a5843`), tracked production-изменений J3-A не было; создание ветки не успело выполниться. Архитектурный документ 37 772 байта сохранился (исходный SHA-256 `F3B2ED3AD2EFB699735739E2FDE82F1DD2E0B81ADBCB33C4A24F8A628F943309`). Перед переключением сохранена дополнительная локальная копия в `work/j3-architecture-before-perf06.md`. Старые диагностические файлы/скриншоты не удалялись.

`git fetch origin` подтвердил новый main; ветка J3-A создана непосредственно от него. PERF-04 Auth/lazy editor, PERF-05 timezone/Plan, Reports #251 и PERF-06 Market/retry/reconnect входят в base и не переписываются.

## Что уже существовало

- `planDayFactsV1`, `planPeriodFacts`, `weekPlanFacts`, `executionEvidence`, profile-day arithmetic.
- Journal v6, planRevision, firstSavedAt, explicit followedPlanConfirmedAt, trade reviewedAt; сохранение/locks/drafts/cloud conflict/изолированные пространства.
- Общие PlanProgress/PlanFactsCard/PlanZone и сохранённые Process Score snapshots.
- Финансовые проекции Reports/Dashboard и отдельные achievement/reward authority guards.

Повторной реализации этих механизмов нет. Архитектурный документ публикуется с историческим аудитом и отдельным обновлением после PERF-06.

## Доказанные пробелы и изменения

| Пробел в main | J3-A |
|---|---|
| Default coverage всех фактов — число сделок: plan-only firstSavedAt мог быть confirmed с coverage 0/0; неизвестный риск имел coverage как будто оценены все сделки | Явные `{assessed,total,unit}`: plans/trades/rules/items/sections/review_fields/comparisons. Unknown historical risk/cap: assessed=0 |
| Отсутствующий Review получал self_reported с null; отсутствие preparation — false/self_reported; будущий firstSavedAt оставался value | Нет записи/валидного marker → null/Unknown. Complete — только valid stored timestamp; явная самооценка — valid marker + допустимое enum |
| Причина `malformed_plan_sections` возвращалась даже для корректных секций | reason=null для корректных полей; typed union сохраняет явные причины отсутствия/неприменимости/частичных данных |
| Checklist зависел от валидности несвязанных bias/levels/events; malformed entries могли исчезать из total | Независимая оценка checklist; total включает исходные пункты, assessed — валидные. Пустой checklist — N/A, не 100%; частичный имеет partial_checklist |
| Date.parse принимал date-only/device-dependent timestamps и календарный rollover | Строгие instants с временем и offset; существующий civil-date validator + профильный day-key. Invalid context не подменяется timezone устройства |
| План другого дня мог попасть в daily facts; invalid context выглядел пустой успешной выборкой | Day selector требует from=to, план должен принадлежать этому периоду и не быть future/deleted. Period selector разбивает диапазон по дням; invalid_context явен |
| Все поля ссылались на одинаковый набор источников, включая нерелевантные | Plan поля → plan source/revision, trade assessments → trade sources, сравнения → оба. Добавлены asOf/timeBasis=opened_at |

Методология read model — **1.1**, функция `planDayFactsV1` сохранена для существующих callers. Это не версия БД/Journal; новые поля фактов не сохраняются в пользовательские записи. В PlanFactsCard/PlanProgress изменён только источник уже существующего блока provenance: combined comparison вместо trade-only списка. Дизайн, редактор, навигация и формулы не меняются.

Проверка timezone кэширует только последний результат валидации IANA, не пользовательские данные. Нет нового persisted cache, cloud подключения, retry loop или обработчика reward events.

## Определения

- Confirmed: вывод из сохранённого набора AYRA, **не broker-verified** и не доказательство истинности ручных ответов.
- Self-reported: явные пользовательские отметки и сохранённые оценки. Пустая оценка не повышает дисциплину; известный 0 сохраняется.
- Unknown: недостаточно сопоставимых данных; value=null. Показатель покрытия не является процентом успешности.
- `sections` coverage показывает, сколько из трёх секций имеют читаемую структуру, а не сколько секций пользователь заполнил. Пустые валидные списки дают известные нулевые counts, но не успешную дисциплину. `review_fields` считает заполненные группы, не качество Review. Нельзя объединять разные coverage units в общий Score.
- Not applicable: нет применимых наблюдений, например историческое соблюдение риска без открытий или пустой checklist.
- Opens: валидные `openedAt <= asOf` в profile-day, включая open/imported. `closedAt`, P&L, валюты и verification не превращают открытие в подтверждённый финансовый результат.
- Current maxTrades comparison: текущая версия общего плана и выбранный broker-account scope. Историческая версия до входа отсутствует → historical compliance Unknown независимо от текущего сравнения.
- Review Complete, полнота шести групп полей и explicit followedPlan — разные факты. Legacy/default yes не становится ответом.

## Scope и безопасность

Функции чистые: не читают storage/cloud, не пишут Journal/Game и не вызывают награды. Входной набор **должен уже принадлежать owner**: поля Trade/Plan не содержат user owner ID, поэтому строка context.owner сама не является проверкой авторизации. Существующая storage/cloud boundary сохранена; интеграционные проверки читают каждый owner через repository. Нельзя передать чужой snapshot и ожидать, что математическая функция определит его владельца.

Никакие SQL/RLS, Auth, cloud isolation, server rewards, XP/Coins, проп-правила, финансовые формулы, risk calculations или исторические записи не менялись. Новых dependencies нет. Исторические показатели не пересчитываются в storage.

## Проверки

- Unit: no plan / no trades / trades without plan; known0/Unknown; Review marker/field completeness; partial/malformed checklist/rules; invalid/future/date-only/offset-less instants; DST gap/fold; profile/device zones; open/imported/deleted rows; account filters; plan revision после сделки; context/source/coverage invariants.
- Repository integration: Guest → A → B → Guest, legacy firstSavedAt, unknown extension fields, no storage writes from projection, XP/Coins unchanged; reload и сохранённые revisions без исторического risk promotion.
- Новый browser E2E RU390/EN1440: profile New York/device Tokyo, legacy Plan, open/imported и EUR-account observations, исключение future/deleted/imprecise rows, отдельные Complete/self-assessment/completeness, reload и offline/reconnect, неизменность записей и наград.
- Регрессии: Plan locks/conflicts/drafts/restore, Reports восемь разделов на пяти ширинах RU/EN и timezone, lazy AddTradeModal, PERF-06 Market/Watchlist/reconnect.
- Fake-Supabase: два устройства и offline Plan conflict, account B с cloud disabled/Guest, read-only Reports/финансовая сохранность, Market account isolation.

Фактические количества и статус полного CI фиксируются в PR на опубликованном HEAD; старый CI #251 не выдаётся за результат J3-A. Timeouts/retries/финансовые assertions не ослабляются. Полный CI запускается один раз, факт старта проверяется без polling согласно AGENTS.md.

## Границы следующего этапа

**J3-B:** общий snapshot readiness/owner-generation adapter, новые Plan vs Actual представления в существующем Process section и согласование shared cap/all-vs-filtered scope. Здесь нет нового UI-раздела и не меняется Journal Context.

**J3-C:** Profile/Trading Identity presentation consistency, исправление legacy Profile Unknown/period/streak после согласования. RPG Discipline не конвертируется в trading compliance автоматически.

Позже и отдельно: prospective pre-entry plan/risk/timezone snapshots, Chronicle producer, server ledger или любая новая экономика. Текущие firstSavedAt/planRevision не являются неизменяемой историей содержимого; риск и старые лимиты нельзя достоверно восстановить задним числом. У старых клиентов остаётся прежняя методология, но данные совместимы: миграций/обратной записи read model нет.

Rollback: откат frontend-кода J3-A возвращает методологию 1.0; пользовательские данные не требуют восстановления или downgrade. Не следует автоматически перезаписывать сохранённый Process Score текущей strategy или изменять награды при смене read methodology.

## Итог локальной приёмки

- 155/155 целевых unit/integration (14 файлов) PASS: foundation, persistence/backup, финансовые golden regressions, Process Score, identity, UI consumers и PERF-06 lazy loader.
- 46/46 mock-auth E2E PASS: новый J3-A RU390/EN1440, Plan concurrency/recovery/restore, Reports RU/EN × пять ширин и timezone, lazy editor, Market/Watchlist/reconnect.
- Cloud: четыре сценария PASS в общем прогоне (финансы/два устройства, A/B/Guest/cloud-disabled, read-only Reports, PERF-06 Watchlist accounts); Plan conflict отдельно PASS за 22,7 с на портах 54359/3039 и собственной сборке. Во временной копии теста изменён только endpoint; assertions/таймаут/retries совпадают с main.
- TypeScript, ESLint и production builds PASS; прежние lint warnings вне области J3-A не скрывались.

Исследованная неопределённость: первый общий cloud-прогон исчерпал 30 с на завершении контекстов после проверок конфликта/локальной и облачной копии/достижения (trace сохранён в test-results-j3a-cloud, журналы — в work/j3a-cloud.log и work/j3a-plan-cloud-isolated.log). Повтор на стандартных портах столкнулся с занятым портом/завершением fake-сервера; чужие процессы не останавливались. Изолированный прогон прошёл, но это не доказательство исправления исторического flaky-теста. Соответствующий тест/persistence/cloud-код не менялись; полный CI остаётся отдельным gate.
Проверка полного CI инициирована владельцем через GitHub Web UI.
