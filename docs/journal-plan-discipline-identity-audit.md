# J2.3 — аудит Plan, Discipline & Identity

Дата: 1 декабря 2026, Asia/Tbilisi. Статус: аудит и предложения для ревью владельца, **не реализация J2.3**.

## 1. Основа, границы и заключение

Проверена ветка от актуального `origin/main`: `9f8d7bedaa914f0e3a4f63c17f72f4630a3e2126`, merge PR #246. Ветка аудита — `codex/journal-plan-discipline-audit`. Номера строк ниже относятся к этому SHA. PR #246 merged 2026-12-01 06:03:32 UTC; origin/main подтверждён через fetch.

Daily/Weekly Plan уже имеют рабочие локальные сохранение, копирование, навигацию и существующую облачную очередь. Однако единого контракта «намерение → подтверждённый факт → представления» нет. Основные препятствия:

1. Устаревшая вкладка может перезаписать чужие правки целым объектом плана. Это воспроизведено в двух настоящих вкладках Chromium.
2. Profile называет производную от Process Score «соблюдением плана» и возвращает 100% при отсутствии оценок. Это не анализ Plan vs Actual.
3. Время первого сохранения используется в обзоре плана, но старый локальный reward-hook сравнивает время создания черновика и весь переданный список сделок. Эти источники дают разные ответы.
4. Чек-лист, Review и отсутствие отмеченных ошибок являются самоотчётом. Их нельзя представлять объективным подтверждением соблюдения риска или качества решений.
5. У плана нет версий содержимого, исторической привязки лимита к сделке, accountId или зафиксированного timezone. Объективную историческую дисциплину по всем этим измерениям восстановить нельзя.

**P0 не выявлены.** Это не заключение об отсутствии любых дефектов безопасности. Приоритетные P1 — сохранность конкурирующих правок и незаписанных черновиков. До устранения этих проблем и утверждения определений расширять награды/Score не рекомендуется.

Production, пользовательские данные, SQL, RLS, миграции, флаги, Auth и финансовые формулы не изменялись. Production-база и журналы в этом аудите не запрашивались. Никаких реальных выплат, повторных production-событий или межустройственных production-операций не выполнялось.

## 2. Источники решений

- `docs/ayra-pack-v1.0.md`: развитие процесса, разделение игрового прогресса и торговли; Discipline tracker относится к Profile (D-09).
- `docs/ayra-spec-v1.1-quests-community.md`, `v1.2-economy-safety-social.md`, `v1.3-living-character-navigation.md`: подтверждённые действия, идемпотентность, отсутствие наказаний за пропуски; состояние персонажа не должно зависеть от денежного результата.
- `docs/ayra-spec-v1.4-profile-stats.md`: исторический контракт Stats. Его наличие не делает действующие подписи достоверными: см. D-03.
- `docs/journal-2-2-plan-risk.md`: общий план дня, локальное значение Saved, пределы текущей аналитики. Описание старых связей перепроверено по коду.
- `docs/journal-risk-simplification.md`: Daily Risk Management восстановлен после отказа от Builder. Существование dormant risk-модулей не означает их активное использование в Plan.
- `docs/journal-dashboard-financial-audit.md`: финансовая семантика #246 сохраняется.
- `docs/quest-hub-qh6-spec.md`, `docs/q4-7-achievement-unlock.md`, документы Q4.7 proof: условия существующих миссий/достижений. Историческое утверждение в `docs/q4-7-b2-achievement-proof.md`, что клиент не передаёт планы, **уже не описывает весь текущий клиент**: `TradingPlanTab.savePlanAndCheck` вызывает `recordPlanAchievements` со списком (строки 166–171). Серверные статусы достижений при этом остаются отдельным механизмом.

## 3. Карта текущей архитектуры

```mermaid
flowchart TD
  P[TradingPlanTab: Daily / Weekly, черновик React] --> Q[PlanSaveQueue: debounce / flush / scope]
  Q --> C[Journal Context]
  T[Dashboard Today: чек-лист] --> C
  C --> R[CloudJournalRepository wrapper]
  R --> L[LocalStorageJournalRepository: journal v6]
  R --> O[Account outbox / sync engine / conflicts]
  O <--> B[journal_day_plans / journal_week_plans]
  L --> C
  C --> V[Plan overview / Today / Dashboard / DayTradesModal / Add Trade]
  P --> G[Plan quest hook + achievement hook]
  C --> F[First-action hook]
  G --> E[GameStore / economy-mode guard]
  F --> E
  E --> H[Achievements / DailyStats / Chronicle / Character]
  C --> M[Quests: current MissionData]
  M --> S[Existing mission verification]
```

### 3.1. Scope и идентификаторы

| Измерение | Сейчас | Последствие |
|---|---|---|
| Пространство владельца | `guest` либо `account:<userId>`; AppStorage | Разные локальные пространства; вход сам по себе не разрешает смешивать Guest и account |
| Торговый счёт | У Trade есть accountId; у Daily/Weekly Plan его нет | Один план на дату для всех торговых счетов владельца; выбор счёта в Dashboard не превращает его в отдельный план |
| Daily key | `date: YYYY-MM-DD` | Уникальность по дате внутри пространства |
| Weekly key | `weekStartDate: YYYY-MM-DD`, понедельник | Отдельная запись недели, не агрегат Daily Plan |
| Часовой пояс | Текущий `gameState.profile.timezone`, fallback device | У самой записи плана timezone не сохранён; изменение профиля может менять привязку фактических сделок к дню |
| Версия записи | `updatedAt`, `deletedAt` | Это sync-маркеры, не полный журнал редакций и не серверное доказательство подготовки |
| Версия хранилища | journal schema 6 | Миграция старых данных сохраняет записи/неизвестные поля через spread; не валидирует полностью каждый Plan |

Источники: `lib/storage/index.ts:136–190`; `lib/journal/types.ts:105–108, 385–415`; `lib/journal/repository.ts:82–128, 280–320`.

### 3.2. Сохранение, загрузка, удаление и восстановление

