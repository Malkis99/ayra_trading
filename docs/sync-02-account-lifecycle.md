# SYNC-02 — Account Lifecycle & Data Epoch

База: `38d1ff022ccb1fa88b899c10a9906223cfc6f644` (main после SYNC-01 #289); ветка обновлена merge актуального main `e9f336e` (#301).
Даты: 10.12.2026 (первая версия), 11.12.2026 (исправления ревью), 13.12.2026 (hardening по независимому аудиту).
Статус: серверный контракт в коде, **не применён к Production и к удалённому Supabase**.

## Объём

Миграция `0028_sync_account_lifecycle.sql`, ограниченный rollback, read-only `GET /api/sync/control?protocol=1&schema=2`, строгий декодер и защита поздних ответов. Опирается на [архитектуру](automatic-cross-device-sync-architecture.md), [матрицу](automatic-cross-device-sync-fields.csv) и [SYNC-01](sync-01-foundation-implementation.md).

Номер 0028 проверен по актуальному main `e9f336e`: последний migration-файл main — 0027; 0025 находится в `supabase/review`. Main после базы не менял миграции, `lib/sync` и Account Deletion.

Нет reset/provision/activate API, нет SYNC-03, нет автоматического sync. Journal/финансовые формулы/XP/Coins/награды/Prop Rules/Auth/Storage не изменялись.

## Инварианты (обеспечивает база данных)

| # | Инвариант | Как обеспечен |
|---|---|---|
| I1 | `data_epoch` и `control_revision` выдаёт только сервер | Нет DEFAULT; BEFORE INSERT/UPDATE trigger `control_invariants` отвергает переданное значение (`sync_epoch_server_only`, `sync_control_revision_server_only`) и берёт его из sequence |
| I2 | Счётчики никогда не возвращаются назад — даже после пересоздания строки | Две глобальные sequences `sync_internal.data_epoch_seq` и `control_revision_seq` (без CYCLE, недоступны API-ролям). Новая строка, новый reset и новая revision всегда выше всех когда-либо выданных значений |
| I3 | Строка живого аккаунта не удаляется | BEFORE DELETE trigger `control_delete_guard`: DELETE разрешён только когда auth-пользователя уже нет (каскад `ON DELETE CASCADE` удаления аккаунта). Иначе `sync_control_delete_forbidden` |
| I4 | Таблицы sync не очищаются TRUNCATE | BEFORE TRUNCATE statement triggers на `environment` и `account_control`. Они срабатывают и для таблиц, достигнутых через `TRUNCATE ... CASCADE` (в т.ч. `TRUNCATE auth.users CASCADE`) |
| I5 | Environment-привязка неизменна | UPDATE/DELETE trigger + TRUNCATE trigger |
| I6 | `deleted` ⇔ маркер существующего Account Deletion | `deleted` никогда не хранится: INSERT/UPDATE в `deleted` отвергается (`sync_deleted_requires_account_deletion`). Read RPC выводит `deleted` из `public.account_deletions` |
| I7 | После маркера строка заморожена | Guard из 0027 (`tr_account_deletion_guard_user_id`) запрещает INSERT/UPDATE строк удаляемого аккаунта. Read возвращает `deleted` с revision = замороженная revision + 1 |
| I8 | Revision однозначно определяет metadata | Выданные revisions чётные (INCREMENT 2), выведенная revision deleted нечётная: они никогда не совпадают. Пара (lifecycle, epoch) меняется ⇒ новая revision; no-op её не меняет; abort откатывает состояние (значение sequence просто пропускается) |
| I9 | Reset выдаёт новый epoch | Вход в `resetting` из другого состояния — epoch из sequence (строго выше любого выданного); в остальных переходах epoch неизменен |
| I10 | Identity неизменна | `user_id`, `project`, `schema_version` нельзя изменить |
| I11 | Барьер и lifecycle работают только в READ COMMITTED | `sync_internal.require_read_committed()` первым действием в `lock_account`, `sync_account_control` и trigger `control_invariants`. Иной уровень → `sync_isolation_unsupported` (SQLSTATE `0A000`) до любой блокировки, чтения и записи |

## Поддерживаемая изоляция

**Поддерживается только READ COMMITTED** (уровень PostgreSQL по умолчанию; PostgREST/Supabase RPC по умолчанию выполняются в нём).

Почему: барьер упорядочивает работу advisory- и row-блокировками, а затем должен прочитать то, что зафиксировал держатель блокировки (маркер удаления, новый epoch). В READ COMMITTED каждый оператор функции получает новый snapshot. В REPEATABLE READ и SERIALIZABLE snapshot фиксируется первым запросом транзакции: блокировка лишь упорядочивает выполнение, но не обновляет snapshot. Воспроизведено на PostgreSQL 16: транзакция A (REPEATABLE READ) берёт snapshot; B создаёт маркер удаления и фиксирует; A вызывает `lock_account` со старым epoch, и прежний код **разрешал запись**.

Решение — fail-closed контракт, а не скрытое изменение уровня. Уровень уже начатой транзакции изменить нельзя, поэтому helper отказывает сам, до блокировок. Это относится к:
- `sync_internal.lock_account` — барьер записи;
- trigger `control_invariants` — любой INSERT/UPDATE `account_control` (provisioning, reset, смена lifecycle): guard 0027 со старым snapshot не увидел бы маркер;
- `public.sync_account_control` — чтение: старый snapshot мог бы отдать active после подтверждённого удаления.

Каскадное удаление (`DELETE auth.users`) не ограничено: удалить данные можно при любом уровне.

### Требования к будущим SYNC-03 writers

1. Транзакция — READ COMMITTED. Не выполнять `SET TRANSACTION ISOLATION LEVEL …` выше; не вызывать барьер из транзакций REPEATABLE READ/SERIALIZABLE.
2. Первым sync-действием транзакции вызвать `lock_account` (он берёт shared deletion lock и `FOR UPDATE` строки). Никаких доменных чтений для принятия решений до него.
3. Доменная запись, receipt и cursor — в той же транзакции, после `lock_account`. ACK — только после commit.
4. `sync_isolation_unsupported`, `sync_epoch_mismatch`, `sync_account_deleted`, `sync_lifecycle_blocked` — окончательный отказ этой транзакции; повтор только новой транзакцией после нового чтения control.

Гарантии барьера в READ COMMITTED: запись не фиксируется после подтверждённого маркера удаления, со старым epoch после подтверждённого reset или при lifecycle ≠ active. Удаление и reset, начавшиеся во время записи, ждут её commit.

Гарантия I2 — «монотонность для любой записи одного UID». Старый клиент с epoch E и revision R не может снова получить право записи: любая пересозданная запись имеет epoch > E, а ответ — revision > R. Это защищает и от DELETE+INSERT ошибочного provisioner, и от редкого пересоздания auth-пользователя с тем же UUID.

Что база **не** может обеспечить: владелец схемы (postgres/supabase_admin) может отключить триггеры, выполнить `setval` назад или `DROP`. Это не API-путь, а административное действие с полными правами. Его защищают процесс ревью и runbook, а не SQL.

## SQL/RLS

| Объект | Назначение / права |
|---|---|
| `sync_internal.environment` | Единственная привязка к доверенному backend origin, protocol/schema versions. Изначально пустая. Без UPDATE/DELETE/TRUNCATE. API-роли не читают и не изменяют |
| `sync_internal.account_control` | `user_id` → `auth.users ON DELETE CASCADE`, project FK, bigint `data_epoch` и `control_revision`, schema version, lifecycle. SELECT только собственного UID через RLS. Ни у одной API-роли нет INSERT/UPDATE/DELETE/TRUNCATE |
| sequences | `data_epoch_seq` (шаг 1), `control_revision_seq` (старт 2, шаг 2). Нет прав у anon/authenticated/service_role |
| `public.sync_account_control` | Только authenticated; UID — из `auth.uid()`. Не принимает UID и не создаёт запись. **Не берёт блокировку строки**. Если есть маркер удаления — `deleted` с revision + 1 |
| `sync_internal.lock_account` | Owner-only helper для будущих SECURITY DEFINER доменных RPC: environment/protocol/schema, deletion, текущий epoch, active; `FOR UPDATE` до конца транзакции |
| Deletion coverage | Миграция вызывает существующий `account_deletion_protect_all()`. Новая таблица имеет RLS, guard и cascade. **Таблицы Account Deletion не получают sync-триггеров** (в предыдущей версии был `sync_control_mark_deleting` — удалён; при обновлении миграция удаляет его) |

Миграция не создаёт строк. Lifecycle по умолчанию `migration_required`, не `active`. Отсутствие записи — `sync_control_missing`, а не разрешение создать пустой аккаунт.

### Привязка окружения

`syncProjectForBackend` вычисляет `sb_` + SHA-256 нормализованного origin **серверной конфигурации** Supabase. Разные backend origins и локальные порты получают разные identities; завершающий `/` не меняет identity. Credentials, path, query/hash и удалённый plain HTTP отвергаются. Это идентификатор окружения, не секрет и не замена Auth.

Будущий deployment runbook должен отдельно получить этот ключ из проверенной конфигурации и привязать пустую environment-таблицу. Сейчас никакая привязка не выполнена. Ни request headers, ни клиентский UID/project не задают binding.

## Порядок блокировок

| Операция | Порядок |
|---|---|
| Будущая доменная запись (SYNC-03) | 1) shared `account_deletion_lock_key(uid)` → 2) `account_control FOR UPDATE` и проверка epoch/lifecycle → 3) в **той же транзакции** доменные права/CAS, запись, receipt, cursor → 4) ACK только после commit |
| Будущий привилегированный переход lifecycle (reset и др.) | Тот же порядок: shared deletion lock → control `FOR UPDATE` → UPDATE lifecycle (epoch/revision назначает trigger) |
| Запрос удаления (существующий 0023) | exclusive `account_deletion_lock_key(uid)` → INSERT маркера. Sync-объекты не трогает |
| Read `/api/sync/control` | shared deletion lock → **один** MVCC SELECT строки и маркера (без row lock) |
| Удаление auth-пользователя | DELETE `auth.users` → каскад `account_control` (guard видит, что родителя уже нет) |
| Down | `auth.users` ACCESS EXCLUSIVE → `account_deletions` SHARE ROW EXCLUSIVE → environment, account_control ACCESS EXCLUSIVE → проверка пустоты → DROP |

