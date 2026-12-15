# SYNC-03A — receipts, ревизии, tombstones, курсор и change feed

База: main `a39f28fb61d268030d76d47cf9a9201349a58573`. Дата: 15.12.2026.
Статус: серверный контракт в коде; миграция `0029` **не применена** ни к Production, ни к удалённому Supabase.
Решения D1–D8 утверждены владельцем (план SYNC-03). SYNC-03B (чтение feed, API, клиентский hash) — отдельно.

## Объём

`supabase/migrations/0029_sync_receipts_feed.sql` и безопасный down; спецификация hash
[sync-request-hash-v1.md](sync-request-hash-v1.md) и общие тест-векторы; SQL-тесты; гонки на настоящем PostgreSQL 16.

Нет: публичных RPC (ни записи, ни чтения), продуктовых доменов, provisioner, GC/retention, изменений Journal,
экономики, Auth, UI и клиентской синхронизации. Тестовый домен существует только в harness.

## Объекты (всё в `sync_internal`, владелец — только миграционная роль)

| Объект | Назначение |
|---|---|
| `command_receipt` | Одна строка на команду `(user_id, operation_id)`: epoch, `hash_version`, `request_hash`, домен, kind, сущность, action, ожидаемая ревизия, итог `applied`/`conflict`, ревизия = курсор или причина конфликта, `tx` (id транзакции) |
| `entity_revision` | Ревизия сущности на `(user_id, data_epoch, domain, entity_id)`, `tombstone`, операция последнего изменения |
| `account_cursor` | Счётчик изменений на `(user_id, data_epoch)` — **таблица, не sequence** (D1) |
| `change_feed` | Одна строка метаданных на применённое изменение, ключ — курсор; без payload |
| `begin_command(...)` | Шаг 1 доменной RPC: барьер, затем повтор (`replay`) или новый **открытый** receipt |
| `apply_change()` | Шаг 2, ровно один раз: CAS; конфликт — финальный receipt без курсора; иначе один курсор → ревизия → feed → финальный receipt |
| `require_applied(...)` | Для будущих доменных таблиц: запись домена только для применённого изменения этой транзакции |
| `request_hash`, `request_canonical`, `canonical_json` | Серверный hash v1 из проверенного намерения |

Шаблон будущей доменной RPC (SECURITY DEFINER, UID только из `auth.uid()`):
`begin_command` → если `replay`, вернуть сохранённое → (заблокировать доменные строки) → `apply_change` → если
`applied`, записать домен (его триггер вызывает `require_applied`) → вернуть ответ. ACK — только после COMMIT.

## Инварианты и как их обеспечивает база