- `TradingPlanEditor` keyed по пространству (`TradingPlanTab.tsx:53–58`); локальные day/week draft и две очереди. Обновления debounce 500 мс; смена даты/режима flush до перехода; unmount/beforeunload пытаются flush (`:166–240`; `plan-workspace.ts:30–57`).
- Успешный `saveTradingPlan` / `saveWeekPlan` перечитывает строго хранилище и подтверждает записанный JSON. Ошибка остаётся в форме; переход на другую дату блокируется до Retry (`repository.ts:145–175, 288–313`). Saved корректно подписан «Сохранено на устройстве» (`ru.ts:1573`), **не означает server ack**.
- `firstSavedAt` выдаётся репозиторием при первом реальном сохранении. Существующая дата не перемещается. У старой живой записи без поля оно не фабрикуется. Возврат tombstone создаёт новое время первого сохранения (`repository.ts:23–33`). Это клиентское время, не независимый серверный timestamp.
- Context сохраняет, refresh и вызывает first-action hook (`context.tsx:720–755`). Editor затем вызывает plan quest/achievement hooks. Отдельный путь Today сохраняет через Context с проверками scope/ready/cloudSettled и сравнением текущего checklist (`DashboardTab.tsx:101–119`).
- Копирование ищет **последний существующий более ранний план**, не обязательно вчера. Копирует только limits и структуру checklist, сбрасывает done; Bias/Levels/Events/note/Review остаются текущими. Есть подтверждение (`TradingPlanTab.tsx:261–287, 541–548`).
- API репозитория умеет soft-delete day/week, скрывает tombstone из обычного чтения; save того же ключа возвращает запись в live (`repository.ts:194–210, 295–320`). **В TradingPlanTab нет кнопок удаления/восстановления целого плана.** Это отсутствующая UI-возможность, не утверждение о сломанной кнопке. Удаление строк Bias/Levels/Events/Checklist/Goals реализовано.
- Полное восстановление Plan из файла не является функцией обычного импорта сделок. `journalBackupJson` содержит живые Daily/Weekly Plans (`export/index.ts:321–346`); обычный AYRA parser извлекает trades (`import/parsers/ayra.ts:25–37`). Это нужно явно различать с резервной копией и восстановлением всего профиля.

### 3.3. Cloud

- `records.ts:13–23, 69–92`: `plans → journal_day_plans`, `weekPlans → journal_week_plans`, ключи date/weekStartDate. Облачная копия содержит payload, а не отдельную таблицу новой аналитики.
- `CloudJournalRepository.write`, `cloud-repository.ts:303–311`: сначала local write, затем изменившиеся записи в account outbox. Guest/cloud-disabled остаются локальными. Pending/blocked/conflict и реальный server response не равны Saved формы.
- `sync-merge.ts:7–19, 47–78`: merge по base version; обе стороны изменились — конфликт, обе версии сохранены. Tombstone vs edit тоже конфликт. Исключение LWW по updatedAt относится к settings, **не к планам**.
- `sync-engine.ts:239–247, 395–440, 504–536`: guards после ожиданий, проверка принятой сервером версии; проигравшая версия не считается успешной. `cloud-repository.ts:148–155`: flush старого account engine перед остановкой. Это полезные гарантии, но они не являются CAS для React-draft → local plan write.
- Размер cloud payload ограничен 256 KiB и проверкой времени из будущего (5 минут) (`cloud/config.ts:8–11`). Это ограничение передачи, не семантическая валидация Bias/Review/лимитов.
- Фактические production grants/RLS/установленные миграции не проверялись; настоящая Supabase concurrency-проверка не запускалась. Fake E2E подтверждает клиентские сценарии, не состояние production policies.

## 4. Матрица всех полей Plan

Обозначения хранения: **D** — `plans[]` локального journal v6 / `journal_day_plans`; **W** — `weekPlans[]` / `journal_week_plans`. Cloud только при разрешённой существующей синхронизации. Все изменения через существующий репозиторий, без нового data store. «Намерение» и «самоотчёт» не являются broker-verified facts.

### 4.1. Daily

| Поле | Источник / хранение | Потребители / существующая метрика | Обновление и ограничения |
|---|---|---|---|
| date | Навигатор / D key | Editor, Today, Dashboard, Quests, day modal, Add Trade | Profile-day; нет accountId/timezone snapshot. Нет автопереезда записей при смене зоны |
| bias[].instrument | Ручной ввод / D | Editor, chosenBias/Today, missions prep | До 8 строк, uppercase UI; не обязательно стабильный catalog ID |
| bias[].direction | Ручной bullish/bearish/neutral; у черновика отсутствует / D | Editor, chosenBias, `missions.isValidBias` | Намерение, не подтверждение направления рынка/качества сделки |
| bias[].note | Ручной текст / D | Editor; provenance для человека | До 200 UTF-16 code units в UI; объективной метрики нет |
| levels[].instrument | Ручной optional uppercase / D | Editor | До 12 уровней; нет автоматической связи с исполнением сделки |
| levels[].price | Ручное число / D | Editor, mission prep via `isValidLevel` | Mission требует finite >0; это заявленный уровень, не факт касания |
| levels[].label | Ручной / D | Editor | До 80; не торговый сигнал |
| events[].time | Ручной / D | Editor | До 8 событий; строка времени без закреплённой зоны/официального event ID |
| events[].text | Ручной / D | Editor | До 120; не импорт экономического календаря и не подтверждение ознакомления |
| limits.maxRiskPerTrade.type/value | Ручной R/% / D | Editor/overview; Add Trade default через `defaultRiskPercent`; mission risk eligibility; старый plan XP predicate | Нет привязки к версии на входе. Наличие stopLoss/riskAmount не доказывает соблюдение этой границы |
| limits.maxDailyLoss.type/value | Ручной / D; explicit action может скопировать Prop limit | Editor/overview/Today; `summarizeToday.dailyLimitR`; missions | Prop Rules независимы. usedR — старый netR proxy, не полная хронология риска. Поля R и % не взаимозаменяемы |
| limits.maxTrades | Ручной / D | `planDayFacts`; Add Trade hint; mission eligibility; старый plan XP predicate | Максимум, не целевое число. Overview допускает целое 0; quest требует положительное; не трактовать это как одинаковый контракт |
| checklist[].key | Стандартный dictionary key / D | Editor/Today/Dashboard; `risk_limits_checked` в missions | Пять стартовых ключей. Перевод в ru/en, не сохраняемый перевод |
| checklist[].text | Ручная custom строка / D | Editor/Today/Dashboard | UI обрезает до 80; у строки нет stable ID; общего количественного лимита UI не найдено |
| checklist[].done | Ручной boolean / D | Checked count; mission risk; Today editing | Самоотчёт. Нет checkedAt, автора, версии подготовки; copy сбрасывает done |
| note | Ручной / D | Editor | До 500. Само по себе не доказательство подготовки |
| review.rating | Ручной / D | Editor; mission day-state eligibility | UI 1–5, но начальное значение 0 возможно; complete не валидирует полноту |
| review.followedPlan | Ручной yes/partly/no / D | Editor; потенциальный источник самооценки | По умолчанию yes при создании Review; нельзя считать явным ответом пользователя без подтверждения |
| review.emotions | Ручные emotion IDs / D | Editor, day-state mission | Каталог/переводы; субъективный отчёт, не диагноз и не объективная дисциплина |
| review.whatWorked | Ручной / D | Editor, совокупная длина текста q_reflect | До 300; длина текста не оценка качества |
| review.whatToImprove | Ручной / D | Editor, q_reflect | До 300; не штраф |
| review.lesson | Ручной / D | Editor, q_reflect | До 300; не начислять за каждую правку |
| review.completedAt | Кнопка завершения / D | Today/Dashboard done, firstReview, local psychology hook, mission predicates | Повторный клик заменяет timestamp; не immutable event и не доказательство полноты/времени последней сделки |
| prepConfirmedAt | Явная кнопка подтверждения заранее созданного плана / D | Editor; `missions.planIsToday` | Дата подтверждения актуальности, не утверждение исполнения/качества; client time |
| firstSavedAt | Repository / D | Overview timing; mission madeAt | Сохраняется при обычной правке, отсутствует у legacy; не время полноты подготовки |
| createdAt | Открытие нового draft / D | Старый local plan XP; legacy mission fallback | Не время первой успешной записи. Может быть до сделки при сохранении после неё |
| updatedAt | Repository monotonic stamp / D | Cloud versions/conflicts | Нет полной истории полей; не арбитр независимых финансовых фактов |
| deletedAt | Repository tombstone / D | Live filters, sync deletion/conflicts | Никаких автоматических отзывов наград. Старый draft может воскресить запись — D-01 |
| Неизвестные поля | Legacy/future payload / D | Должны сохраняться при round-trip | Spread сохраняет поля известной копии, но устаревший whole-record save может потерять новые поля другой копии |

