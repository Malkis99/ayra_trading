# SYNC-03B — клиентский hash, чтение change feed и API

База: main `1bdfffdd300ecbc493370c322d8c91c10c98a5e6` (после SYNC-03A). Дата: 15.12.2026.
Статус: в коде; миграция `0030` **не применена** ни к Production, ни к удалённому Supabase.

## Объём

| Часть | Файлы |
|---|---|
| Клиентский request hash v1 | `lib/sync/request-hash.ts` |
| Чтение change feed (RPC) | `supabase/migrations/0030_sync_changes_read.sql`, `.down.sql` |
| API | `app/api/sync/changes/route.ts`, `lib/sync/changes-api.ts` |
| Клиентский протокол | `lib/sync/changes.ts` (страница feed), `lib/sync/receipt.ts` (ответ команды) |

Нет: публичных write RPC, применения доменных изменений, coordinator/outbox (SYNC-04), JOURNAL-02, provisioner.
Числовой контракт 0029 и инварианты SYNC-03A не менялись.

## Клиентский hash v1

`hashRequest(identity, intent)` → `{ version, identity, canonical, hash, wire }`. Правила — [hash v1](sync-request-hash-v1.md):
целые только `Number.isSafeInteger`, строки well-formed без U+0000, ASCII-ключи по возрастанию, массивы по порядку,
`null` ≠ отсутствие, bigint-ревизии десятичными строками, глубина 16 и 65536 байт (PLACEHOLDER). Identity и намерение
читаются **один раз** в независимый замороженный snapshot: только собственные перечислимые data-свойства; отвергаются
getter'ы, `toJSON` (в том числе у массивов), symbol- и неперечислимые ключи, дыры и унаследованные элементы массивов,
подклассы и чужие прототипы, `undefined`, функции, `BigInt`, `Date`, `Map`, `NaN`/`Infinity`. И `canonical`, и
`wire` (JSON-текст snapshot) строятся из него синхронно до `await digest`, поэтому изменение объектов вызывающим во
время хеширования ничего не меняет: `canonicalRequest(identity, JSON.parse(wire)) === canonical` (ревью SYNC-03B,
FIX-01/02). SHA-256 — Web Crypto. Сервер этому hash не доверяет и считает свой.

## `public.sync_changes(p_project, p_protocol, p_schema, p_epoch, p_after, p_limit)`

| Свойство | Как обеспечено |
|---|---|
| UID | только `auth.uid()`; параметра UID нет |
| Окружение | `check_environment` (project, protocol 1, schema 2) |
| Согласованность | control, маркер удаления, head и страница — **один SELECT**, один snapshot. Курсоры выделяются под барьером аккаунта, поэтому любой snapshot видит непрерывный префикс `1..head`; страница — отрезок после `p_after` по возрастанию |
| Блокировки | только shared deletion lock (как у чтения control); строки не блокируются, writers не ждут |
| Отказы | `sync_control_missing` (55000), `sync_control_incompatible`, `sync_account_deleted`, `sync_epoch_mismatch`, `sync_lifecycle_blocked` (42501), `sync_cursor_ahead`, `sync_changes_invalid_request` (22023), барьер изоляции `sync_isolation_unsupported` |
| `sync_cursor_expired` | **зарезервирован** для будущей компактации; сейчас GC нет, не выдаётся |
| Данные | только метаданные: `cursor, operationId, domain, entityId, revision (= cursor), tombstone`; bigint — строки |
| Лимит страницы | 1…500 (PLACEHOLDER) |
| Права | `EXECUTE` только `authenticated`; SECURITY DEFINER, `search_path = ''` |
| Down | удаляет только функцию; данных не имеет, данные 0029 не трогает |

## `GET /api/sync/changes?protocol=1&schema=2&epoch=<n>&after=<n>&limit=<n>`

Как control API: UID из проверенной сессии, session-клиент без service key, `Cache-Control: no-store`,
`Vary: Cookie, Authorization`. Ровно эти пять параметров, по одному разу, канонические десятичные значения (`epoch ≥ 1`,
`after` — bigint, `limit` 1…500). Bigint в RPC передаются строками.

| HTTP | `error` | Когда |
|---|---|---|
| 200 | — | страница, прошедшая строгий декодер и совпадающая с UID, проектом, epoch и запросом |
| 400 | `invalid_request` | неверный/лишний/повторённый параметр |
| 426 | `incompatible_client` | protocol/schema не 1/2 |
| 401 | `unauthenticated` | нет проверенной сессии |
| 404 | `control_not_provisioned` | нет control-записи (ожидаемо до provisioner) |
| 409 | `epoch_mismatch` / `lifecycle_blocked` / `cursor_ahead` | другой epoch (перечитать control) / аккаунт не active / курсор выше head |
| 410 | `account_deleted` / `cursor_expired` | удалён (терминально) / зарезервировано |
| 503 | `sync_unavailable` | всё остальное, включая чужой или повреждённый ответ |

Типизированный ответ даёт только точная пара SQLSTATE + сообщение; иначе 503.

## Клиентский протокол

- `decodeChangesPage(input, { after, limit })` принимает страницу только если она ровно отвечает на запрос: курсоры
  `after+1, after+2, …` без пропусков, не выше head, не больше `limit`; короткая страница обязана дойти до head
  (иначе изменения были бы скрыты); `revision = cursor`; точные ключи; bigint строками.
- `nextAfter`, `hasMore` — безопасная пагинация.
- `captureChangesRead` / `changesReplyBelongs` — поздний ответ после A → Guest → B → A, reset, удаления или смены
  проекта отвергается (существующие fence'ы `scope.ts`/`economy-scope.ts`).
- `decodeCommandAnswer` / `commandAnswerBelongs` — ответ команды (форма `receipt_answer` 0029) с инвариантами
  applied/conflict, привязанный к operationId, epoch и владельцу.

## Проверки

- Unit: hash (векторы, 5000 значений паритета, отказы, идентичность), страница, пагинация, поздние ответы, ответ
  команды, API (no-store, строгий запрос, точные SQL-ошибки, чужой/повреждённый ответ RPC).
- PGlite: 0030 на цепочке будущего Production и полной цепочке Q4, `tests/sync_changes.sql`, down/reapply.
- PostgreSQL 16 (CI `db-concurrency`, `test-sync-receipts-postgres.sh` раздел 17): SQL-контракт, незакоммиченное
  невидимо, abort без дыр, открытый читатель не блокирует writer, 40 независимых writer-транзакций (40 соединений, gate, проверка перекрытия, коды выхода, ровно один commit на операцию) против постраничного
  читателя (без пропусков и повторов), down/reapply на заполненной базе.