Нельзя вызывать guard отдельным HTTP/preflight-запросом и затем писать другой транзакцией. После ожидания `FOR UPDATE` в Read Committed проверяется новая версия строки. При иных isolation levels возможен serialization failure, который нельзя превращать в успех. Основание: [PostgreSQL 16 — Explicit Locking](https://www.postgresql.org/docs/16/explicit-locking.html), [Transaction Isolation](https://www.postgresql.org/docs/16/transaction-iso.html).

### Почему чтение без `FOR SHARE` безопасно

- **Доменная запись** держит `FOR UPDATE` и shared deletion lock. Read не конфликтует ни с одним из них и возвращает последнее **зафиксированное** состояние. Незафиксированные изменения не видны (MVCC).
- **Reset**: пока он не зафиксирован, read возвращает старые epoch/revision; после commit — новые, с большей revision. Клиент упорядочивает ответы по revision, поэтому запоздавший старый ответ отбрасывается (`controlReplyBelongs`).
- **Удаление**: read берёт shared deletion lock, запрос удаления — exclusive. Поэтому read видит либо «до маркера», либо «после маркера», никогда половину. Строка и маркер читаются одним statement, под одним snapshot. После commit маркера read всегда отвечает `deleted`.
- Единственное ожидание read: пока выполняется сам запрос удаления. Если запрос удаления стоит в очереди за долгой доменной записью, новый read ждёт в той же очереди (порядок lock-очереди PostgreSQL) и затем отвечает `deleted`. Это намеренно и проверено тестом.

## Матрица переходов

SQL обеспечивает инварианты выше. Доменная проверка допустимости перехода — обязанность будущих привилегированных writers.

| Переход | Обязательное предусловие | Epoch / revision |
|---|---|---|
| Нет control → migration_required / clean_start_required | Будущий server provisioner определил существующий UID и подходящий режим; отсутствие browser cache не является доказательством нового аккаунта | Оба из sequences |
| Нет control → active | Сервер доказал eligibility нового аккаунта и создал согласованный baseline без наград; не перенос локального баланса | Оба из sequences |
| migration_required → active | Серверная миграция/eligibility завершена и проверена, соблюдены существующие Q4 ограничения | Epoch тот же, новая revision |
| migration_required → clean_start_required | Явно утверждён отдельный clean-start путь; ничего ещё не удалено | Epoch тот же, новая revision |
| active → migration_required | Сервер обнаружил обязательную миграцию/несовместимость, writers блокируются | Epoch тот же, новая revision |
| active / migration_required / clean_start_required → resetting | Отдельное разрешение на reset, полный охват writers, блокировка старых путей, сохранность Journal | Новый epoch из sequence, новая revision |
| resetting → active | Все обязательные шаги reset завершены и подтверждены | Epoch тот же, новая revision |
| Любое → deleted | **Только** существующий Account Deletion (маркер). Прямой UPDATE/INSERT `deleted` запрещён | Хранимая строка заморожена; read: revision + 1 |
| Состояние → то же состояние | Идентичный retry/no-op | Без изменений |
| deleted → любое | Запрещено (guard 0027 замораживает строку; клиент считает deleted терминальным) | — |
| Пересоздание строки / UUID | Только после каскадного удаления auth-пользователя | Оба счётчика выше всех ранее выданных |

Прочие переходы не должны появляться в будущих RPC без отдельного проверенного контракта. В частности, clean_start_required → active не является способом обойти reset.

## API и клиентский контракт

| Ответ | Когда |
|---|---|
| 200 + AccountControl (без изменений) | Запись есть; тело проверено декодером, UID и project совпадают |
| 400 `invalid_request` | Лишние/повторённые/отсутствующие query-параметры |
| 426 `incompatible_client` | protocol/schema не 1/2 |
| 401 `unauthenticated` | Нет проверенной сессии |
| **404 `control_not_provisioned`** | Новое: RPC ответил ровно `55000 sync_control_missing`. Штатное состояние до будущего provisioner, не сбой. Клиент не повторяет его как временную ошибку и не создаёт локальный аккаунт |
| 503 `sync_unavailable` | Всё остальное: окружение не настроено, миграция не применена (PGRST202), ошибка Auth/сети/RPC, чужой или некорректный ответ |

Совместимость: тело 200 и декодер не изменились. Изменился только код ответа для «нет записи» (раньше 503). Клиентов этого endpoint ещё нет. 404 распознаётся по машинному коду в теле, а не только по статусу.

- Route использует существующие `createSupabaseServerClient` и `verifiedSessionUser`; RPC идёт тем же session-клиентом, без service key.
- Ответы не кешируются (`no-store`, Vary Cookie/Authorization). Детали SQL/токены не возвращаются.
- Декодер принимает только известные версии/состояния и полный конверт; bigint передаётся строкой.
- `captureControlRead/controlReplyBelongs` сохраняют auth/space generations, project и упорядочивание по серверной revision. A → Guest → B → A и старые версии отклоняются. Равная revision допустима только с идентичными metadata. `deleted` терминален. Сравнение — только порядок (не «+1»), поэтому глобальные возрастающие revisions с пропусками совместимы с клиентом без изменений.
- Coordinator пока не подключён. Принятие control metadata не разрешает применение snapshot или изменение данных.

## Rollback

Down отказывается работать, если environment или account_control содержат строки. Control-строка требует environment-строку (FK), а environment нельзя удалить или очистить. Поэтому при пустых таблицах ни одно значение счётчика никогда не было выдано зафиксированной строке, и удаление sequences не позволяет старым значениям вернуться. После provisioning нужен отдельный forward-recovery plan, а не down.

Обновление с pre-release кандидата (предыдущий HEAD этого PR, если его где-то применяли): миграция сохраняет строки, снимает DEFAULT, поднимает sequences выше сохранённых значений и удаляет старый trigger на `account_deletions`. Хранимый `deleted` с маркером остаётся замороженным. Хранимый `deleted` **без** маркера останавливает миграцию (`sync_deleted_without_marker_requires_forward_review`) без изменений. Проверено на реальном PostgreSQL (см. ниже), в CI не входит: файл старого кандидата есть только в истории git.

## Проверки (HEAD hardening)

Локальный PostgreSQL **16.16** в отдельном Docker container, loopback, синтетические throwaway DB. Без `.env`, удалённых БД или Production credentials.

| Проверка | Результат |
|---|---|
| `npx tsc --noEmit`, `npm run lint`, `npm run build` | PASS (прежние lint warnings вне diff) |
| Все unit-тесты | 290 файлов, **2997 PASS**, 1 skipped |
| Целевые unit (`lib/sync`, economy-scope, account-deletion handler, source-scanner, storage-access) | 10 файлов, **161/161 PASS** |
| PGlite migration suite (`node scripts/test-migrations.mjs`): Production-shaped и полная Q4 цепочка, down → up | ALL PASS |
| Реальный PostgreSQL: `scripts/test-deletion-production-chain.sh` → `test-sync-lifecycle-postgres.sh` → `test-sync-reads-postgres.sh` → `test-sync-isolation-postgres.sh` → `test-sync-rollback-postgres.sh` (обязательный CI job `db-concurrency`) | **27/27 PASS**, включая account deletion/reauth, risk race, coverage |
| Изоляция, две сессии (`test-sync-isolation-postgres.sh`) | REPEATABLE READ со старым snapshot после удаления — отказ без записи; SERIALIZABLE — отказ; READ COMMITTED после подтверждённого удаления — `sync_account_deleted`; READ COMMITTED после подтверждённого reset — `sync_epoch_mismatch`, новый epoch пишет; lifecycle UPDATE и read в RR/SERIALIZABLE — отказ; штатная запись active — commit; каскад удаляет всё. Порядки write/delete, write/reset и rollback — в lifecycle- и rollback-harness |
| Обновление с pre-release кандидата, `TRUNCATE auth.users CASCADE`, каскад в REPEATABLE READ | PASS (ручная проверка) |

RED → GREEN:
- Изоляция (13.12, после второго аудита): на HEAD `030a24d` новый двухсессионный тест падает — `FAIL stale REPEATABLE READ writer committed after deletion`, probe-запись зафиксирована. С `require_read_committed` — PASS.
- Новый SQL-тест на старой миграции: переданный `data_epoch` принят (`expected "sync_epoch_server_only", got <NULL>`). На новой — PASS.
- Новый concurrency-тест чтения на старой миграции: `canceling statement due to statement timeout … while locking tuple … FOR SHARE`. На новой — PASS.
- Новый unit-тест API на старом `control-api.ts`: «missing control → 404» падает (было 503). На новом — PASS.
- DELETE+INSERT (epoch вернулся к 0 и устаревший writer прошёл барьер), `TRUNCATE environment CASCADE` и `deleted` без маркера воспроизведены на старой миграции в независимом аудите. Те же сценарии теперь проверяются в `supabase/tests/sync_account_lifecycle.sql`.

Playwright `e2e-supabase` (sync-control, account-deletion, auth-logout-race) локально не запускался: спецификации зашиты на порт 3001, который занят посторонним приложением; останавливать его нельзя. Эти тесты выполняются в обязательном CI.

## Ограничения настоящего Supabase (не проверено)

- `LOCK TABLE auth.users IN ACCESS EXCLUSIVE MODE` в down и `REFERENCES auth.users` требуют соответствующих прав роли миграций на `auth.users`. Проверено только на stub-схеме, не на управляемом Supabase.
- Проверка `control_delete_guard` основана на том, что каскад из `auth.users` выполняется после удаления родительской строки. Это подтверждено на PostgreSQL 16 (Read Committed и Repeatable Read), но не на удалении пользователя через Supabase Auth Admin API / dashboard.
- Формат ошибки PostgREST для `RAISE … ERRCODE '55000'` (`code`/`message`) взят из документации PostgREST и supabase-js; на живом проекте не проверен.
- Права sequences и default privileges Supabase для схемы `sync_internal` проверены только на stub-ролях.
- 0028 требует 0023/0024/0027. Применение в Production — отдельное решение владельца с runbook.
- Уровень изоляции RPC: предполагается READ COMMITTED по умолчанию PostgREST/Supabase. Если проект настроит иной `default_transaction_isolation`, чтение и барьер будут отказывать (`sync_isolation_unsupported` → API 503), а не пропускать запись. На живом проекте не проверено.

## Ограничения и зависимости

- Это не общий автоматический sync. Старые Journal/Game/Q4 writers не подключены к barrier; риск concurrent overwrite Journal остаётся P0. Без полного охвата writers Factory Reset включать нельзя.
- SYNC-03 должен закрыть доменные транзакции, права, CAS, receipts/hash/replay/cursor и реальную атомарность. Для Journal нужен отдельный изолированный CAS diff и закрытие обходного REST writer.
- Epoch защищает только consumers, соблюдающие контракт; серверная проверка и generation guard обязательны вместе.
- Production rollout требует отдельного ревью SQL/RLS/Auth/deletion, точного runbook и разрешения.

## История

- 10.12: первая версия (`2056709`).
- 11.12: исправления ревью (`8a6f68d`): серверная `control_revision`, schema 2, порядок DDL-locks в down.
- 13.12: hardening по независимому аудиту: глобальные серверные счётчики, запрет DELETE/TRUNCATE, `deleted` только из маркера удаления (trigger на `account_deletions` удалён), чтение без блокировки строки, отдельный код `control_not_provisioned`, исправлена проверка обновления (EXECUTE не устанавливает FOUND).
- 13.12 (второй аудит): барьер, чтение и lifecycle-trigger требуют READ COMMITTED и отказывают иначе (stale snapshot в REPEATABLE READ разрешал запись после удаления); двухсессионные регрессии в обязательном CI.