Типы: `types.ts:341–407`; UI-ограничения: `TradingPlanTab.tsx:294–460, 727–847, 897–1085, 1100–1289`; факты: `plan-workspace.ts:7–24`; предикаты миссий: `missions.ts:129–175, 180–225`.

### 4.2. Weekly

| Поле | Источник / хранение | Потребители / метрика | Обновление / ограничения |
|---|---|---|---|
| weekStartDate | Навигация → понедельник / W key | Weekly Editor | Текущая profile zone; выбранная неделя не сохраняется в URL |
| goals[] | Ручной / W | Weekly Editor | До 3, 120 на строку. Нет done, ID, связи с Trades или дневными checklist |
| focus | Ручной / W | Weekly Editor | Тип допускает strategy ID или текст; UI сохраняет текст до 200. Не доказанный foreign key/strategy snapshot |
| summary | Ручной / W | Weekly Editor | До 500; самоотчёт, без completedAt/quality score |
| createdAt | Начальный draft / W | Provenance | Не firstSavedAt; общего Plan timing-факта по неделе нет |
| updatedAt / deletedAt | Repository / W | Sync/tombstones | Те же ограничения whole-record concurrency; нет UI удаления/возврата |
| Неизвестные поля | Исходная запись / W | Compatibility | Сохранение через spread; устаревшая копия не защищена CAS |

Источники: `types.ts:409–415`; `TradingPlanTab.tsx:127–156, 203–209, 438–458, 1293–1370`; `repository.ts:302–320`.

## 5. Реестр дефектов и ограничений

Приоритеты: P0 — немедленная критическая безопасность/потеря данных; P1 — существенная сохранность или изоляция; P2 — неверная семантика/несогласованность/недостаточная доказательность; P3 — UX, документация, отсутствующая возможность. «Воспроизведено» не означает исправлено. Специальные audit-probes проверяли **текущее ошибочное поведение**, поэтому их PASS подтверждает дефект.

### D-01 — P1, потеря правок и воскрешение плана из старой вкладки — подтверждено

**Код:** `TradingPlanTab.updateDayPlan/savePlanAndCheck`, строки 166–171, 195–202, 216–230; `repository.saveTradingPlan/upsert`, строки 288–292, 194–200. Аналогичный механизм у Weekly.

**Сценарий:** A и B открывают один план с note=Original. A сохраняет New. B отмечает checkbox, сохраняя старый объект с Original. В storage снова Original; reload A показывает потерю New. Воспроизведено Chromium, две вкладки одного context. Pure probe также подтверждает: delete на A → save старого draft B возвращает запись в live.

**Ожидание:** compare expected revision под межвкладочной атомарной защитой; конфликт сохраняет оба draft и требует решения, не тихого overwrite/restore. Cloud base merge не помогает, когда новая локальная копия уже заменена до enqueue. Защитить также неизвестные поля и смену структуры checklist.

### D-02 — P1, потеря ещё не записанного draft при смене пространства — подтверждено на очереди, UI-риск

**Код:** `PlanSaveQueue.flush`, `plan-workspace.ts:42–57`; editor cleanup `TradingPlanTab.tsx:210–214`. Editor не регистрирует очередь в `AppStorage.registerFlushHandler`; Context-регистрация `context.tsx:321–333` относится к pending account deletion, cloud registration — к уже созданному outbox.

**Сценарий:** enqueue A → до debounce currentScope=B → flush возвращает false, pending очищен, записи нет ни в A, ни в B. Audit probe подтверждает это точно. В fake E2E подтверждено отсутствие утечки в Guest; это **не доказательство сохранения каждого незаписанного символа A**.

**Ожидание:** до смены пространства явно flush в A или account-scoped draft recovery, с generation/epoch и отказом писать в B/Guest. Ошибка записи должна оставлять восстанавливаемый draft. Не менять Auth ради этого; использовать существующий lifecycle. Реальный logout в интервале <500 мс отдельно включить в будущую регрессию.

### D-03 — P2, ложная метрика Profile «соблюдение плана» — подтверждено

**Код:** `calculateJournalStats`, `lib/stats.ts:476–500`; `StatsTab.tsx:381–415`. Начальное planCompliancePercent=100; executionRating конвертируется ×20, затем доля score≥GOOD называется соблюдением плана. Функция вообще не получает Plan.

**Сценарий:** одна сделка без processScore/executionRating и без плана → 100%. Audit probe PASS. При ratings это всё ещё proxy самооценки, не Plan vs Actual. Период StatsTab не передаётся сюда (фиксировано 30), а ratedTrades берутся из всех trades. `averageProcessScore=0` UI показывает как «—», смешивая известный ноль с неизвестным.

