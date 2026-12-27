# Production — реестр применённых миграций

Этот документ — **источник истины** о том, что применено в рабочей базе Supabase (Production) и в каком порядке.
Номер файла сам по себе ничего не значит: применённым считается только то, что записано здесь.

## Правила

1. Применённые файлы **неизменны**: их не правят, не переименовывают и не переносят. Пояснения — только здесь.
2. Неприменённые старые файлы (0014–0016, 0018–0024) **не применяются автоматически**. Каждый — отдельным решением владельца
   после проверки на цепочке Production (`scripts/test-migrations.mjs`, раздел Y).
3. Новые миграции — только в `supabase/migrations/`, с номера **0026** по возрастанию. В шапке: `Requires:` (пути из этого
   реестра), проверки предусловий с остановкой (`RAISE EXCEPTION`), идемпотентность, `lock_timeout`, парный `.down.sql`.
   `supabase/review/` — для черновиков; применять оттуда нельзя.
4. Применение в Production — **только владелец**, по отдельному разрешению на каждую миграцию. После применения:
   повторный снимок `supabase/checks/production_snapshot.sql` (только чтение) и сравнение с ожидаемым; новая строка в
   таблице «Журнал применений» ниже.
5. Запрещено: `supabase db push` / `db reset` против Production, `supabase migration repair`, ручные `INSERT` в
   `supabase_migrations.schema_migrations`, массовое применение 0014–0024. Записи истории задним числом не создаются.
6. **Таблицы с данными человека** в любой прикладной схеме определяются по структуре: колонка `user_id`, внешний ключ на
   `auth.users` или `profiles` под любым именем (`owner_id`, `author_id`, `sender_id`…), или таблица удаляется каскадом вместе
   с человеком (дочерняя). Каждая миграция, создающая такую таблицу, заканчивается `SELECT public.account_deletion_protect_all();`
   (0027); у таблицы включён RLS, есть путь `ON DELETE CASCADE` от `auth.users`, а у дочерней таблицы есть колонка владельца
   (`user_id`). Каждый bucket Storage входит в `account_deletion_buckets()`. Данные человека **без связи** с `auth.users`
   (например, по e-mail) запрещены — их не найдёт никакая проверка. CI (`scripts/test-migrations.mjs`, раздел Z) проверяет
   это на цепочке, которая будет в Production, и падает на любом нарушении.

## Production Baseline 2026-12-07

Основа: read-only снимок каталога (`supabase/checks/production_snapshot.sql`), PostgreSQL 17.11, 2026-12-07 19:58 UTC.
Прикладная часть снимка: `supabase/baseline/production-2026-12-07.json` (без хешей тел функций, ролей платформы,
расширений и истории миграций). Тест `scripts/test-migrations.mjs` (раздел Y) собирает цепочку ниже и сверяет её с этим
снимком по всем разделам.

Статусы:
- **APPLIED** — объекты есть, и применение записано в `supabase_migrations.schema_migrations`.
- **STRUCTURALLY MATCHED** — всё, что видит снимок, совпадает с файлом (включая хеши тел функций), но записи в истории нет.
  Снимок не видит: типы/умолчания колонок, CHECK, комментарии, данные, задания `pg_cron`.
- **NOT APPLIED** — ключевые объекты файла отсутствуют.
- **UNKNOWN** — недостаточно данных.

Порядок применения (цепочка Production):

| # | Файл | Статус | Примечание |
|---|---|---|---|
| 1 | `migrations/0001_init.sql` | STRUCTURALLY MATCHED | вставлен через SQL Editor (тела функций с CRLF) |
| 2 | `migrations/0002_profile_defaults.sql` | STRUCTURALLY MATCHED | умолчания колонок и backfill — UNKNOWN |
| 3 | `migrations/0003_nickname_cooldown.sql` | STRUCTURALLY MATCHED | |
| 4 | `migrations/0004_journal_sync.sql` | STRUCTURALLY MATCHED | |
| 5 | `migrations/0005_journal_attachments.sql` | STRUCTURALLY MATCHED | bucket `journal-attachments` (приватный, 5 MB) |
| 6 | `migrations/0008_market_sync.sql` | STRUCTURALLY MATCHED | |
| 7 | `migrations/0009_market_feeds.sql` | STRUCTURALLY MATCHED | задания `pg_cron` (`supabase/setup/market_feeds_cron.sql`) — UNKNOWN |
| 8 | `migrations/0010_market_feeds_sources.sql` | STRUCTURALLY MATCHED | |
| 9 | `migrations/0011_notifications.sql` | STRUCTURALLY MATCHED | `.down.sql` нет |
| 10 | `migrations/0012_market_event_integrity.sql` | STRUCTURALLY MATCHED | `.down.sql` нет |
| 11 | `migrations/0013_market_release_checks.sql` | STRUCTURALLY MATCHED | `.down.sql` нет |
| 12 | `review/0014_ons_request_budget.sql` | **APPLIED** | история `20261115080514`; номер 0014 занят дважды (см. ниже) |
| 13 | `migrations/0017_watchlist_meta.sql` | STRUCTURALLY MATCHED | применён без 0014–0016; замена CHECK `market_user_data_id_check` — UNKNOWN |
| 14 | `review/0025_journal_personal_risk.sql` | **APPLIED** | история `20261129224145`; шапка файла «REVIEW ONLY» устарела — файл применён |