| # | Инвариант | Механизм |
|---|---|---|
| P0-01 | Курсор, ревизии, tombstones, receipts и feed не меняются в обход барьера lifecycle | `FOR UPDATE NOWAIT` **не** используется. BEFORE INSERT триггер receipt **сам вызывает** `sync_internal.lock_account` в транзакции вставки (shared deletion lock → control `FOR UPDATE` → epoch → `active` → READ COMMITTED). Курсор, ревизия и feed меняются только при **открытом** receipt той же транзакции (`tx = pg_current_xact_id()`), того же аккаунта и epoch (для ревизии и feed — той же операции, домена и сущности). Значит, никто, включая владельца схемы через обычный DML, не изменит их без барьера |
| P0-02 / H | Hash — только серверный, по строгой канонизации | `request_hash` строит канонический текст сам (не `jsonb::text`), проверяет идентичность команды, SHA-256 встроенной `sha256()`. **Хранимый hash вычисляет триггер receipt** из `intent`, переданного с INSERT; колонка `intent` — только вход, очищается до записи (`CHECK (intent IS NULL)`), payload не хранится. Переданный hash — отказ `sync_receipt_hash_server_only`. Числа — только математически целые safe integers по **точному** значению, без округления IEEE-754 (решение владельца); векторы и паритет JS ↔ PostgreSQL общие для сервера и клиента |
| P0-03 | Ровно одно выделение курсора на применённое изменение | Курсор выделяет только `apply_change`, один раз; ревизия сущности = этот курсор = ключ feed. Конфликт финализирует receipt без курсора. Повтор возвращает сохранённый ответ до любой записи. Триггеры: второе выделение курсора или второе изменение сущности в транзакции — отказ; курсор растёт ровно на 1, с 1 в каждом epoch |
| P0-04 | Атомарность и точное соответствие в обе стороны | Отложенный (`DEFERRABLE INITIALLY DEFERRED`) constraint trigger на всех четырёх таблицах при COMMIT сверяет команду транзакции: `user_id, data_epoch, operation_id, domain, entity_id, revision, cursor, outcome, tombstone`. Applied — ровно одна строка feed, ревизии и курсора, всё совпадает. Conflict — ни одной. Ни ревизии, ни курсора, ни feed без открытого/финального receipt; незавершённая команда — отказ. Любое нарушение откатывает всю транзакцию. FK `(user_id, operation_id)` из ревизии, курсора и feed на receipt дополнительно |
| S (FIX-01) | CAS обеспечивает база, а не только `apply_change` | Одна функция `cas_reason` для `apply_change` и всех триггеров. Курсор выделяется только если команда проходит CAS против хранимой ревизии; ревизия сущности пишется только для `create` отсутствующей или `update`/`delete` ровно от `expected_revision`, значение = выделенный курсор, tombstone = `delete`; строка feed — ровно это изменение. Receipt финализируется как `applied` только при наличии именно этих строк, как `conflict` — только если изменений нет и причина/ревизия совпадают с серверными (`sync_conflict_not_justified`). Обычный DML после открытого receipt не может создать результат, отличный от `apply_change` |
| — | Одна команда на транзакцию | Уникальный `tx` у receipt и у feed |
| — | Неизменяемость | Финальный receipt не меняется; открытый меняется один раз, только в своей транзакции, только результат. Feed не обновляется. Tombstone окончателен, его id зарезервирован |
| — | Нет DELETE/TRUNCATE и GC | DELETE строк живого аккаунта и любой TRUNCATE (в т. ч. через CASCADE) — отказ. Строки уходят только каскадом с auth-пользователем |
| — | Изоляция epoch и аккаунтов | Повтор `operationId` из другого epoch — `sync_operation_epoch_mismatch`; старый epoch — `sync_epoch_mismatch` (барьер). Курсор и ревизии ключены по `(user_id, data_epoch)` |
| — | Только READ COMMITTED | Барьер SYNC-02 (`require_read_committed`) вызывается и в `begin_command`, и в триггере receipt, и в `apply_change` |

## Порядок блокировок

deletion lock (shared) → `account_control FOR UPDATE` → доменные строки → `entity_revision` → `account_cursor` / feed /
receipt → COMMIT → ACK. Открытый receipt вставляется внутри шага барьера: его ключ уникален и затрагивает только этот
аккаунт под уже удерживаемой control-блокировкой. Все writers одного аккаунта сериализуются на control-строке, поэтому
порядок курсора = порядок commit, а abort не оставляет дыры (счётчик в таблице откатывается вместе с транзакцией).
Для ECONOMY-SYNC: Q4 RPC пока не берут барьер; при подключении — тот же порядок и отдельный двухсессионный тест.

## Ошибки (машинные сообщения)

| Сообщение | SQLSTATE | Когда |
|---|---|---|
| `sync_operation_conflict` | 23505 | Тот же `operationId`, другой hash или идентичность |
| `sync_operation_epoch_mismatch` | 42501 | `operationId` уже есть в другом epoch |
| `sync_one_command_per_transaction` | 25000 | Вторая команда в той же транзакции |
| `sync_no_open_command`, `sync_command_already_finished` | 25000 | `apply_change` без команды или повторно |
| `sync_change_without_open_command`, `sync_change_identity_mismatch` | 42501 | Запись курсора/ревизии/feed вне своей открытой команды |
| `sync_cursor_already_allocated`, `sync_cursor_must_advance_by_one`, `sync_revision_already_changed`, `sync_revision_must_advance`, `sync_entity_tombstoned`, `sync_feed_immutable` | 42501 | Нарушение правил изменения |
| `sync_receipt_must_open`, `sync_receipt_tx_server_only`, `sync_receipt_immutable`, `sync_receipt_foreign_transaction`, `sync_receipt_identity_immutable`, `sync_receipt_must_finish` | 42501 | Обход правил receipt |
| `sync_command_unfinished`, `sync_change_without_receipt`, `sync_conflict_with_changes`, `sync_applied_change_incomplete`, `sync_applied_change_mismatch` | 23514 | Отложенная проверка при COMMIT |
| `sync_domain_write_without_applied_change` | 42501 | Доменная запись без применённого изменения |
| `sync_delete_forbidden`, `sync_truncate_forbidden` | 42501 | DELETE/TRUNCATE |
| `sync_hash_*` | 22023 | Канонизация и идентичность (см. спецификацию) |
| Барьер SYNC-02: `sync_epoch_mismatch`, `sync_lifecycle_blocked`, `sync_account_deleted`, `sync_isolation_unsupported`, `sync_control_missing` | см. SYNC-02 | |