**Ожидание:** unknown при отсутствии доказательств, раздельные названия и знаменатели. Переиспользовать подтверждённые определения #246, не создавать третью формулу и не пересчитывать исторические scores автоматически. Любое изменение игрового Score отдельно согласовать.

### D-04 — P2, отсутствие отметки нарушения выдано как отсутствие нарушений — подтверждено

**Код:** `overview.hasViolation/summarizeToday`, строки 35–37, 99–111; `TodayPanel.tsx:43–44`; `ru.ts:1510` — «N из M без нарушений».

**Сценарий:** Trade с пустыми mistakes и ruleChecks → cleanCount=1, хотя оценки правил нет. Подтверждено audit probe. В Dashboard `executionEvidence` корректно считает только explicit passed/failed (`dashboard.ts:45–51`); это иной знаменатель.

**Ожидание:** «нет отмеченных нарушений» + число оценённых/неоценённых либо unknown; не подтверждение дисциплины, не автоматическая награда. Отсутствие сделки не нарушение.

### D-05 — P2, противоречивые timing и day scope старого локального Plan XP — подтверждено

**Код:** editor передаёт `trades` без day-filter (`TradingPlanTab.tsx:166–171`); `evaluatePlanQuestClosure`, `game.ts:1080–1098`, использует minimum openedAt всего аргумента и plan.createdAt. Overview использует firstSavedAt и day-key (`plan-workspace.ts:14–23`).

**Сценарий 1:** createdAt 08:00, первая сделка сегодня 09:00, firstSavedAt 11:00. Overview timing=false; локальный predicate discipline_plan проходит. **Сценарий 2:** добавить вчерашнюю сделку в аргумент — тот же predicate перестаёт проходить. Оба подтверждены pure probes.

**Ожидание:** единый определённый timing-факт с полнотой данных. **Не менять автоматически начисления/историю**: изменение reward eligibility требует решения владельца. Это доказано для local economy logic; production-выплата по этим сценариям не проверялась. `guardRewards` отказывает reward-changing операциям вне local (`game-context.tsx:311–325`), серверные правила нельзя выводить из результата pure функции.

### D-06 — P2, разные сутки в Plan и Add Trade, будущие записи в Plan overview — подтверждённый код/частично probes

**Код:** `AddTradeModal.tsx:145–147`: `openedAt.startsWith(todayStr)`; `planDayFacts` — profile timezone, но без asOf/future guard (`plan-workspace.ts:14`).

**Сценарий:** profile America/New_York, today Dec 1, Trade `2026-12-02T02:00:00Z` относится к Dec 1, но startsWith Dec 1 его не считает. Отдельно future trade `Dec 1 23:00Z` при now=12:00Z учитывается Plan facts; pure probe подтверждает future count. Add Trade timezone discrepancy установлено непосредственно по predicates, отдельный browser-probe этого пограничного случая не запускался.

**Ожидание:** общий calendar-day selector с asOf, отдельная семантика opened/closed, без подмены финансового close-date агрегатора #246. MaxTrades=0 не заменять отсутствием лимита.

### D-07 — P2, Review done не означает заполненный Review — подтверждено; изменение условий требует решения

**Код:** `TradingPlanTab.tsx:403–434, 1274–1285`; `game.ts:830–839, 1128–1147`; `missions.ts:175, 197, 221`.

**Сценарий:** открыть Review, не заполнить поля, Complete. Создаётся rating=0, followedPlan=yes, emotions=[], completedAt. firstReview принимает любой non-null completedAt (подтверждено probe); старый local psychology hook тоже проверяет timestamp. q_reflect требует дополнительно текст≥40, day-state — rating/emotions. Это **разные текущие правила**, не основание молча унифицировать экономику.

**Ожидание:** отдельно saved/completed/selfReport/qualityEvidence. Не считать default yes явным признанием соблюдения. Определить минимальную полноту с владельцем; существующие достижения/XP не отзывать и не менять в аудите. При правке текста после Complete завершение не сбрасывается — решение о re-completion также отдельное.

### D-08 — P2, plan/game events не атомарны и зависят от пути записи — подтверждённая архитектура, сбой выплаты не воспроизведён

**Код:** `context.saveTradingPlan:720–726` → first action; затем editor `savePlanAndCheck:166–171` → quest и achievements; Today `DashboardTab.tsx:114–119` вызывает только Context; cloud refresh `context.tsx:349–350` не вызывает editor hook.

**Сценарий для регрессии:** план успешно сохранён, запись GameStore отказала/страница закрыта между вызовами; затем открыть его только в Today или получить из cloud. Наличие записи плана само по себе не гарантирует выполнение всех side effects. Обратное: Today изменяет checklist, но не проходит тот же editor pipeline. Mission eligibility может пересчитаться из MissionData независимо.

**Ожидание:** устойчивые derived facts во всех представлениях и отдельные идемпотентные consumers с сохранённым watermark/receipt; failed game write нельзя объявлять выплатой. Не делать `useEffect(plans) → reward` без lineage/guard. `applySync` не берёт Web Lock, в отличие от `applyLocked` (`game-context.tsx:373–393`); `game-store.ts:1–19` прямо документирует пределы journal actions. **Риск concurrent local rewards, не доказанная двойная выплата и не разрешение менять экономику.**

### D-09 — P2, silent success удаления при отказе storage — подтверждено на repository API

**Код:** `deleteTradingPlan/deleteWeekPlan`, `repository.ts:295–320`, вызывают saveData без confirmWrite; `saveData:162–175` не бросает при таком вызове.

**Сценарий:** сохранить план, заблокировать Storage.setItem, вызвать deleteTradingPlan. Возвращает true, после чтения план live. Audit probe подтверждает day path; week использует тот же механизм. **Текущего пользовательского delete UI нет**, поэтому это дефект API перед его будущим подключением.

**Ожидание:** подтверждённый tombstone либо ошибка; без destructive cleanup, потери data или ложного Undo. Добавить до предоставления UI удаления/восстановления.

### D-10 — P2, недостаточно данных для исторической объективной дисциплины — ограничение модели

**Код:** `types.ts:167–170, 363–415`; `process-score.ts:46–86`; `score-review.ts:5–20`; `repository.ts:288–292`.

**Сценарий:** пользователь после сделки меняет maxTrades/risk, timezone или checklist; отдельного исторического revision этих полей на момент входа не осталось. `riskPercent` — entered percentage, не подтверждённая capital base. Percent component Process Score при недостатке базы может принять наличие stopLoss/riskAmount как 100%; R component проверяет наличие риска, а не сравнение с дневным cap.

