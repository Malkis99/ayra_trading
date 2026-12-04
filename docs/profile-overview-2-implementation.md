# Profile Overview 2.0

База: `be87b702afffcd18f0c84235e0d74d2bb032385f`, подтверждённый origin/main при начале работы. Утверждённая концепция: четыре блока справа, исходная большая CharacterStage слева и layout #265 без изменений.

## Изменения

1. **Профиль.** Компактные ник, титул и редактор; уровень, действующий XP-порог и текущий баланс Coins. Сохранены биография, подписка и социальные списки. Coins открываются во вкладке Profile без сброса общей прокрутки.
2. **План и подготовка.** Today/This Week по timezone профиля. Дневной план, ручная отметка подготовки, чек-лист и Review представлены отдельно. Completion Review не означает заполненность: завершённый пустой разбор показывает ноль заполненных полей. Недельные цели не имеют фиктивного процента выполнения.
3. **Торговля и процесс.** Существующие KPI в сетке 2×2, 30 дней и все торговые счета. До трёх последних закрытых сделок той же выборки. Unknown отличается от известного нуля. Неполные R/оценки/результаты сопровождаются известным количеством записей. Полное покрытие не повторяется под каждой карточкой. Общие подробности и источник сохранены.
4. **Прогресс AYRA.** Последние достижения с существующей authority; loading/transfer pending не превращаются в отсутствие достижений. Pending review отличается от подтверждённого состояния. Квесты и личные цели раскрываются компактно; функциональность и награды не удалены и не изменены.

## Источники истины

| Значения | Источник |
|---|---|
| Уровень, XP, Coins | Сохранённый GameContext и существующий xpForNextLevel; тот же баланс, что в CoinsTab. Не сумма coinLog и не lifetime earnings |
| Достижения | recentAchievementViews / achievementViews с действующими local/server состояниями |
| Дневной план и неделя | planDayFactsV1, planPeriodFacts, weekPlanFacts, Evidence 1.1 |
| Торговля и процесс | profileJournalEvidence → reportTrades, dashboardFinance, dashboardOutcomes, executionEvidence |
| Последние сделки | Три последние записи из той же закрытой 30-дневной выборки, значения R из существующей finance-проекции |
| Квесты и личные цели | todaysQuests(gameState, gameDay), completedQuestsToday, customGoals |

Нового Discipline Score, весов, финансовых формул, начислений или прогноза прогресса нет. Самооценка и игровые задания не подменяют объективные торговые факты. Локальные записи не выдаются за брокерскую верификацию.

## Минимальное подключение weekPlans

JournalContext.refresh читает getWeekPlans один раз и помещает результат в тот же snapshot с owner/generation, что и Trades/Day Plans. Поле опционально для обратной совместимости старых потребителей: отсутствующее поле означает неизвестный источник, пустой массив — известное отсутствие недельного плана.

profileOverviewPlan — только композиция существующих Plan Facts за сегодняшний день и текущую неделю. Данные показываются после тех же readiness/owner/generation/timezone checks. Нового хранилища, RPC, cloud schema, очереди сохранения или бизнес-логики Plan нет. Будущие/удалённые дневные планы исключаются существующим Plan Facts; дни до конца недели не считаются пропусками.

Statistics продолжает использовать прежний вариант JournalActivity. Compact включён только в Overview. CharacterStage, Figure, одежда, вращение, анимации, SlotPicker, шесть вкладок, Profile page/layout и scroll hook не изменены.

## Навигация

- Coins и Statistics: существующие URL Profile, scroll:false.
- Daily Plan: существующая ссылка tab=plan с date по timezone профиля.
- Reports/Trades/Quests/достижения/редактор/социальные списки: действующие переходы.
- Прямые ссылки на режим Week и подраздел Process не добавлялись. Reports сохраняет собственные фильтры; совпадение чисел подразумевает одинаковый период/счета, а не автоматический перенос default All time в Profile.

## Проверки