## Права

Таблицы: `REVOKE ALL` у `PUBLIC, anon, authenticated, service_role`, RLS включён без политик. Функции: `REVOKE ALL`,
SECURITY DEFINER с `search_path = ''`. API-роли не читают, не пишут и не исполняют ничего из SYNC-03A. Покрытие удаления
аккаунта: FK `ON DELETE CASCADE` на `auth.users`, guard 0023 через `account_deletion_protect_all()`, RLS — проверяется CI.

## Down

Отказывает (`sync03_rollback_requires_empty_store`), если в любой из четырёх таблиц есть строки: receipts и tombstones —
запись дедупликации и защиты от воскрешения. На пустом хранилище удаляет только объекты 0029; 0028 не трогается.
После первой команды нужен forward-recovery plan, не down.

Порядок блокировок — как в down 0028: сначала `auth.users ACCESS EXCLUSIVE`, затем четыре таблицы 0029; всё держится до
COMMIT/ROLLBACK, `lock_timeout = 5s`. Удаление таблиц снимает их FK на `auth.users`, что требует блокировки `auth.users`;
поздний захват дал бы deadlock с удалением аккаунта, которое уже держит `auth.users` и ждёт каскада в таблицы 0029
(воспроизведено мутантом в CI). Открытая команда (FK-проверка receipt) ждёт down и после удаления пустой схемы получает
ошибку; при превышении `lock_timeout` весь down откатывается, ни один объект не удалён.

## Проверки

- PGlite (`node scripts/test-migrations.mjs`): цепочка будущего Production (покрытие удаления, SQL-контракт, векторы),
  полная цепочка Q4 (контракт, векторы, повторное применение, down пустого, повторное применение, отказ down заполненного).
- Настоящий PostgreSQL 16 в обязательном CI-job `db-concurrency` (`scripts/test-deletion-production-chain.sh` →
  `scripts/test-sync-receipts-postgres.sh`): независимые соединения — T22, дубли, тот же ID с другим payload, потерянный
  ACK, T04, T21, abort после домена, commit без apply, повторный apply, receipt без feed, обход барьера прямой вставкой,
  изоляция аккаунтов, T19 (reset до/во время), гонка удаления и T30, уровни изоляции, down пустого/заполненного.
- Unit: `lib/sync/request-hash-vectors.test.ts` (независимый SHA-256 векторов, форма канонического текста).
- Мутационный RED: при снятии каждой защиты (барьер в receipt, отложенная проверка, канонизация, проверка открытой
  команды, окончательность tombstone в CAS, неизменяемость receipt) соответствующие тесты падают.
- FIX-01/FIX-03 (настоящий PostgreSQL 16, отдельные throwaway-базы): эксплойты обычным DML — stale update, ложный
  conflict, поддельный hash — отвергаются на настоящей миграции и **проходят** на мутанте без соответствующей защиты
  (строки с маркером `-- [guard:cas|conflict|hash]`). Down против конкурентной работы: команда первая (down ждёт и
  отказывает), down первый (команда ждёт и отвергается), удаление аккаунта (ждёт и завершается; мутант без
  `[guard:auth-lock]` даёт deadlock), lock timeout (полный откат), сохранность всех объектов, счётчиков и строк SYNC-02.
- Эталонная клиентская канонизация (только тест) совпадает с сервером на всех векторах.

## Ограничения

- Лимиты hash (вложенность 16, 65536 байт) — PLACEHOLDER до замеров.
- Поведение на управляемом Supabase (формат ошибок PostgREST, default privileges схемы, `xid8`/`sha256` в их сборке)
  не проверено — только PGlite и PostgreSQL 16. Перед Production нужен runbook и отдельное разрешение.
- Корректность доменной записи (что applied-изменение действительно записало payload) обеспечивает домен через
  `require_applied` и свои проверки; SYNC-03A проверяет согласованность своих четырёх таблиц.
- Владелец схемы с полными правами может отключить триггеры — это не API-путь (как и в SYNC-02).