**Ожидание:** unknown для недоказуемого соблюдения, источник/версия каждой оценки. Не использовать старый Process Score как объективный Plan compliance. Его formula 1.0/snapshot и проверка strategyVersion сохраняются; исторические значения не переписываются. Новая методология — отдельное утверждение.

### D-11 — P3, неполный Plan round-trip через обычные экспорт/импорт — подтверждённое ограничение

**Код:** `exportProfileDataJSON`, `stats.ts:523–592`; `StatsTab.tsx:42–50` вызывает его без journal. `app/journal/page.tsx:209` передаёт accounts/trades. Helper не сериализует plans/weekPlans. Специальный `journalBackupJson` их содержит, обычный AYRA parser извлекает trades.

**Сценарий:** рассчитывать восстановить Daily/Weekly из обычного profile export/import — этих записей там нет либо importer их не применяет. Это не потеря живых записей от самого экспорта, а неполное обещание восстановления.

**Ожидание:** явно маркированный full backup + проверенный additive restore Plan/Week с preview/conflicts/unknown fields, без импорта XP/Coins и автоматических reward events. Проверить distinct user journeys, не выдавать trades import за full restore.

### D-12 — P3, несуществующие связи Weekly/Events/Levels и устаревший Builder — отсутствие функций, не runtime-регрессия

**Код:** Week type `types.ts:409–415`, UI `TradingPlanTab.tsx:1293–1370`; `risk/use-risk.ts`, `risk/receipts.ts` сохраняются в repo, но активных импортов Builder hook в components/app не найдено. Бывшие записи risk_internal не запрашивались и не менялись.

**Сценарий:** заполнить Weekly goals/focus → ждать автоматического доказательства выполнения в Profile; заполнить Event/Level → ждать подтверждённого поведения на рынке. Такого контракта нет. Плановые поля не являются брокерскими действиями.

**Ожидание:** сначала согласовать ручную/derived связь; не подключать dormant Builder ради новой метрики и не удалять старые risk data. UI delete/restore целого плана и arbitrary date/week deep links тоже пока отсутствуют; mode/date живут в React, есть только `day=tomorrow` и focus links.

### D-13 — P2, нет единых validation и identity строк — подтверждённый код, эксплуатационный сбой не заявляется

**Код:** input `maxRiskPerTrade/maxDailyLoss` использует parseFloat без domain guard (`TradingPlanTab.tsx:897–979`), maxTrades parseInt (`:990–999`); repository migrations `:82–128` сохраняют payload без полной field validation. Checklist и другие строки редактируются по index.

**Сценарий:** ввести отрицательный лимит — запись сохраняется; overview показывает «—», mission её не принимает. Ввести 1.5 maxTrades — parseInt сохраняет 1. Изменить структуру checklist в B, затем применить index-based действие A — без revision это может касаться другой строки/заменить список (часть D-01).

**Ожидание:** единая non-destructive validation с понятным invalid/unknown, без тихого округления; stable IDs для новых строк только с compatibility plan, legacy entries не пересоздавать без необходимости. Семантику нулевого лимита согласовать отдельно от eligibility миссии.

### D-14 — P2, недостающий единый источник достижений в Profile — подтверждённое расхождение consumers

**Код:** `OverviewTab.tsx:129–130` вызывает `recentAchievements(gameState, 3)`; helper `lib/profile.ts:37–50` читает локальные achievement flags/Chronicle. `AchievementsTab.tsx:26–38` при transferred cloud-active использует server statuses и различает verified/legacy_accepted/pending_review/rejected.

**Сценарий для регрессии:** локальное достижение firstPlan осталось в архиве, серверный статус rejected/pending_review. Overview может показывать его как недифференцированное recent achievement, а Achievements — с серверной пометкой. Это установлено по разным входам/веткам кода; отдельный cloud-active browser-probe этого расхождения не запускался.

**Ожидание:** единый read-only achievement view-model с authority/status; local archive не становится server verified. Не менять сами статусы, SQL и условия получения.

## 6. Матрица связей и условий обновления

| Узел | Что получает сейчас | Когда обновляется | Недостающая связь / безопасное направление |
|---|---|---|---|
| Plan editor / overview | Сохранённый план + drafts + все trades | Local save/context refresh, date navigation | Разделить pending draft и confirmed facts; CAS/recovery |
| Add Trade | Plan на дату открытия для defaultRiskPercent; текущий plan maxTrades hint | Открытие editor; текущие значения context | Profile-day count исправлять единым selector; default не доказывает фактический риск; не изменять историю |
| Trades | Trade fields, manual checks, saved process snapshot | Save/edit/import/delete | Нет immutable planRevision на момент открытия; не привязывать текущий plan задним числом |
| Dashboard финансовый | Закрытые валидные trades через #246 | Account/period/search/status filters, context | Сохранить существующие финансовые формулы; новый Plan факт не меняет PnL |
| Dashboard Discipline | executionEvidence: сохранённые scores и explicit checks; отдельно today checklist/review | Фильтр финансовых trades + today из текущей profile zone | Разные scopes уже разделены; заменить конкурирующие трактовки в других consumers, не подгонять today под финансовый фильтр |
| Today | Общий текущий план, ручной checklist; отсутствие tagged violations | Save checklist, context/cloud refresh | Нет доказательства objective compliance; no-plan≠violation |
| DayTradesModal | Plan выбранного дня и данные дня | Открытие/refresh | Исторические поля — текущая сохранённая версия, не обязательно версия до входа |
| Journal Analytics / Reports | Trade analytics, scores | Trade filters/recalc | Не обнаружен единый Plan vs Actual series; вводить facts projection, а не копию финансового агрегатора |
| Quests | MissionData: планы/заметки/сделки/timezone; predicates `missions.ts` | Journal ready/cloudSettled; verification accepted mission | Eligibility≠paid. Сохранять отдельные server trace, acceptance, ledger и caps |
| Локальные Plan/Review hooks | editor save, bias/limits/timestamps | После local save editor | D-05/D-08; не воспроизводить награды по общему render/effect |
| firstPlan/firstReview/plans7 | Список живых планов + achievement latches | `recordPlanAchievements` в editor | FirstPlan = наличие записи; plans7 = 7 записей, **не streak**; Review timestamp ≠ качество. Уже выданные достижения не отзывать |
| Server achievements | Существующий server read и отдельные proof/legacy статусы | Cloud-active read/approved existing producers | Нельзя локальным фактом объявить server verified. Установку producer/миграций в production не проверяли |
| Profile Journal stats | Trades → calculateJournalStats | Render StatsTab | D-03: нет входа Plan, scopes/unknown отличаются от Dashboard |
| Profile characteristics / power | `calculateStats(gameState)` | GameState updates | Discipline = текущая функция weeklyQuestCount, не Plan compliance. Не заменять формулу незаметно |
| Profile Overview / recent achievements | `calculateKpis` и локальный `recentAchievements` | Journal/GameState render | cleanDays использует отсутствие tagged violations, а recent не использует server status — D-04/D-14 |
| Quests Discipline / History | HistoryStats/WeekDayView, currentStreak/bestStreak, snapshots/ledger | Existing game-day/quest history updates | `components/quests/DisciplineTab.tsx` теперь содержит StreakRuleCard, не Plan tracker. `HistoryOverview.tsx:45–100` честно отделяет неизвестные snapshot-показатели; Plan edits не являются самостоятельными дисциплинарными днями |
| Streaks | Game streak; отдельно journal trade-day streak; clean-day streak | Их собственные входы | Это три разные серии. Ни одна не равна подтверждённой серии выполнения плана |
| XP / Coins / level | Existing firstActions + local hooks или server economy | Подтверждённый соответствующим механизмом commit | Не каждое сохранение/действие награждается. Local/server modes не смешивать; изменение экономики отдельно |
| Chronicle | Existing achievementUnlocked, firstAction, levelUp, quest events | GameStore accepted write / server mirror as applicable | Нет единого immutable Plan event stream. Не создавать Chronicle на каждый debounce save |
| Character / identity | Current game state/characteristics, косметические механики | Existing game updates | Plan facts могут объяснять прогресс; не выводить прибыльность, качество рынка или наказание за пропуски |
| Weekly / месячная динамика | Weekly manual goals/focus/summary | Weekly save | Нет автоматической связки с daily evidence. Нужна read-only aggregation фактов, без неподтверждённого composite Score |

