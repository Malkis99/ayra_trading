# J3-C — согласованность торговой статистики Profile

База аудита: `7a2af9a8ddd120ae5ab01988d522b17015f22f10`. Scope — read-only представление Profile, без Trading Identity, новой оценки дисциплины или наград.

## Аудит до реализации

Уже существуют Evidence 1.1 (`plan-facts.ts`), tagged snapshot/readiness J3-B (`context.tsx`, `evidence-context.ts`), финансовые проекции Reports (`reportTrades`, `dashboardFinance`, `dashboardOutcomes`) и обработка сохранённого Process Score (`executionEvidence`). Их вычисления не переписываются.

Подтверждённые расхождения:

| Проблема | Доказательство до исправления | Исправление потребителя |
|---|---|---|
| Будущие открытия в периоде | `calculateJournalStats` проверяет только `now - opened <= periodMs`; future 2027 при asOf 2026 включается. Unit воспроизводит | Строгие instants, `asOf` и календарные границы существующих Reports/Evidence |
| Отсутствующий R превращается в 0 | Единственная запись без `rMultiple` даёт legacy `periodRResult=0`. Unit воспроизводит | `dashboardFinance` оставляет null; известная часть результата несёт known/total |
| Отсутствие отметок выглядит дисциплиной | Overview использует `calculateKpis.cleanDays`; неоценённая сделка без тегов даёт 1 «чистый день» | Удалена только эта карточка Profile, без изменения legacy-функции/производителей RPG |
| Разные периоды блоков | Overview — all-time; Stats Journal — фиксированные rolling 30d по открытию; PlanProgress — выбранный период | Явный контракт ниже, единый компонент в обеих вкладках |
| Серия зависит от устройства | Legacy `openedAt.split('T')[0]` и device-local Date | Profile-calendar keys из Evidence; серия активности, не дисциплины |
| Нет acquisition gate у старого Profile PlanProgress | Прямое чтение массивов без owner/generation/readiness | Переиспользован gate J3-B, выделенный в общий hook без изменения условий |

Регрессии воспроизведены синтетическими тестами, не наблюдением реальных пользовательских данных. Legacy `lib/stats.ts` и `lib/journal/overview.ts` не изменены: это предотвращает побочные изменения игровых/других потребителей.

## Подтверждённый scope и периоды

- Overview: **30 календарных дней**, включая текущий день профиля. Это осознанная методология Profile, не перенос default «Всё время» из Reports.
- Statistics: существующий переключатель 7/30/90/all управляет новым торговым блоком; default **30d**. Характеристики персонажа сохраняют прежнюю отдельную методологию.
- Все торговые счета **текущего пространства владельца**. Это не объединение разных пользователей; отдельного broker-account picker в Profile не добавлено.
- Финансовые показатели и сохранённые оценки процесса: закрытия в периоде по `closedAt`, как в Reports. Будущие открытия также не становятся историческими финансовыми результатами при противоречивом старом `closedAt`.
- Plan, подготовка, Review и открытия: существующие факты по календарным дням в profile timezone, с `asOf`. Старое открытие с закрытием сегодня может войти в финансовую часть и не войти в открытия периода — это разные события, а не расхождение формул.
- Полностью неизвестный R/Process Score отображается «—»; сохранённый 0 остаётся 0. Частичный результат в R — только сумма известных значений с видимой подписью known/total; это не полный итог выборки.
- Средняя оценка процесса — только сохранённые finite 0…100. Пустые rule checks не дают 100%; ручные оценки не доказывают объективное соблюдение риска.
- Счётчики Plan/подготовки/завершённого Review переиспользуют Evidence 1.1. Отметка завершения Review не означает качество заполнения; legacy followedPlan=yes не превращается в явное подтверждение.
- Серия в раскрытии — календарные дни с записанными открытиями до сегодня/вчера, ограниченная выбранным периодом. Не даёт Discipline/XP/Coins и не доказывает качество торговли.

## Архитектура и UI

`useEvidenceSource` выделяет существующие условия из ReportsPlanActual: acquisition owner/generation, ready/space/profile/cloud flags и timezone. Reports использует тот же hook с прежними фильтрами, названиями и asOf. Auth и sync engine не изменены.