- 140 targeted unit/integration — PASS: новый Overview, ready/unknown/known-zero, пустой завершённый Review, недельные источники, DST/границы недели, owner/generation, чтение другого устройства, read-only purity; существующие Reports/finance/Profile, Evidence Context, Reports → Process, i18n и storage scanners.
- 40 существующих mock-auth Profile E2E — PASS: шесть вкладок, исходная сцена и управление, редактирование, несохранённые изменения, социальные списки, прокрутка/Back/Forward/reload, J3-C.
- 10 новых mock-auth Overview E2E — PASS: RU/EN × 360/390/768/1024/1440, KPI 2×2, длинные имя/инструмент, неполные R/оценки, known zero checklist, завершённый пустой Review, неделя без процента, future/deleted/old records, источники XP/Coins, работа переходов и неизменность Game/Journal после просмотра и навигации.
- 2 fake-Supabase Profile E2E — PASS: недельный план A доступен на двух устройствах, offline/reconnect, A → Guest → B → A; чужая неделя не показывается, позиция Statistics изолирована.
- TypeScript и ESLint — PASS, существующие lint warnings других файлов сохранены.
- Production builds mock-auth и fake-Supabase — PASS; не production deployment.

При проверке cloud-сценария исправлены два тестовых условия: fake cloud-put требует id строки недельного плана; перед программной прокруткой добавлено ожидание фактического tabpanel Statistics. Проверка 600 px и проверки изоляции сохранены, timeouts/retries/assertions не ослаблены.

## Before / After

Сопоставимые снимки main и реализации, один seedJournalV2 и фиксированный момент 4 декабря 2026. Только синтетические данные:

| | До | После |
|---|---|---|
| RU 1440 | [До](screenshots/profile-overview-2/ru-1440-before.png) | [После](screenshots/profile-overview-2/ru-1440-after.png) |
| EN 390 | [До](screenshots/profile-overview-2/en-390-before.png) | [После](screenshots/profile-overview-2/en-390-after.png) |

Дополнительные состояния с заполненным планом/покрытием: [RU desktop](screenshots/profile-overview-2/ru-1440-after-top.png), [EN mobile](screenshots/profile-overview-2/en-390-after-bottom.png).

[Измерения](screenshots/profile-overview-2/comparison.json): RU desktop при одинаковой ширине правой области — 1165 → 1007 px со сделками; пустой — 1193 → 919 px. Измерения относятся только к этим состояниям, не обещают фиксированную высоту при любом содержимом. Сцена остаётся 633.6×702 px на desktop и 358×407 px на mobile 390.

## Границы

Weekly goal achievement остаётся unknown: в модели нет отметок выполнения целей. Оценка процесса — сохранённые оценки пользователя, не новый общий показатель дисциплины. Полноценная переработка Statistics и остальных вкладок остаётся следующим этапом.

Academy AC-4a / PR #266, Auth, XP/Coins, экономика/награды, история, SQL/RLS и production не изменены. Полный CI и Preview проверяются на опубликованном HEAD. До фактического завершения CI статус 7/7 не заявляется. По AGENTS.md после регистрации workflow сообщается PASS/PENDING/FAIL без постоянного polling. Merge выполняет владелец.

## Исправление CI: игровые сутки и раскрытие квестов

Сбой `quests-timezone.spec.ts` воспроизведён на исходном HEAD. Trace и error-context CI #47412395117 показывают: искомая «Подготовка» находится внутри `details[data-testid="overview-quests"]` без атрибута `open`. Компактный блок намеренно свёрнут; игровые сутки уже равны 13 ноября при 12 ноября 20:30 UTC в Asia/Tbilisi.

Тест теперь раскрывает список через `summary`, проверяет `open` и видимость названия внутри этого списка. Дополнительно проверяет дату, уже полученную дневную награду и неизменность XP, Coins и выполненных квестов после просмотра Profile. Аналогичный locator в `quests-hub-ui.spec.ts` также ограничен списком квестов, чтобы не принять одноимённую подпись плана за квест. В тип тестового saved game добавлено существующее поле `lastRewardClaimDate`; приложение не менялось.

Проверки исправления: исходный сценарий отдельно — PASS; смежные Profile/Quests E2E — 68 PASS (включая RU/EN и пять размеров Profile); целевые unit — 23 PASS; TypeScript и ESLint — PASS. Таймауты, retries и проверки игровых суток не ослаблялись. Существующая production-сборка использована для E2E без повторного build, поскольку изменены только тесты и этот отчёт; полный CI запускается на новом опубликованном HEAD.
