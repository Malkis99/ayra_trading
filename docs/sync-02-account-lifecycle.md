# SYNC-02 — Account Lifecycle & Data Epoch

База: `38d1ff022ccb1fa88b899c10a9906223cfc6f644` (main после SYNC-01 #289).
Дата: 10.12.2026. Статус: серверный контракт в коде, **не применён к Production**.

## Объём

Подготовлены миграция `0028_sync_account_lifecycle.sql`, ограниченный rollback, read-only `GET /api/sync/control?protocol=1&schema=2`, строгий декодер и защита поздних ответов. Реализация опирается на принятые [архитектуру](automatic-cross-device-sync-architecture.md), [матрицу](automatic-cross-device-sync-fields.csv) и [SYNC-01](sync-01-foundation-implementation.md).

Номер 0028 проверен по актуальному main: последний migration-файл 0027; 0025 находится в `supabase/review`. Открытых PR при проверке не было. Номера соседних миграций не изменялись.

## SQL/RLS diff

| Объект | Назначение / права |
|---|---|
| `sync_internal.environment` | Единственная привязка к доверенному backend origin, protocol/schema versions. Изначально пустая; нет автоопределения из запроса. UPDATE/DELETE запрещены триггером. API-роли не читают и не изменяют |
| `sync_internal.account_control` | `user_id` → `auth.users ON DELETE CASCADE`, project FK, bigint `data_epoch`, schema version, пять lifecycle. SELECT только собственного UID через RLS; ни у одной API-роли нет INSERT/UPDATE/DELETE |
| `public.sync_account_control` | Только authenticated; UID из существующего `auth.uid()`. Не принимает UID, не создаёт запись. Возвращает безопасную метаинформацию; существующий deletion marker даёт effective `deleted` |
| `sync_internal.lock_account` | Owner-only helper для будущих SECURITY DEFINER доменных RPC. Проверяет environment/protocol/schema, deletion, текущий epoch и active; держит блокировку до конца транзакции. API-роли не могут вызвать |
| Invariants | Нельзя менять владельца/project/schema, уменьшать или произвольно менять epoch. Вход в resetting требует ровно следующего epoch; deleted терминален. Проверки защищают метаданные, не исполняют reset |
| Deletion coverage | Миграция вызывает существующий `account_deletion_protect_all()`. Новый personal table имеет RLS, guard и cascade; прежние функции удаления не заменены |

Миграция не добавляет пользователя, не активирует старый GameState, не включает экономику. Отсутствие control-записи — `sync_control_missing`, не разрешение создать пустой аккаунт. Lifecycle по умолчанию `migration_required`, не `active`.

### Привязка окружения

`syncProjectForBackend` вычисляет `sb_` + SHA-256 нормализованного origin **серверной конфигурации** Supabase. Разные backend origins/локальные порты получают разные identities; завершающий `/` не меняет identity. Credentials, path, query/hash и удалённый plain HTTP отвергаются. Это идентификатор окружения, не секрет и не замена Auth.

В будущем deployment runbook должен отдельно получить этот ключ из проверенной конфигурации и привязать пустую environment-таблицу. Сейчас никакая привязка в Production не выполнена. После клонирования БД нельзя включать адаптеры с чужой binding; несовпадение даёт отказ. Ни request headers, ни клиентский UID/project не задают binding.

### Порядок блокировок и обязательства SYNC-03

1. Взять **shared** существующую `account_deletion_lock_key(uid)`; deletion_BEGIN использует exclusive той же блокировки.
2. Заблокировать account_control `FOR UPDATE` и проверить текущую строку/epoch/lifecycle.
3. В **этой же транзакции** проверить доменные права и CAS, выполнить запись, receipt и cursor.
4. ACK — только после commit. Перед replay повторить lifecycle/epoch проверку.

Нельзя вызывать guard отдельным HTTP/preflight-запросом и затем писать другой транзакцией. Будущий привилегированный переход lifecycle обязан брать locks в том же порядке; произвольный admin UPDATE не является публичным протоколом.

Доказательства проверены на реальных независимых соединениях в Read Committed. После ожидания `FOR UPDATE` проверяется новая строка; при иных isolation levels возможен serialization failure, который нельзя превращать в успех. Основание: [PostgreSQL 16 — Explicit Locking](https://www.postgresql.org/docs/16/explicit-locking.html), [Transaction Isolation](https://www.postgresql.org/docs/16/transaction-iso.html).

## Серверный и клиентский контракты

- Route использует существующие `createSupabaseServerClient` и `verifiedSessionUser`; RPC идёт тем же session-клиентом, без service key. Ответ сверяется с проверенным UID и доверенным project.
- Ответы не кешируются (`no-store`, Vary Cookie/Authorization). Недоступный RPC/схема, ошибка Auth/сети, чужой или несовместимый ответ не создают фиктивный control. Детали SQL/токены не возвращаются.
- Декодер принимает только известные версии/состояния и полный конверт. bigint передаётся строкой, включая известный `"0"`; unknown не подменяется нулём.
- `captureControlRead/controlReplyBelongs` сохраняют существующие auth/space generations, project, серверную controlRevision вместе с epoch/lifecycle. A → Guest → B → A и старые версии отклоняются; новое состояние оценивается по монотонной revision. Новая epoch-метаинформация не подтверждает старый доменный ACK. `deleted/resetting` не оживляются поздним active-ответом.
- Новый coordinator пока не подключён. Принятие control metadata само по себе не разрешает применение snapshot или изменение данных.

## Проверки

Локальный PostgreSQL **16.16**, отдельный Docker container `ayra-sync02-postgres`, loopback и синтетическая throwaway DB. Без `.env`, удалённых БД или Production credentials.

- Production-shaped migration chain, включая подготовленную 0028: PASS.
- Старые SQL account-deletion/reauth, risk-write/deletion race и coverage: PASS.
- RLS: A видит только A; B не раскрывается. INSERT/UPDATE/DELETE и внутренний guard недоступны API-ролям; anon/service-role не вызывают публичный read RPC: PASS.
- Один UID/два независимых соединения; writer до barrier, barrier до writer; текущий/старый epoch; lock timeout и rollback без частичной записи; отказ записи после deletion_BEGIN; cascade и сохранность B: PASS.
- `scripts/test-sync-lifecycle-postgres.sh` включён в существующий обязательный `db-concurrency` через `test-deletion-production-chain.sh`. Workflow, matrix, таймауты и assertions не ослаблены.
- PGlite migration suite проверяет 0028/RLS также на полной Q4-цепочке. Это дополнительная проверка схемы, не замена реальной конкурентности.
- Unit/API/scope/storage/source-scanner/deletion: **141/141 PASS**, 10 файлов (`npx vitest run lib/sync lib/account-deletion/handler.test.ts lib/storage/storage-access.test.ts lib/economy-scope.test.ts source-scanner.test.ts --reporter=dot`).
- `npx tsc --noEmit`, `npm run lint`, `npm run build`: PASS. Прежние lint warnings вне diff, правила не ослаблены.
- Authenticated Playwright `sync-control.spec.ts`, `auth-logout-race.spec.ts`, весь `account-deletion.spec.ts`: **35/35 PASS**, 6,6 минуты. Реальный Chromium + существующий локальный fake Supabase; read-only API/Guest/incompatible client/missing RPC, A → Guest → B, поздние profile/session сообщения, две вкладки/устройства, deletion/reauth, offline, недоступный chunk, ошибки IDB и сохранность чужих данных. Без retries/увеличения timeout.
- Миграция повторно применена при наличии control-строки без её изменения; реальный PostgreSQL подтвердил отказ down-файла после provisioning. Проверки барьеров ожидают наблюдаемые состояния `pg_stat_activity`/Lock и явные SQL-маркеры; задержки не подменяют результат проверки.
- UI не меняется; новые screenshots и UI redesign не требуются.
- Полный GitHub CI запускается на опубликованном точном HEAD. После регистрации запуска — ссылка и фактический статус, без polling по AGENTS.

## Rollback и применение

**Никакой SQL к Production не применялся.** Нет feature flag changes, Factory Reset, миграции пользовательского состояния или удаления реальных данных.

Down-файл отказывается работать, если environment или account_control уже содержат строки. После provisioning нельзя терять epoch/control ради rollback и затем повторно создавать старое поколение. Для такого случая необходим отдельный forward-recovery plan и разрешение владельца. Down-файл не восстанавливает старые epochs, баланс или ledger.

## Ограничения и зависимости

- Это не общий автоматический sync. Старые Journal/Game/Q4 writers не подключены к barrier; риск concurrent overwrite Journal остаётся P0. Без полного охвата writers будущий Factory Reset включать нельзя.
- Нет endpoint provision/activate/reset, новой системы Auth, ledger, receipts/change feed, outbox или bootstrap. Новые аккаунты и clean-start будут подключены отдельными этапами с серверной eligibility.
- SYNC-03 должен закрыть доменные транзакции, права, CAS, receipts/hash/replay/cursor и реальную атомарность. Для Journal необходим отдельный изолированный CAS diff и закрытие обходного REST writer.
- Epoch защищает только consumers, соблюдающие контракт; серверная проверка и generation guard обязательны вместе. UUID разных окружений без правильной project binding не объединяются.
- Application production rollout требует отдельного ревью SQL/RLS/Auth/deletion, точного runbook и разрешения. Автор не является финальным независимым рецензентом.

Journal/финансовые формулы/XP/Coins/награды/Prop Rules/PLAN2-W не изменялись.

## Исправления после ревью 11.12.2026

Исходный HEAD `2056709` имел две подтверждённые ошибки: сравнение только epoch/lifecycle не задавало порядок control-ответов, а down-файл проверял пустоту до получения конфликтующих table locks. Оба исправления остаются в SYNC-02; reset/provision/activate API и SYNC-03 не добавлены.

### Версионирование control metadata — protocol 1 / schema 2

- `control_revision` — PostgreSQL bigint, начальное значение устанавливает серверный BEFORE trigger. Переданное provisioner значение не является источником версии. Произвольный UPDATE revision отвергается.
- Изменение lifecycle или epoch увеличивает revision ровно на один в той же транзакции/row lock. No-op сохраняет revision; abort откатывает состояние и revision вместе. Overflow останавливает транзакцию; нет wraparound или Number conversion.
- `dataEpoch` — поколение данных, `controlRevision` — порядок metadata в рамках всей жизни control-строки. Reset не обнуляет revision и не удаляет control. Старый epoch отвергается даже при большей revision.
- Wire RPC возвращает оба bigint как строки. Обязательное новое поле изменяет control schema с 1 на **2**. API/RPC/decoder отвергают прежнюю schema 1 и неизвестные версии; transport protocol SYNC-01 остаётся 1.
- Этот migration-файл ещё не применялся в Production. Исправленный кандидат 0028 предназначен для свежего применения; уже применённый старый кандидат schema 1 нельзя считать автоматически обновлённым: для него требуется отдельный review/forward migration, без потери epoch metadata.
- `SyncOwnerContext.controlRevision` — подтверждённая серверная revision либо `null`. Неизвестный control представляется только согласованной тройкой `epoch=null, revision=null, lifecycle=unknown`. Координатор должен устанавливать epoch/revision/lifecycle атомарно.
- Generation/project/UID fences сохранены. Из нескольких ответов допускается только revision не старше уже установленной и наблюдавшейся при запросе. Равная revision допустима только при идентичных metadata. Поэтому идентичный replay принимается, а противоречивый — нет.
- Новая revision разрешает `resetting → active` при неизменном epoch. Старый active не может заменить более новый migration_required. Deleted терминален независимо от более высокой revision/epoch ответа.

### Существующий Account Deletion

Read-time подмена active на deleted больше не используется: это дало бы два lifecycle с одной revision. Узкий owner-only BEFORE INSERT trigger на существующей `account_deletions` берёт прежний deletion lock, переводит существующий control в deleted и повышает revision **до** появления marker, в одной транзакции с ним. Старые 0027 guards сохраняются. Повтор `account_deletion_begin` не повышает revision снова. Если control отсутствует, удаление идёт прежним путём без создания control. Новая функция не является API и не стирает прогресс.

RPC при обнаружении несовместимых старых metadata/marker отказывает, а не выдумывает revision. Auth/reauth, Storage erase и Q4 не заменены.

### Матрица переходов для будущих привилегированных writers

Это контракт предусловий, **не реализация перечисленных операций**. SQL trigger сейчас обеспечивает версии, epoch/identity invariants и терминальность; он не заменяет доменную проверку допуска перехода. API-роли по-прежнему не имеют mutation grants.

| Переход | Обязательное предусловие | Epoch / revision |
|---|---|---|
| Нет control → migration_required / clean_start_required | Будущий server provisioner определил существующий UID и подходящий режим; отсутствие browser cache не является доказательством нового аккаунта | Серверная инициализация, revision 0 |
| Нет control → active | Сервер доказал eligibility нового аккаунта и создал согласованный baseline без наград; не перенос локального баланса | Серверная инициализация, revision 0 |
| migration_required → active | Серверная миграция/eligibility завершена и проверена, соблюдены существующие Q4 ограничения; не клиентское подтверждение | Epoch тот же, revision +1 |
| migration_required → clean_start_required | Явно утверждён отдельный clean-start путь; ничего ещё не удалено | Epoch тот же, revision +1 |
| active → migration_required | Сервер обнаружил обязательную миграцию/несовместимость, writers блокируются; не произвольное клиентское переключение | Epoch тот же, revision +1 |
| active / migration_required / clean_start_required → resetting | Отдельное разрешение на reset, полный охват writers, блокировка старых путей, сохранность Journal согласно отдельному контракту | Epoch строго +1, revision +1 |
| resetting → active | Все обязательные шаги reset завершены/подтверждены; crash/partial cleanup не считаются завершением | Epoch тот же, revision +1 |
| Любое незавершённое удалением состояние → deleted | Прежний подтверждённый Account Deletion; атомарный marker + metadata | Epoch тот же, revision +1 |
| Незавершённое состояние → то же состояние | Идентичный retry/no-op; не повторное выполнение reset/наград | Epoch/revision без изменений |
| deleted → любое состояние | Запрещено; повторное чтение идентичных metadata допустимо без UPDATE | Не изменяются |

Прочие переходы по умолчанию не должны появляться в будущих RPC без отдельного явно проверенного контракта. В частности, clean_start_required → active не является способом обойти reset, resetting → migration_required не является автоматическим recovery. Никаких новых разрешений на реальные операции эта таблица не выдаёт.

Общий порядок: deletion lock → control row → domain/receipt locks; подтверждённый UID и binding из доверенного контекста. Нельзя передавать клиентскую revision в UPDATE, пересоздавать control с меньшими счётчиками, писать после отдельного preflight или использовать timestamp как порядок.

### Конкурентный rollback

Down-файл сначала получает DDL-lock `auth.users` (удаление FK всё равно требует parent-table lock), до захвата дочерних таблиц. Затем дожидается текущих INSERT в account_deletions через `SHARE ROW EXCLUSIVE`, чтобы удаление metadata-trigger не образовало цикл с его control lock. Затем берёт `ACCESS EXCLUSIVE` сначала на environment, затем на account_control **до** любых проверок пустоты и DROP. Locks живут до commit/abort. Provisioner обязан сначала проверить/заблокировать свой auth.users row в транзакции eligibility, затем идти environment → account_control. Это избегает обратного порядка FK-parent/child locks. Down — только согласованная maintenance-операция: на короткое время блокирует Auth, предел ожидания прежний 5 секунд; не онлайн-механизм приложения.

- Provisioning первым: rollback ожидает его commit, видит данные и отказывает; epoch и схема сохранены.
- Rollback первым: provisioning ожидает, затем получает ошибку отсутствующей схемы; успешного подтверждения сохранения нет.
- Реальный прежний lock timeout 5 секунд: транзакция down откатывается целиком, функции/trigger/tables и данные сохраняются.
- Пустая схема: down удаляет только свой контракт, включая metadata-trigger удаления; существующий Account Deletion остаётся.

Регрессии `scripts/test-sync-rollback-postgres.sh` выполняются независимыми PostgreSQL-соединениями из прежнего обязательного db-concurrency job. Блокировки наблюдаются через pg_stat_activity/Lock; test marker только приостанавливает транзакцию после реальных LOCK TABLE, остальные down statements не подменяются. Timeout не увеличен, workflow не изменён.

### Проверки исправленного HEAD

- TypeScript, ESLint и production build: PASS; прежние lint warnings вне diff.
- Целевые unit/API/scope/storage/deletion: **153/153 PASS**, 10 файлов. Покрыты все восемь запрошенных control-регрессий, schema 1 отказ и точный bigint API round-trip.
- Migration suite: PASS на Production-shaped и полной Q4-цепочке, включая новый deletion metadata trigger, ACL, atomic revision/abort/retry и rollback/reapply.
- Реальный PostgreSQL 16.16: PASS для write/reset barrier, обоих порядков rollback/provisioning, прежнего 5s timeout, пустой схемы, обоих порядков rollback/deletion и сохранения действующего deletion контракта.
- Authenticated Playwright (весь account-deletion, auth-logout-race и sync-control): **35/35 PASS**, 3,9 минуты. Первая локальная попытка остановилась ДО тестов из-за одновременно запущенных Next-сборок и исчезнувшего generated type-файла. Последовательный запуск прошёл без изменения исходников, retries или timeout.
- Production SQL/flags/reset/автоматический sync не запускались. Временные БД удалены. Полный CI и Preview на опубликованном HEAD фиксируются в PR; по AGENTS после регистрации запуска нет polling.
- Готово к независимому ревью Claude; автор не является финальным рецензентом. Особое внимание: серверные счётчики, atomic deletion marker, schema 2 и DDL lock order. Это не разрешение на merge/Production.