Не применены (**NOT APPLIED**): `0014_game_economy`, `0015_game_days`, `0016_game_day_api`,
`0018_game_economy_sessions`, `0019_game_migration_import`, `0020_game_achievements`, `0021_game_achievement_proof`,
`0022_game_achievement_bulk_review`, `0023_account_deletion`, `0024_account_deletion_reauth`.
Флаги приложения, которые зависят от них, должны оставаться выключенными: `NEXT_PUBLIC_AYRA_SERVER_ECONOMY`,
`NEXT_PUBLIC_AYRA_ACCOUNT_DELETION`, `NEXT_PUBLIC_AYRA_MISSION_SHADOW`.

Номера `0006`, `0007` зарезервированы, файлов нет.

**История Supabase** (`supabase_migrations.schema_migrations`) на 2026-12-07 содержит только две версии:
`20261115080514`, `20261129224145`. Остальные файлы применены без записи в историю; так и остаётся.

**Конфликт номеров.** `0014` занят двумя файлами: `migrations/0014_game_economy.sql` (не применён) и
`review/0014_ons_request_budget.sql` (применён). Миграцию идентифицирует путь файла. Номер `0025` занят
`review/0025_journal_personal_risk.sql`. Следующий свободный номер — `0026`.

## Журнал применений

| Дата | Файл | Как применено | Запись истории | Проверка после |
|---|---|---|---|---|
| 2026-12-08 | `migrations/0026_age_group_rpc_only.sql` (HEAD `80aed25`) | владелец, Supabase `apply_migration` | `20261208110056` / `0026_age_group_rpc_only` | `f1-verify`: права и триггеры как в плане, 0 записей аудита, 3 профиля без изменений; снимок: изменились ровно 7 объектов прикладной схемы |

## Ожидающие миграции

| Файл | Зависит от | Что меняет | Откат |
|---|---|---|---|
| `migrations/0023_account_deletion.sql` | 0001–0005 | процедура удаления аккаунта вместе с файлами Storage; защита от записи на таблицах `public` и `storage.objects` (Q4.7-Б1, пилот P6/P9 PASS). Без экономики 0014–0022 работает (проверено на цепочке Production) | `0023_account_deletion.down.sql` |
| `migrations/0024_account_deletion_reauth.sql` | 0023 | подтверждение «сейчас» перед удалением: пароль или одноразовый код (challenge) | `0024_account_deletion_reauth.down.sql` |
| `migrations/0027_account_deletion_coverage.sql` | 0023, 0024 | защита удаления на **всех** таблицах людей во всех прикладных схемах, найденных по структуре (сейчас добавляет `risk_internal.heads/objects/operations`); `account_deletion_protect_all()` для будущих таблиц; `account_deletion_coverage()` — список нарушений: колонка владельца без защиты (или с выключенной), таблица без колонки владельца, без RLS, без каскада, bucket вне списка удаления (пустой = порядок). Данных не меняет. Постусловие откатывает всё, если что-то не покрыто | `0027_account_deletion_coverage.down.sql` — снимает только свои триггеры и функции |
| `migrations/0034_journal_revisions.sql` | 0004, 0005 (от `0014`–`0033` не зависит) | номер версии у записей журнала: правка со старой версии не перезаписывает подтверждённую; переключатель `user_features.journal_revision_required` на аккаунт, выключен (`docs/journal-02-revisions-proposal.md`) | `0034_journal_revisions.down.sql`: записи остаются; откажется, пока переключатель у кого-то включён |
| `migrations/0035_companion_records.sql` | 0004 (от остальных не зависит) | новая таблица `companion_records`: напоминания, календарь, будильники и облик помощника на всех устройствах; своя запись только хозяину, версия строки от сервера (`docs/companion-09.md`) | `0035_companion_records.down.sql`: удаляет облачную копию, записи на устройствах остаются |

Перед `0023` (в ней и в `0024` нет `lock_timeout`): применять в тихое время; только чтение — `SELECT pid, state, xact_start FROM pg_stat_activity WHERE xact_start < now() - interval '1 minute'` должно вернуть пусто. Порядок применения: `0023` → проверка → `0024` → проверка → `0027` → проверка (`SELECT * FROM public.account_deletion_coverage()` пусто). Флаг `NEXT_PUBLIC_AYRA_ACCOUNT_DELETION` включается только после этого и после интерфейса F2-B — отдельным решением владельца.

`0034`: `lock_timeout` 5 с есть; сегодняшнее приложение работает с ней без изменений. После применения — `supabase/checks/0034_status.sql`. Переключатель включается только после выпуска приложения JOURNAL-03, сначала для аккаунта владельца.

`0035`: только новая таблица, `lock_timeout` 5 с есть; приложение работает и до неё, и после. После применения — `supabase/checks/0035_status.sql`.