В Cloud-фикстуре обнаружено копирование живой аренды синхронизации (`ayra_sync_lease`) из browser storageState исходной вкладки на независимое устройство. До истечения 15s аренды новый engine корректно не начинал обмен; это превышало обычное 5s ожидание readiness. Для независимого устройства исключается только этот coordinator, все торговые записи и Auth state сохраняются. Таймауты и политика аренды не меняются. Гипотеза об изменении lifecycle подписки не подтвердилась и такое изменение отменено: Journal Context, Auth и sync engine остаются неизменными.

`profileJournalEvidence` — чистый read-only adapter. Он не читает storage сам, не подписывается на события и не имеет writer/reward dependencies. Необходим owner-tagged snapshot; передача старой генерации даёт loading/null, не нули. Данные обновляются через существующие refresh/storage/cloud notifications.

`JournalActivity` заменяет старые Profile trading/Plan blocks. Четыре карточки: закрытые сделки, R, Win Rate, сохранённая оценка процесса; компактная строка Plan/подготовки/Review. Методология, серия активности и ручные оценки — под одним раскрытием. Нет новых технических полей, рейтингов или верхней навигации. RU/EN, existing AYRA tokens и focus-visible.

При offline/pending/conflict показана доступная сохранённая копия с явной подписью незавершённой синхронизации. Она не объявляется полным облачным набором. Loading и invalid context не рендерят статистические нули.

## Проверки и диагностированные ограничения тестов

Целевые unit/integration покрывают независимый контроль Reports, known0/unknown/partial R, score0, legacy Review, plan history unknown, future/deleted/open/imported, несколько broker accounts, owner/generation и invalid timezone, DST fold/gap и календарную границу 30d. Интеграция реального LocalStorage repository: Guest → A → B → Guest → A, одинаковые IDs, внешний storage event и отсутствие записей Journal/Game при чтении.

Mock-auth: новый J3-C RU/EN ×360/390/768/1024/1440; Overview/Stats и all/30d, partial R, score0, timezone профиля New York при устройстве Tokyo, reload/offline, неизменность торговых записей и XP/Coins/Achievements/Chronicle. Дополнительно прежние Profile и J3-B Reports E2E.

В прежнем `profile.spec.ts` независимо воспроизведён сбой Escape на точном main: после click «Редактировать» тест немедленно посылал Escape до окончания асинхронного перехода. Добавлено ожидание URL и видимой формы перед Escape/browser Back. Assertions, таймауты и retries не ослаблены; код редактора не изменён. Адресный повтор прошёл. Это исправление синхронизации теста, не заявление об исправлении Auth.

Результаты локальных проверок:

- 141 unit/integration PASS (12 файлов).
- J3-C mock-auth RU/EN × пять ширин: 10/10 PASS. Прежние Profile: все 17 сценариев прошли, включая адресный повтор Escape; J3-B Reports: 10/10 PASS.
- Новые fake-Supabase Profile: 2/2 PASS — два устройства, offline/reconnect, A → Guest → B → A и сохранность серверных записей. Reports advanced: PASS.
- Пять прежних Auth logout-race сценариев проверены временной копией с единственной заменой локального fake-порта 54329 → 54369. Четыре прошли сразу; один пересёкся с Profile logout и увидел лишние записи в общем fake-log. Последовательный адресный повтор PASS. Исходный Auth spec не изменён.
- TypeScript, ESLint и production builds mock-auth/fake-Supabase: PASS. Прежние lint warnings вне scope не скрыты.

Полный CI и SHA фиксируются в Draft PR. По AGENTS.md: один полный CI, подтверждение запуска и остановка без polling; локальные результаты не выдаются за GitHub CI.

Скриншоты: `docs/screenshots/j3c/ru-390.png`, `docs/screenshots/j3c/en-1440.png`.

## За пределами J3-C

Нет изменений финансовых формул Reports, сохранённых score snapshots, проп-правил, Plan persistence, Auth/RLS/cloud schema, SQL, реальных исторических данных, XP/Coins, Character, Chronicle, достижений/производителей наград. Academy #262, Market и Notifications не изменяются. Никаких миграций, production deploy или merge.

Историческая версия плана/риска, которой нет в записи, остаётся Unknown. Наличие Plan, успешный PnL и отсутствие тегов не доказывают соблюдение правил. Изолированный fake-Supabase подтверждает сценарии клиента, но не заменяет проверку доступности реального облака. Новая Trading Identity и любые интеграции наград требуют отдельного этапа.