Дополнительные опоры: `dashboard.ts:13–24, 45–51`; `DashboardPanels.tsx:25–36`; `stats.ts:147–206, 386–515`; `game.ts:616–623, 819–858, 987–1165`; `game-context.tsx:311–325, 779–784, 1215–1232`; `app/quests/page.tsx:107–117`; `game-server/mission-verify.ts:45–60, 115`.

## 7. Предложение архитектурного контракта

### 7.1. Один слой фактов, без второй экономики

Предлагаемый будущий модуль: `lib/journal/plan-facts.ts` (название предложение, файл сейчас не создаётся). Чистая функция из сохранённых Plan/WeekPlan/Trade/Account плюс явный scope и asOf. UI, Profile, Dashboard и eligibility adapters получают одну и ту же проекцию; финансовые агрегаторы #246 остаются владельцами финансовых результатов.

Минимальный контракт результата:

```ts
type EvidenceState = "confirmed" | "self_reported" | "unknown" | "not_applicable";
type ComplianceState = "within" | "exceeded" | "unknown" | "not_applicable";
// false / 0 — известные значения; null + reason — неизвестное.
type Fact<T> = {
  value: T | null;
  evidence: EvidenceState;
  reason: string | null;
  sourceIds: string[];
  sourceVersions: Record<string, string>;
};
```

`confirmed` означает «доказано указанными сохранёнными записями», **не broker-verified** и не server-authorized reward. Точная TS-модель, reason codes и версия projection утверждаются перед реализацией. Compliance/result и evidence независимы: прошедшая ручная отметка остаётся self_reported.

Обязательные входы: owner space + session generation, plan date/week, timezone IANA, `asOf`, trading-account scope (`all` либо IDs), политика imported/open/deleted/future, сохранённые source versions, `policyVersion`. Draft никогда не участвует в confirmed facts до успешного local commit; pending-cloud качество показывается отдельно. Отсутствующие поля не заполняются данными из более позднего периода.

### 7.2. Общие правила

1. **Время:** Plan keyed calendar day; действия сопоставляются по openedAt в явно выбранной zone. Финансовый PnL остаётся по close-date правилам #246. Недельная/месячная агрегация из day keys, DST без фиксированного 24h для календарных границ. Смена timezone — явный recalc view, не изменение истории и не новая награда. Для исторической certainty потребуется snapshot timezone/plan revision; legacy → unknown.
2. **Account scope:** текущий Plan общий. Допускается явно подписанный анализ подмножества trades, но нельзя выдавать общий cap за отдельный cap каждого счёта. Проценты и денежные лимиты разных счетов/валют не складывать. Решение о per-account Plans отдельно.
3. **Период и completeness:** выводить assessed/eligible/unknown counts, причину исключений и coverage. Нет сделок — `not_applicable` для исполнения, не 0% дисциплины. Нет плана — `unknown/no_plan`, не автоматически violated.
4. **Recompute:** edit/delete/import/restore/cloud merge/review изменения инвалидируют проекцию по source versions. Исправление финансовой записи меняет аналитический факт, но не начисляет заново награду за старое действие. Один imported trade не становится новым manual action.
5. **History:** различать «сравнение с текущей сохранённой версией плана» и «проверка правила на момент сделки». Без before-entry snapshot допустимо первое с подписью, второе unknown. firstSavedAt не подтверждает содержимое лимитов/Bias в тот момент.
6. **Side effects:** facts computation без XP/Coins/Chronicle. Adapter событий после commit имеет стабильные owner/action/source-version IDs; duplicate/stale events не создают новые credits. Для локальной механики нужен общий lock/receipt; для серверной — существующий authoritative путь. Новые persistent receipts/контракт только отдельным согласованным PR; не вводить schema без ревью.
7. **Compatibility:** journal v6 и существующие данные не переписывать ради аудита/первого read-only шага. Неизвестные поля сохранять. Новые optional metadata — только после проверки старых вкладок/клиентов и export/import; fail-safe при неизвестной версии. Никаких фиктивных historical snapshots, автоматического downgrade или revive tombstone.

### 7.3. Определения показателей для согласования

