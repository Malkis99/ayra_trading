# SYNC-02 — Account Lifecycle & Data Epoch

База: `38d1ff022ccb1fa88b899c10a9906223cfc6f644` (main после SYNC-01 #289).
Дата: 10.12.2026. Статус: серверный контракт в коде, **не применён к Production**.

## Объём

Подготовлены миграция `0028_sync_account_lifecycle.sql`, ограниченный rollback, read-only `GET /api/sync/control?protocol=1&schema=1`, строгий декодер и защита поздних ответов. Реализация опирается на принятые [архитектуру](automatic-cross-device-sync-architecture.md), [матрицу](automatic-cross-device-sync-fields.csv) и [SYNC-01](sync-01-foundation-implementation.md).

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
- `captureControlRead/controlReplyBelongs` сохраняют существующие auth/space generations, project, наблюдавшиеся epoch/lifecycle. A → Guest → B → A, изменившийся epoch/lifecycle и старый ответ отклоняются. Новая epoch-метаинформация не подтверждает старый доменный ACK. `deleted/resetting` не оживляются поздним active-ответом.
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
