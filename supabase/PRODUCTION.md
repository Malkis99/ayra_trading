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
| — | `migrations/0026_age_group_rpc_only.sql` | ожидает разрешения владельца | — | — |

## Ожидающие миграции

| Файл | Зависит от | Что меняет | Откат |
|---|---|---|---|
| `migrations/0026_age_group_rpc_only.sql` | 0001, 0002 | `age_group` меняется только через `set_age_group()`: 24 часа между сменами считаются только по аудиту, обычная правка профиля их не запускает; первый выбор и переход в 16–17 — сразу. Прямой UPDATE для API запрещён; прямая запись владельца или `service_role` попадает в аудит (`direct`). Данные: по одной записи аудита `0026_baseline` для каждой группы, поставленной до 0026 без истории, с датой последнего изменения профиля на момент миграции. Профили не меняются. Если права шире ожидаемых, миграция откатывается целиком (`f1_postcondition`) | `0026_age_group_rpc_only.down.sql` — удаляет только записи `0026_baseline`, остальной аудит и профили остаются |