| Показатель | Достоверное определение / знаменатель | Что недоказуемо / unknown |
|---|---|---|
| Первое сохранение до первой сделки | firstSavedAt ≤ min валидных live openedAt данного дня, asOf | Нет trade/firstSavedAt → N/A или unknown соответственно. Не равно подготовка завершена до сделки |
| Подготовка | Отдельные факты: valid Bias, valid level, valid limits, ручные checklist done/total | Composite complete/partial и обязательные поля требуют решения; timestamp полноты отсутствует |
| Запланированное vs фактическое | Объявленные instruments/Bias и live opened trades | Нет плана конкретных входов/числа сделок-цели; maxTrades — cap, не target. Не называть каждую лишнюю сделку плохой |
| MaxTrades | Actual count > сохранённый валидный integer cap | Сравнение с latest cap не доказывает историческое нарушение. Обработку 0 и imported trades закрепить |
| Риск на сделку | Сопоставимые сохранённые actual risk и limit одной единицы/достоверной базы + версия на entry | Нет risk/base/лимита/версии → unknown; нельзя вывести из PnL, наличия SL или текущего startBalance |
| Дневной убыток | Только после решения net закрытый результат vs gross losses vs intraday equity, по одному account/currency/day | Нет equity/live positions → неизвестен intraday risk. Не менять Prop Rules и не называть старый netR proxy полным risk usage |
| Покрытие Bias | Доля фактических instruments, для которых заявлен валидный Bias, с explicit alias rules | Direction alignment long/bullish — лишь соответствие намерению; neutral не нарушение. Не измеряет рынок/качество решения |
| Review completeness | Rating присутствует/валиден, явный followedPlan, emotions, текстовые поля, completed flag — отдельно | Длину текста можно показывать как заполнение, не качество мышления. Минимумы/повторное завершение требуют решения |
| Самооценка соблюдения | Явный yes/partly/no пользователя и coverage | Не objective compliance; default yes не явный ответ |
| Оценённые правила | passed/(passed+failed) только explicit manual checks; N/A/empty вне знаменателя | Совокупность всех правил и объективность неизвестны; strategyVersion должен быть совместим |
| Process Score | Показ существующего сохранённого score/formulaVersion, без автоматической исторической замены | Не переименовывать его в новый Discipline Score; legacy rating×20 не та же evidence |
| Динамика day/week/month | Суммы/доли тех же дневных фактов с coverage и scope, без усреднения неизвестного как нуля | Нет полного периода → partial; не доказательство стабильного skill/доходности |
| Серия дисциплины | Пока не вводить новую серию; согласовать условия trading/rest/no-trade/unknown дней | Не использовать plans7 или trade-day streak как готовую эквивалентную метрику |

Новый общий Discipline Score, веса, шкалы, XP/Coins ставки, новые thresholds и рейтинги **не предлагаются как утверждённая формула**. Прибыль/убыток не является условием дисциплины. Ни один показатель не является финансовой рекомендацией или торговым сигналом.

## 8. План небольших PR

Каждый шаг — отдельное разрешение на реализацию, один предмет изменения; сначала исправления надёжности, затем read-only метрики, потом отдельно игровая интеграция.

| Шаг | Объём / предполагаемые файлы | Тесты / критерий приёмки |
|---|---|---|
| J2.3-A Save reliability | `plan-workspace.ts`, `repository.ts`, `TradingPlanTab.tsx`, targeted tests; expected-version guard и межвкладочная атомарность, scope-bound recovery/flush | Две вкладки разные поля; same-field conflict; delete vs stale save; pending logout; A→B→Guest→A; quota/read failure; ни тихого overwrite, ни утечки, ни ложного Saved |
| J2.3-B Facts contract | Новый pure projection + адаптация `planDayFacts`; единый day/account/asOf policy, reason/coverage | Legacy/no-plan/no-trade, 0/null/NaN, future/deleted/open/imported, DST/month/week boundaries, timezone changes, multi-account/currency; immutable inputs; финансовые #246 тесты без изменений |
| J2.3-C Consistent presentation | Overview, Today, Profile Stats и дисциплинарные подписи Dashboard; definitions/empty states RU/EN | Один fixture → одинаковые факты; no-evidence не100%; известный0 не«—»; независимый today scope; mobile360/390, desktop1440, keyboard/URL. Изменение Score formula не входит |
| J2.3-D Review & Weekly | Только после решений о completeness, самооценке, timeline и связи weeks | Defaults≠explicit answers; repeated complete/edit не новые rewards; week navigation/reload; без обязательного нового планирования/штрафов |
| J2.3-E Backup & restore | Full Plan/Week export + additive validated restore, preview/conflict handling | Round-trip legacy/future fields/tombstones по явно согласованной политике; не перезаписывать историю/аккаунты; restore не начисляет XP |
| J2.3-F Integration adapters | Единые hooks после commit, существующие eligibility/achievement consumers, durable dedup только после архитектурного ревью | Duplicate/late event, failed reward write, multi-tab/device, server mode refusal, deletion/import/recalc; никакого фарма и ретроактивного начисления. Экономика/SQL отдельно утверждаются |

Rollback каждого UI/read-only шага: вернуть код без удаления новых сохранённых пользовательских данных; optional metadata сохраняется и старый клиент обязан не затирать её. Для persistence-изменений отдельно проверить старую вкладку, новые поля и недопустимый downgrade. Не выполнять автоматический массовый пересчёт наград/истории. Для любых будущих server-side ledger/миграций нужен отдельный preflight, backup и разрешение; этот аудит их не создаёт.

## 9. Проверки текущего аудита

### 9.1. Выполнено

На исходном production-коде без его редактирования:

- **161/161 unit PASS**, 10 файлов: plan-workspace, overview, score-review, cloud/sync-4b, cloud/cloud-repository, game-achievement-unlock, quest-catalog-v3, quest-acceptance, mission-rewards, stats.
- **69/69 дополнительных существующих unit PASS**: local-model (11), cloud/records (4), storage/profile-transfer (13), game-store (20), game-server/mission-verify (21).
- **8/8 синтетических audit probes PASS**: stale whole-record overwrite/revive; scope-drop draft; ложные100%; отсутствие checks считается clean; future count; timing/history reward disagreement; empty Review achievement; silent delete failure. Они подтверждают текущее поведение, **не исправление**.
- **14/14 существующих mock-auth Chromium E2E PASS**: `e2e/journal-daily-plan.spec.ts` (9), `e2e/achievement-unlock.spec.ts` (5). Day/Week save+reload, rapid date flush, confirmation copy, failed-write retry, profile timezone/tomorrow, RU/EN1440 + RU390/EN360 keyboard/no-overflow, achievements/no repeated unlock.
- **1/1 дополнительный Chromium audit probe PASS**: две вкладки Plan реально теряют note A после checklist save B и reload A. Это подтверждение D-01.
- **4/4 fake-Supabase E2E PASS**: `e2e-supabase/journal-today-panel.spec.ts` (2), `achievement-unlock-accounts.spec.ts` (2). Два независимых browser contexts, offline→online, сохранение unknown metadata, A→B→Guest→A, cloud-disabled B, отсутствие account→Guest утечки, достижения после logout/login.

Локальные команды:

```text
npx vitest run lib/journal/plan-workspace.test.ts lib/journal/overview.test.ts lib/journal/score-review.test.ts lib/journal/cloud/sync-4b.test.ts lib/journal/cloud/cloud-repository.test.ts lib/game-achievement-unlock.test.ts lib/quest-catalog-v3.test.ts lib/quest-acceptance.test.ts lib/mission-rewards.test.ts lib/stats.test.ts
npx vitest run work/j23-audit-evidence.test.ts lib/journal/local-model.test.ts lib/journal/cloud/records.test.ts lib/storage/profile-transfer.test.ts lib/game-store.test.ts lib/game-server/mission-verify.test.ts
npx playwright test -c work/simple-risk.config.ts e2e/journal-daily-plan.spec.ts e2e/achievement-unlock.spec.ts --output=test-results-plan-audit
npx playwright test -c work/j23-audit.config.ts --output=test-results-plan-audit-probes
npx playwright test -c playwright.supabase.config.ts e2e-supabase/journal-today-panel.spec.ts e2e-supabase/achievement-unlock-accounts.spec.ts --output=test-results-plan-audit-cloud
```

Временные probes/config находятся только в локальном `work/`; после выполнения тестовые TS-копии переименованы в `.txt`, чтобы не попадать в общую компиляцию. Для повторения вернуть исходные расширения. Их assertions специально ожидают наблюдаемую ошибку, не являются будущей acceptance-проверкой исправления. Артефакты Playwright — локальные test-results, в Git не добавляются. В отчёте нет реальных пользовательских данных или credentials.

### 9.2. Границы доказательств

- E2E использовали имеющиеся локальные production-mode test builds, `SKIP_BUILD=1`, localhost3000 mock и localhost3001/54329 fake. Новый clean build этого audit-only документа не запускался. Исходники main исследованы напрямую; browser PASS относится к существующей локальной сборке, не к новому production deployment.
- Всего **238 unit/probe tests** (230 существующих + 8 probes), **19 browser scenarios** (18 существующих +1 probe). Это не полный CI и не гарантия покрытия всех межпроцессных interleavings.
- Ожидаемые stderr unit при искусственном quota/битом JSON и недоступном IndexedDB в attachment cleanup не означают production-инцидент. Результаты тестов выше — PASS.
- Не запускались полный TypeScript/lint/build/CI для единственного Markdown-документа. Не заявляется новый зелёный CI. Не проводились production smoke/write, реальный broker sync, реальные reward concurrency или проверка серверных policies.
- Не доказаны: отсутствие двойной выплаты старого local plan hook при настоящей одновременности, сохранность каждого debounce draft на реальном logout, Plan-specific delayed cloud A→B→A при всех interleavings, full backup restore всех Plan/Week UI-путей. Эти риски включены в будущие acceptance-тесты, не объявлены исправленными.
- RU/EN mobile проверены существующими четырьмя viewport-сценариями, не полной матрицей всех секций×ширин×двух языков. Weekly DST edge, huge payload/длинные списки, browser crash до debounce, tab suspension требуют дополнительных targeted probes в соответствующем PR.

### 9.3. Обязательная будущая регрессионная матрица

| Группа | Варианты и ожидаемые инварианты |
|---|---|
| Persistence | create/edit/reload/navigation/unmount/debounce; quota/readback denial → unsaved+recoverable; delete/restore explicit; copy resets only agreed fields |
| Dates | Rapid day/week changes, DST обе стороны, UTC±zones, month/year/leap boundaries; день определяется профилем, не startsWith; timezone change не переписывает историю |
| Account/auth | Guest→A→B→Guest→A; A→B→A in-flight; logout/login; generation+space guard; ни чужих данных, ни чужого Saved/reward |
| Tabs/devices | Разные поля/одинаковое поле/structural checklist edits; CAS conflict; delete vs edit; one active remote leader; independent devices; stale/duplicate/late events |
| Cloud/offline | Queue survives reload; disabled sync no cloud records; failed ack не Saved cloud; outbox conflicts retain both; delayed pull не перетирает dirty form |
| Metrics | Intent≠self-report≠objective; unknown≠0; no trade≠violation; per-account/all-account explicit; imported/open/future/deleted; no смешивания currencies/bases/versions |
| Rewards | Existing economy regression; save/edit/copy/recalc/delete/restore не фарм; no global effect rewards; local/server authority respected; idempotent action IDs |
| Compatibility | journal v1…v6, missing firstSavedAt, unknown fields, старый клиент/вкладка, JSON export/import round-trip; никакого fabricated pre-entry evidence |
| UI | Daily/Weekly/Review RU/EN, 360/390/768/1024/1440; keyboard focus/date links/Back/Forward; disclosure и error visible; synthetic fixtures only |

## 10. Решения владельца до реализации

1. Сохранить общий Plan всех счетов или проектировать per-account планы? Рекомендация: сначала оставить общий, явно подписать scope; account-specific исторические caps — отдельный контракт.
2. Что считать подготовкой: конкретные обязательные поля и self-report checklist; нужен ли отдельный явный commit «подготовка завершена»? Без такого события не обещать время полной подготовки.
3. Считать ли 0 maxTrades допустимым no-trade намерением; как отображать mission eligibility, не меняя ставки/награды?
4. Включать ли imported/backdated trades в retrospectively recomputed Plan vs Actual? Рекомендация: включать в аналитическую полноту с provenance, исключать как новые reward actions.
5. Определение дневного риска: net closed losses, gross losses, drawdown или другая величина; units/bases/currencies/account scope. При отсутствии достаточных данных — unknown, не approximation без подписи.
6. Review: минимальное заполнение для UI completion, отдельная самооценка, допускается ли повторное завершение после правки. Существующие достижения/XP не менять без отдельного решения.
7. Bias coverage: только инструмент или ещё явное соответствие long/short намерению? Рекомендация: сначала coverage инструментов; не оценивать качество решения/направление рынка.
8. Согласовать устранение D-03/D-04: точные RU/EN подписи и показ unknown вместо ложной compliance. Новая шкала Discipline не нужна для первого безопасного шага.
9. Нужны ли UI delete/restore плана и full Plan/Week backup restore? До их появления не обещать полный пользовательский lifecycle.
10. Любая новая интеграция Character/Chronicle, изменение старого plan/review reward eligibility, durable event receipts, новая формула Score, SQL или серверный producer — отдельный архитектурный/экономический review. Рекомендация: сначала read-only facts и сохранность данных, затем решение об игровой связи.

Текущий этап завершён документом. Реализация, миграции, PR merge и production deployment не выполнялись.
