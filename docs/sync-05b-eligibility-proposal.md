# SYNC-05B — аудит, контракт eligibility и provisioning (на согласование)

**Статус: BLOCKED на решении владельца / AYRA CORE.** Документ — архитектурный контракт и план проверок. Кода, SQL-миграции
и подключения к runtime здесь **нет**: правило, отличающее новый аккаунт от legacy, не утверждено
(`automatic-cross-device-sync-architecture.md` §5.4, §8 «Ограничение автоматизации», §15 п.3), а текущая схема его не даёт.
База: `origin/main` `9f67da7` (SYNC-05A, #311, слит). Свободный номер миграции по всем веткам: **0031**.
Ревизия 2 (hardening по ревью AYRA CORE к `41111f7`): FIX-01 MVCC и барьер удаления (§4), FIX-02 реестр серверных следов (§5),
FIX-03 конкурентная eligibility (§6), FIX-04 `provision_audit` и покрытие удаления (§7), FIX-05 полная матрица (§8).
Ничего из описанного не реализовано; RED→GREEN для будущих функций не заявляется.

## 1. Карта серверных объектов (что уже есть — не дублируем)

| Объект | Миграция | Роль для 05B |
|---|---|---|
| `sync_internal.environment` | 0028 | Одна неизменяемая строка (project, protocol, schema). Пуста по умолчанию → всё fail-closed |
| `sync_internal.account_control` | 0028 | Единственная запись «аккаунт под sync»: `data_epoch`, `control_revision` выдаёт только триггер из глобальных sequence; INSERT без epoch/revision; `deleted` не хранится; DELETE живого пользователя запрещён |
| `sync_internal.control_invariants()` | 0028:130 | Триггер: epoch/revision server-only, lifecycle-переходы, `deleted` только через Account Deletion |
| `require_read_committed / check_environment / lock_account` | 0028:119, 196, 213 | Барьер записи: READ COMMITTED → environment → shared deletion-lock → marker → `FOR UPDATE` control → epoch/lifecycle |
| `public.sync_account_control(...)` | 0028:235 | Read-only чтение control; `sync_control_missing`, если строки нет. **Строки не создаёт** |
| `command_receipt / entity_revision / account_cursor / change_feed` | 0029 | Receipts, cursor под барьером |
| `public.sync_changes(...)` | 0030:29 | Read-only лента: control+marker+head+страница в **одном** statement |
| `account_deletions`, `account_deletion_lock_key`, `account_deleting`, `account_deletion_begin` | 0023:80–86, 161–185 | Единственный источник «deleted»; `begin` берёт **эксклюзивный** lock, затем вставляет marker |
| `account_deletion_person_tables / protect_all / coverage` | 0027:55, 103, 124 | Реестр таблиц человека по структуре; guard `BEFORE INSERT OR UPDATE`; список нарушений |
| `public.handle_new_user()` | 0001/0002 | Создаёт **только** `profiles`. Строк sync/game/journal не создаёт |
| `public.game_accounts` (`local → migration_… → cloud_active`) | 0014/0018/0019 | Q4. Строка создаётся **лениво** service-role функциями (`game_begin_migration`, `game_economy_transition`) |
| `public.game_mig_activate_new(uid, actor, reason)` | 0019:1057 | **Административный** путь «нового аккаунта» (`game_migration_admin`, закрытое 7-дневное окно); клиенту недоступен |

### 1.1 Две цепочки миграций (обе обязательны для проверки)

- **Цепочка Production** (`supabase/PRODUCTION.md`, `scripts/test-migrations.mjs:808`): 0001–0005, 0008–0013, `review/0014_ons`, 0017,
  `review/0025_journal_personal_risk` (**есть** `risk_internal.*`). Q4 (0014–0022) и Account Deletion (0023/0024) **не применены**;
  будущая цепочка (`test-migrations.mjs:944`) добавляет 0026, 0023, 0024, 0027, затем 0028–0030.
- **Полная Q4-цепочка** (`migrations/` целиком): те же таблицы + `game_*`; **`risk_internal` в ней нет** (0025 лежит в `review/`).

Следствие: правило не может полагаться ни на присутствие, ни на отсутствие Q4-таблиц; функция eligibility обязана работать на обеих
цепочках и отличать **«таблицы нет в каталоге» (известный факт)** от **«таблица есть, но прочитать нельзя» (неизвестность)** (§5.3).

## 2. Что сервер может и не может знать (причина BLOCKED)

Данные legacy-аккаунта, лежащие **только в локальных браузерах** (GameState, drafts, guest-копия), не оставляют на сервере следа:
ни `game_*`, ни `journal_*`, ни `account_control`. Для сервера такой аккаунт неотличим от только что зарегистрированного.
Независимые серверные признаки — **`auth.users.created_at`** и **серверные следы использования** (§5). Ни то ни другое по
отдельности не доказывает новизну. Запрещённые клиентские признаки (пустой localStorage/IndexedDB, новое устройство,
«клиент сказал») не используются. `game_mig_activate_new` не подходит как автоматический путь (ручной, окно 7 дней, §15 п.3).

## 3. Предлагаемое правило (требует утверждения; якорь времени **не** устанавливается)

- **E1 — якорь.** `sync_internal.provisioning_policy` (singleton, неизменяема, нет API-grants): `new_accounts_since timestamptz`,
  `approved_by`, `approved_at`, `reason`, `CHECK (new_accounts_since <= approved_at)`. Строку вносит **оператор по отдельному решению
  владельца**; миграция её **не** создаёт. Нет строки → `undetermined` для всех.
- **E2 — новизна.** `new_eligible` ⇔ нет `account_control` ∧ нет marker ∧ `auth.users.created_at ≥ new_accounts_since` (равенство → eligible)
  ∧ `created_at ≤ now()` ∧ реестр следов полон (E7) ∧ нет ни одного следа класса 2 (E3) ∧ шлюзы писателей закрыты (E6) ∧ ни один источник
  не «неизвестен» (E8).
- **E3 — следы.** Только класс 2 реестра §5.2 (реальные данные пользователя), включая мягко удалённые строки (`deleted_at IS NOT NULL`)
  и файлы Storage.
- **E4 — ограниченный ущерб.** Provisioner создаёт только пустую control-строку и audit-запись. Bootstrap никогда не загружает
  INITIAL_GAME_STATE и не уничтожает локальные pending/drafts/conflicts/legacy evidence. Ошибочное `new` не теряет данных (§8.4).
- **E5 — граница Q4/экономики.** Provisioner не вызывает `game_mig_activate_new`/`game_economy_transition`, не создаёт
  `game_accounts/game_profile/ledger`, не начисляет XP/Coins/rewards, не открывает игровой день и не меняет Journal/Risk/Prop.
- **E6 — шлюзы писателей** (§6.3): `user_features.cloud_sync` или `game_sync` = TRUE ⇒ писатели уже открыты ⇒ не `new_eligible`.
- **E7 — полнота реестра** (§5.3): любая «таблица человека» из `account_deletion_person_tables()`, которой нет в реестре следов,
  ⇒ `undetermined(registry_incomplete)`.
- **E8 — неизвестность не равна отсутствию** (§5.3).

## 4. FIX-01 — MVCC и барьер удаления: контракт

### 4.1 Доказательства по исходникам
- `lock_account` (0028:213–232), `sync_account_control` (0028:235–262), `sync_changes` (0030:29–62) идут в одном порядке:
  `require_read_committed` → `auth.uid()` → `check_environment` → **отдельный оператор** `pg_advisory_xact_lock_shared(account_deletion_lock_key(uid))`
  → чтение. Блокировка и чтение — **разные операторы**, потому что при READ COMMITTED каждый оператор VOLATILE-функции получает **новый**
  snapshot (документация PG: STABLE/IMMUTABLE-функции используют snapshot вызывающего запроса, VOLATILE — свежий на каждый запрос).
  Если оператор, ожидающий lock, и читающий оператор слить в один (`SELECT lock(), (SELECT …)`), чтение видело бы состояние **до**
  ожидания и пропустило бы закоммиченное за это время удаление.
- Удаление: `account_deletion_begin` (0023:161–185) берёт `pg_advisory_xact_lock` (эксклюзивный), вставляет marker и коммитит. Читатель, ждавший
  shared-lock, после коммита получает свежий snapshot и видит marker. `account_deleting` объявлена `LANGUAGE sql STABLE` (0023:83): она
  безопасна, только если вызывается из оператора, начатого **после** lock (в 0028:221 это так).
- `account_control` защищён 0027-guard (`BEFORE INSERT OR UPDATE`, `tr_account_deletion_guard_user_id`, добавлен `protect_all()` в 0028:273): после marker
  INSERT/UPDATE control-строки невозможен.

### 4.2 Обязательные правила для `sync_provision_account`, `sync_account_eligibility`, `sync_bootstrap`
- **R1.** Внешние RPC — `LANGUAGE plpgsql`, **VOLATILE** (по умолчанию), `SECURITY DEFINER`, `SET search_path = ''`. **Запрещены**
  `STABLE`/`IMMUTABLE` и `LANGUAGE sql` для любой точки входа: они сохраняют snapshot вызывающего запроса, взятый до ожидания lock.
- **R2.** Первый оператор: `PERFORM sync_internal.require_read_committed()` (REPEATABLE READ/SERIALIZABLE → ошибка до любой блокировки).
- **R3.** `auth.uid()` (нет → `sync_no_user`), `check_environment` (project/protocol/schema).
- **R4.** **Отдельный** оператор `PERFORM pg_advisory_xact_lock_shared(public.account_deletion_lock_key(u))` — первая блокировка во всех путях.
- **R5.** Только после R4: **один** читающий оператор собирает всё, от чего зависит ответ: control-строка, marker, `auth.users.created_at`,
  policy, следы (§5), флаги писателей (§6.3), реестр (E7), для bootstrap ещё head и coverage. Всё в одном snapshot.
- **R6.** Внутренние read-only helpers (`sync_internal.account_eligibility(uuid)` и т.п.) могут быть `STABLE`, **только если** (а) не имеют grants
  API-ролей, (б) вызываются из оператора, начатого после R4, (в) покрыты тестом «вызов под устаревшим snapshot» (§12, T-MVCC-3).
  По умолчанию — VOLATILE.
- **R7.** Bootstrap — read-only: ни DML, ни `FOR UPDATE`, **не** берёт provisioning-lock (§6). Его `eligibility` — информационная,
  не разрешение: provisioner заново перечитывает всё под своими блокировками.
- **R8.** Provisioner пишет **только** после повторного чтения под эксклюзивным provisioning-lock (§6.2); любая ошибка → откат целиком.

### 4.3 Порядок блокировок (единый, без циклов)
`deletion(shared)` → `provision(exclusive)` → `user_features row (только fence-триггер, shared provision)` → `account_control INSERT` →
`provision_audit INSERT`. Существующий порядок 0028 (`deletion shared → control FOR UPDATE`) сохраняется; provisioner **никогда** не берёт
`control FOR UPDATE` и не обновляет существующую control-строку. Удаление берёт deletion-lock эксклюзивно и **не** берёт provision-lock,
поэтому цикла нет: удаление ждёт provisioner (shared deletion), provisioner не ждёт удаления после R4.

### 4.4 Что именно проверяют двухсессионные сценарии (план §12)
Читатель до/после коммита marker, provisioner до/после marker, удаление во время ожидания lock, проверка, что удаление не «голодает»
под потоком читателей, и что чтение под REPEATABLE READ отклоняется.

## 5. FIX-02 — полный реестр серверных следов

### 5.1 Классы
1. **Системная автоматическая запись** — создаётся без действия пользователя; **не** след.
2. **Реальные данные пользователя** — след; ⇒ `legacy`.
3. **Опциональный источник** — может отражать использование, но создаётся и у новых аккаунтов в первые минуты; не влияет на eligibility,
   фиксируется в audit-снимке для оператора.
4. **Неизвестный/недоступный** — нельзя прочитать или нет в реестре ⇒ `undetermined` (никогда не «пусто»).

### 5.2 Реестр (источник: миграции обеих цепочек; Ц = Production-цепочка, Q = полная Q4-цепочка)

| Источник | Цепочка | Пишут | Класс | Обработка в E3 |
|---|---|---|---|---|
| `profiles` | Ц, Q | `handle_new_user` (авто), затем пользователь (nickname, возраст, consent) | 1 | не след (создаётся каждому; onboarding нового аккаунта правит её сразу) |
| `user_features` (строка) | Ц, Q | **только оператор** (триггера нет; клиенту SELECT) | шлюз | `cloud_sync` или `game_sync` = TRUE ⇒ писатели открыты ⇒ не eligible (E6). Строка с обоими FALSE — не след |
| `journal_accounts / trades / strategies / no_trades / day_plans / week_plans / notes / import_batches / settings` | Ц, Q | клиент через PostgREST, только при `cloud_sync_enabled()` (0004:39) | 2 | любая строка, **включая** `deleted_at IS NOT NULL` (tombstone — тоже след). `journal_settings` — реальные настройки, не авто-строка (триггера нет) |
| `journal_attachments` и `storage.objects` (bucket `journal-attachments`, префикс `<uid>/`) | Ц, Q | клиент (файл может появиться раньше строки) | 2 | строки таблицы **и** объекты Storage по префиксу; оба источника обязательны |
| `market_user_data` | Ц, Q | клиент, при `cloud_sync_enabled()` | 2 | любая строка (watchlist/chart_view/note), включая tombstone |
| `risk_internal.heads / objects / operations` | **только Ц** | RPC `journal_risk_cas` (`cloud_sync` обязателен, review/0025:37,51) | 2 | `heads` создаётся первым оператором CAS ⇒ любая строка любой из трёх таблиц; недоступна клиенту, читает только DEFINER |
| `game_accounts` | Q | service_role (`game_begin_migration`, `game_economy_transition`) | 2 | **любая** строка (в т.ч. `state='local'`: её создаёт переход, не регистрация) |
| `game_profile, game_ledger, game_source_claims, game_days, game_imports, game_reconciliations, game_legacy_reviews, game_migration_audit, game_migration_windows, game_achievements` | Q | service_role / `game_migration_admin` | 2 | любая строка у пользователя; `game_legacy_reviews` — дочерняя (читается через `game_reconciliations`/`game_imports`) |
| `game_privacy_stats, game_deletion_log, game_mission_sources, …` (без владельца) | Q | система | 1 | глобальные/агрегатные таблицы; вне E3 |
| `notification_settings`, `notification_preferences` | Ц, Q | клиент (`save_notification_settings`, без cloud-флага) | 3 | не влияют на eligibility (новый аккаунт может настроить уведомления сразу); пишутся в audit-снимок |
| `notifications` | Ц, Q | система (INSERT-политики для клиента нет, 0011) | 1 | не след |
| `audit_log` | Ц, Q | RPC (`age_group_changed`, …) | 1/3 | не след; в audit-снимок |
| `telegram_identities`, `link_tokens` | Ц, Q | пользователь | 3 | не влияет; в audit-снимок |
| `account_deletions / account_deletion_*` | Q (в Ц после 0023) | Account Deletion | marker | marker ⇒ `blocked` (§8), не след |
| `account_control` и таблицы 0029 | после 0028 | sync | — | control есть ⇒ `existing` (§8) |
| Любая **иная** таблица человека, найденная в `account_deletion_person_tables()` | любая | — | 4 | `registry_incomplete` ⇒ `undetermined` (E7) |

### 5.3 Как неизвестность не превращается в отсутствие (E7, E8)
- **Существование.** `to_regclass('schema.table')` читает каталог, который читаем всегда: `NULL` — достоверный факт «таблицы нет в этой цепочке»,
  а не отсутствие данных. Для найденной таблицы проверка — динамический `EXECUTE format('SELECT EXISTS (SELECT 1 FROM %s WHERE user_id = $1)', rel)`
  (имя из реестра, не от клиента). **Любая** ошибка чтения (`insufficient_privilege`, `undefined_column`, `lock_not_available`, таймаут) ⇒
  источник «неизвестен» ⇒ `undetermined(source_unreadable:<имя>)`; исключение не глотается и не заменяется FALSE.
- **Полнота.** В начале R5 функция сравнивает `account_deletion_person_tables()` (0027:55, уже учитывает любые схемы и ON DELETE CASCADE-потомков)
  с реестром §5.2. Таблица человека вне реестра ⇒ `registry_incomplete`. Так новый домен не может молча обойти eligibility: миграция, добавляющая
  такую таблицу, обязана внести её в реестр (проверяется в CI, §12 T-REG-1/2).
- **Storage.** `storage.objects` читается по `bucket_id = ANY(public.account_deletion_buckets())` и префиксу папки `<uid>/` (0023:113–120).
  Недоступный Storage ⇒ `undetermined`, а не «нет файлов».
- **Q4-шлюзы.** `game_sync` существует только если применена 0014; наличие колонки определяется по каталогу (`pg_attribute`), не по предположению.

## 6. FIX-03 — конкурентная eligibility

### 6.1 Гонки и вывод по исходникам
Существующие писатели **не** берут ни deletion-lock, ни control-lock: journal/market — прямой PostgREST с RLS `cloud_sync_enabled()` (0004:39,
`STABLE`, snapshot оператора писателя); `journal_risk_cas` — проверка флага и `heads FOR UPDATE`; Q4 — service_role-функции со своим
`game_lock_account`. Advisory-lock **только между вызовами provisioner** их не сериализует: писатель, начавший оператор до коммита control-строки,
может закоммитить след уже после чтения eligibility. Рассмотренные варианты:

| Вариант | Итог |
|---|---|
| `LOCK TABLE` следовых таблиц в provisioner | **Отклонён**: глобальная остановка писателей на время каждого provisioning, риск взаимоблокировки с `lock_account` и Q4 |
| Серверный fence-триггер на каждой следовой таблице (shared provision-lock) | Точно, но меняет существующие таблицы/писателей — запрещено в 05B; для Q4 затрагивает service-role функции |
| **Шлюз по флагу** (E6) + fence на таблице флагов | **Рекомендуется**, см. §6.3 |
| Операционное fail-closed предусловие закрытия старых писателей | Минимум, если fence отклонён (§6.4) |

### 6.2 Provisioner × Provisioner, × lifecycle, × deletion
- **× Provisioner.** `pg_advisory_xact_lock(sync_provision_lock_key(uid))`, где `sync_provision_lock_key = hashtextextended('sync_provision:'||uid, 0)`.
  Второй вызов ждёт, затем заново читает (R5) и видит закоммиченную control-строку ⇒ replay `existing`. Последняя защита — `PRIMARY KEY (user_id)`:
  `INSERT … ON CONFLICT (user_id) DO NOTHING` + `GET DIAGNOSTICS`; конфликт ⇒ replay, никогда не вторая строка и не второй epoch.
- **× Lifecycle-переход.** Provisioner **только** вставляет. Строка уже есть ⇒ ответ `existing`, **без** UPDATE и без `FOR UPDATE`. Переход
  (`resetting`, …) выполняет будущий привилегированный RPC по порядку 0028 (`deletion shared → control FOR UPDATE`); с provisioner они пересекаются
  лишь на INSERT/уникальном индексе. `lock_account` до коммита provisioner получает `sync_control_missing` (fail-closed).
- **× Deletion.** provisioner держит deletion(shared) до коммита ⇒ `account_deletion_begin` (эксклюзивный) ждёт; после коммита marker замораживает
  строку (0027-guard) и провизия невозможна. Если marker уже есть — шаг R5 видит его (свежий snapshot после lock) ⇒ `sync_account_deleted`, **без** записи.
  Если `auth.users` строки нет — `sync_no_user`/`sync_account_deleted`, INSERT не выполняется (FK тоже отказал бы).

### 6.3 Provisioner × legacy writer — точный серверный механизм (рекомендация, требует отдельного одобрения)
Факт: **каждый** существующий писатель следов закрыт серверным флагом строки `user_features(user_id)`:
journal/market — RLS `cloud_sync_enabled()` (0004:39–45, 0008); `journal_risk_*` — `cloud_sync IS TRUE` (review/0025:37,51); Q4 — `game_sync` (0014:44,357).
Флаги ставит **только оператор** (клиенту — SELECT). Поэтому достаточно закрыть гонку «флаг ↔ provisioner»:

1. **Шлюз (E6, без изменений существующих объектов).** В R5 provisioner читает `cloud_sync`/`game_sync`. TRUE ⇒ `legacy(writers_enabled)`. Если флаг был TRUE
   в момент любого оператора писателя, он закоммичен раньше ⇒ виден provisioner (свежий snapshot после lock) ⇒ eligible невозможен.
2. **Fence на включение флага (новая миграция, **отдельное** одобрение, трогает только таблицу флагов оператора, не писателей и не пользовательские данные).**
   `BEFORE INSERT OR UPDATE OF cloud_sync, game_sync ON public.user_features … WHEN (NEW.cloud_sync OR NEW.game_sync)` берёт
   `pg_advisory_xact_lock_shared(sync_provision_lock_key(NEW.user_id))`. Тогда включение флага полностью упорядочено относительно provisioner:
   флаг закоммичен **до** → provisioner видит TRUE → не eligible; **после** → control-строка уже есть, следы появляются у `existing`-аккаунта (штатно).
   Промежуточного состояния «provisioner прочитал FALSE, флаг закоммитился до коммита provisioner» нет: триггер ждёт эксклюзивный lock.
   Отсутствующая строка `user_features` (фантом) тоже закрыта: lock — advisory по uid, а не по строке. Колонка `game_sync` есть только после 0014 (Q-цепочка): триггер создаётся по каталогу, на Ц-цепочке следит только за `cloud_sync`.
3. **Service-role писатели Q4** (`game_begin_migration` …) флагом `game_sync` не закрыты на создание `game_accounts`. Для Q4-цепочки обязательно предусловие §6.4
   (эти точки входа вызываются API-слоем только после `account_control`/legacy-решения; до утверждения — они выключены флагами приложения
   `NEXT_PUBLIC_AYRA_SERVER_ECONOMY`, а в Production Q4 не применён). Провизия при наличии **любой** строки `game_accounts` ⇒ `legacy`.

### 6.4 Fail-closed альтернатива (если fence-триггер отклонён)
Policy-таблица содержит `writers_closed_at` + `writers_closed_by` (атрибутация оператора): провизия разрешена только если оператор зафиксировал
закрытие **старых клиентов** и заморозку выдачи флагов `cloud_sync`/`game_sync` для аккаунтов `≥ new_accounts_since` (процедура — вне миграции).
Остаточное окно: оператор включает флаг для нового аккаунта в миллисекундах provisioning-транзакции. Последствие ограничено (E4): control-строка
`active`, домены `not_implemented`; следы остаются на сервере нетронутыми. Обнаруживается пост-фактум запросом
«следы с `updated_at` ≤ `provision_audit.provisioned_at` у provisioned-аккаунта» (оператор переводит аккаунт в `migration_required` будущим RPC).

### 6.5 Итог по сериализации
| Пара | Механизм | Остаточный риск |
|---|---|---|
| Provisioner × Provisioner | provision-lock + PK + `ON CONFLICT DO NOTHING` | нет |
| Provisioner × Deletion | deletion(shared) до коммита; marker заморожен guard | нет |
| Provisioner × Lifecycle | только INSERT; существующая строка не трогается | нет |
| Provisioner × legacy writer (journal/market/risk) | шлюз E6 + fence на включение флага (§6.3) | нет при одобренном fence; окно §6.4 без него |
| Provisioner × Q4 service-role писатель | предусловие §6.4/E6 + `game_accounts` любая строка ⇒ legacy | окно до закрытия Q4-писателей |

## 7. FIX-04 — `provision_audit`, `provisioning_policy` и удаление аккаунта

Эскиз (**не миграция**, не применять):
```sql
CREATE TABLE sync_internal.provision_audit (
  user_id          uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  project          text NOT NULL REFERENCES sync_internal.environment(project),
  policy_anchor    timestamptz NOT NULL,          -- new_accounts_since на момент решения
  user_created_at  timestamptz NOT NULL,          -- что увидели
  traces_seen      jsonb NOT NULL,                -- снимок реестра: класс 2 = пусто, класс 3 справочно
  provisioned_at   timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE sync_internal.provision_audit ENABLE ROW LEVEL SECURITY;      -- политик нет
REVOKE ALL ON sync_internal.provision_audit FROM PUBLIC, anon, authenticated, service_role;   -- прямых API-grants нет
-- BEFORE UPDATE: всегда отказ. BEFORE DELETE: отказ, если auth.users строка жива (как control_delete_guard, 0028:180) —
-- каскад удаления аккаунта проходит. BEFORE TRUNCATE: отказ (как refuse_truncate, 0028:103).
SELECT public.account_deletion_protect_all();   -- guard INSERT/UPDATE по user_id (после marker запись невозможна)
```
- **Каскад.** `ON DELETE CASCADE` от `auth.users` ⇒ таблица очищается вместе с аккаунтом; она подпадает под `account_deletion_person_tables()` по колонке
  `user_id` (0027:55), RLS включён, владелец-колонка есть ⇒ `account_deletion_coverage()` (0027:124) должна вернуть **0 строк** (тест T-DEL-1).
- **Защита записи.** Guard `tr_account_deletion_guard_user_id` вешает `protect_all()` (миграция заканчивается его вызовом, как 0028:273/0029:577);
  provisioning после marker падает с `account_deletion_in_progress` ещё до нашей проверки (двойной барьер).
- **Запреты.** UPDATE/DELETE живого пользователя/TRUNCATE — отказ; штатный каскад Account Deletion разрешён и покрыт тестом.
- `provisioning_policy` — singleton без `user_id`: вне реестра таблиц человека; UPDATE/DELETE/TRUNCATE запрещены триггерами как у `environment`;
  `CHECK (new_accounts_since <= approved_at)`; нет API-grants; RLS включён. Строка вносится оператором (§11, решение D2).
- **Откат** (`0031.down.sql`): удаляет только функции/таблицы 0031; **отказывается**, если `provision_audit` непуст без явного подтверждения;
  `account_control` не удаляет никогда.

## 8. FIX-05 — полная матрица eligibility

### 8.1 Статусы
`new_eligible / existing / legacy / undetermined / blocked`. Приоритет (первое сработавшее): `no_user` → `blocked` → `existing` → `undetermined` → `legacy` → `new_eligible`.
`legacy` и `undetermined` различаются: `legacy` — **доказанный** признак (старше якоря, след, шлюз); `undetermined` — недостаточно данных. Неизвестность выигрывает у
`legacy`/`new_eligible`, но не у `blocked`/`existing`.

### 8.2 Матрица
| # | Ситуация (на сервере, один snapshot R5) | Eligibility | Provisioner | Клиент |
|---|---|---|---|---|
| 1 | `auth.uid()` пуст или пользователя нет в `auth.users` | — | `sync_no_user`, без записи | не провизионирует; повтор после входа |
| 2 | Marker без control-строки | `blocked(deleted)` | `sync_account_deleted`, без записи | показывает «удаляется»; ничего не пишет |
| 3 | Marker **и** control-строка | `blocked(deleted)`; ревизия производная (0028:257) | то же | то же; deleted не воскресает |
| 4 | control `lifecycle='resetting'` | `existing(resetting)` | replay без записи, **не** сбрасывает | ждёт завершения reset |
| 5 | control `migration_required` | `existing(migration_required)` | replay | будущий путь legacy-миграции; **не** new |
| 6 | control `clean_start_required` | `existing(clean_start_required)` | replay | решение пользователя вне 05B |
| 7 | control `active` | `existing(active)` | replay (идемпотентно) | обычный bootstrap |
| 8 | control `lifecycle='deleted'` без marker (устаревший кандидат) | ошибка `sync_control_inconsistent_deletion` (0028:259) | без записи | fail-closed |
| 9 | Несовместимые project/protocol/schema клиента или окружения | ошибка `check_environment` (`sync_project_mismatch`/`sync_client_incompatible`/`sync_environment_unconfigured`) | без записи | обновление клиента/конфигурации |
| 10 | control есть, `project`/`schema_version` не совпали | `sync_control_incompatible` | без записи | fail-closed |
| 11 | Нет control, нет marker, **policy отсутствует** | `undetermined(policy_missing)` | `sync_not_eligible`, без записи | ждёт, ничего не создаёт |
| 12 | `created_at` в будущем (`> now()`) | `undetermined(created_at_future)` | `sync_not_eligible` | — |
| 13 | `created_at < new_accounts_since` | `legacy(before_anchor)` | отказ | legacy discovery; capture/backup до destructive hydration |
| 14 | `created_at = new_accounts_since` (равенство) | **eligible** (граница включена, `≥`); тест на микросекунды | provisioning | — |
| 15 | `created_at > new_accounts_since`, нет следов, нет флагов, реестр полон | `new_eligible` | создаёт control `active` + audit | bootstrap после provisioning |
| 16 | Любой след класса 2 (в т.ч. tombstone, Storage) | `legacy(server_trace:<источник>)` | отказ | legacy discovery |
| 17 | `cloud_sync`/`game_sync` = TRUE | `legacy(writers_enabled)` | отказ | legacy discovery |
| 18 | Источник нечитаем / `registry_incomplete` / Storage недоступен | `undetermined(<причина>)` | отказ | повтор позже |
| 19 | Повторный provisioning (потеря ACK, второй вызов) | `existing(active)` | replay, **эпоха не меняется**, строка не создаётся | продолжает bootstrap |
| 20 | Ошибочная классификация `new`, а на устройстве legacy-копия | `existing(active)`, домены `not_implemented` | — | локальная копия остаётся нетронутой (E4): bootstrap не загружает/не удаляет; legacy evidence доступна для будущего capture |
| 21 | Клиент offline/нет ответа | не статус сервера | не вызывается | «статус неизвестен», не новизна |

### 8.3 Запреты на provisioner (проверяются тестами)
Нет `INSERT/UPDATE` в `game_*`, `journal_*`, `market_*`, `risk_internal.*`, `profiles`, `user_features`, ledger; нет изменения XP/Coins/rewards; нет
вызова `game_mig_*`/`game_economy_transition`; нет сброса epoch; нет UPDATE существующей control-строки.

### 8.4 Ошибочная классификация — почему обратима
`new` ошибочно ⇒ провизионирована пустая `active`-строка, локальные данные и серверные следы не тронуты, домены `not_implemented`; оператор видит аккаунт в
`provision_audit` (аудит-снимок) и переводит его в `migration_required` будущим привилегированным RPC. `legacy` ошибочно ⇒ новый аккаунт остаётся без sync до
оператора (безопасная сторона).

## 9. Транзакция provisioning и протокол bootstrap (после утверждения)

`public.sync_provision_account(p_project, p_protocol, p_schema) → jsonb`, `GRANT EXECUTE` только `authenticated`, UID = `auth.uid()`.
1. R2–R4 (§4.2): `require_read_committed` → uid → `check_environment` → **deletion(shared)**.
2. Отдельный оператор: marker? ⇒ `sync_account_deleted`. Отдельный оператор: **provision(exclusive)** (`sync_provision_lock_key`).
3. R5: один оператор — control, marker, `created_at`, policy, следы, флаги, реестр. Control есть ⇒ replay (без записи).
4. Не `new_eligible` ⇒ `sync_not_eligible(<причина>)`, без записи.
5. `INSERT account_control (user_id, project, lifecycle='active')` (epoch/revision назначает триггер 0028) и `INSERT provision_audit`. Откат целиком при ошибке.

`public.sync_bootstrap(p_project, p_protocol, p_schema) → jsonb` — read-only, R1–R5, **без** provision-lock: `account`, `project`, capabilities, `eligibility`
(информационная), `control` (`dataEpoch`, `controlRevision`, `lifecycle`; для deleted — производная ревизия), `migration` (Q4 как факт или `unavailable`),
`timezonePolicy` (`unavailable`), `head`, `coverage[]` (`not_implemented|unavailable|partial|complete` на каждый домен реестра), `snapshot`. Неизвестное
никогда не превращается в 0/пусто/Synced. Отдельный `public.sync_account_eligibility(...)` — read-only, R1–R5.

## 10. Матрица состояний клиента (контракт будущего координатора)
| Ситуация | Результат |
|---|---|
| Guest → A | bootstrap A; guest-копия остаётся локальным доказательством, не загружается |
| A → Guest → B; A → Guest → B → A | поколение владельца растёт; поздний ответ A не меняет B (SYNC-05A scope/generation) |
| Logout / смена epoch / удаление во время запроса | ответ отбрасывается по scope/generation/epoch; deleted → blocked |
| Offline / unavailable при первом входе | статус неизвестен, provisioning не вызывается, повтор |
| Потеря ответа после provisioning | повтор → replay `existing` |
| Рестарт во время hydration | hydration помечается атомарно; частичные страницы не дают «hydrated» |
| Частично доступные домены / несовместимый ответ | домен `partial/unavailable`; повреждённый ответ → отказ, ничего не применяется |

## 11. DDL/RLS/grants (эскиз; **не миграция**, не применять) и решения владельца

`0031_sync_provisioning.sql` (+ `.down.sql`): таблицы `sync_internal.provisioning_policy`, `sync_internal.provision_audit` (RLS, `REVOKE ALL` у API-ролей,
триггеры запрета UPDATE/DELETE/TRUNCATE); функции `sync_internal.account_eligibility(uuid)`, `sync_internal.provision_lock_key(uuid)`,
`public.sync_account_eligibility(...)`, `public.sync_provision_account(...)`, `public.sync_bootstrap(...)` — `REVOKE ALL … FROM PUBLIC, anon, authenticated, service_role`,
затем `GRANT EXECUTE … TO authenticated` только трём public. Миграция заканчивается `SELECT public.account_deletion_protect_all();` и проверкой
`account_deletion_coverage()` (нужно 0 строк). Отдельная миграция fence-триггера на `user_features` (§6.3 п.2) — **только после** отдельного решения.
Миграции 0028–0030, hash v1, Auth/Journal/Risk/Prop/экономика/UI не меняются; `game_mig_activate_new` клиенту не открывается.

**Оставшиеся решения владельца / AYRA CORE:**
- **D1.** Утверждение E1–E8 (в т.ч. что `legacy`/`undetermined` всегда fail-closed).
- **D2.** Значение и процедура фиксации `new_accounts_since` и момента закрытия старых клиентов/PWA-кэша. **Якорь не устанавливается.**
- **D3.** Состав класса 2 и класса 3 (§5.2), в частности: `journal_settings` и tombstone — след; `notification_*`/`profiles` — не след.
- **D4.** Fence-триггер на `user_features` (§6.3 п.2) — одобрить отдельной миграцией, либо принять операционное предусловие §6.4.
- **D5.** Закрытие Q4 service-role точек входа до Q4-цепочки (§6.3 п.3) и их связь с `cloud_active` — отдельное согласование с экономикой.
- **D6.** Lifecycle новой control-строки: рекомендуется `active` с доменами `not_implemented`; альтернатива — `migration_required` до первого адаптера.
- **D7.** Разрешён ли клиентский вызов provisioner через `authenticated` (UID только `auth.uid()`).
- **D8.** Путь оператора для ошибочно провизионированного аккаунта (§8.4): какой RPC и кто вправе.

## 12. План PostgreSQL 16 (независимые соединения, как 0028–0030; запускается после утверждения)

**Базовые 13 сценариев задания:** 40 параллельных provisioning одного UID (одна строка, один epoch); потеря ACK; abort; provisioning × deletion;
× epoch transition; два аккаунта; старый аккаунт с пустым браузером → `legacy`; legacy без cloud-записей не `new`; чужой UID/недопустимый lifecycle;
snapshot × writer; медленный commit/rollback; snapshot/cursor без пропусков/дублей; XP/Coins/rewards не меняются.

**FIX-01 (MVCC/барьер), две сессии, `pg_locks`/`pg_stat_activity` для ожиданий:**
- T-MVCC-1: S1 `BEGIN; account_deletion_begin(u)` (marker uncommitted, держит эксклюзивный lock); S2 `sync_bootstrap` блокируется; S1 `COMMIT` ⇒ S2 возвращает `blocked(deleted)`, **не** `active`.
- T-MVCC-2: то же для `sync_provision_account`: после коммита marker — `sync_account_deleted`, control-строка **не** создана.
- T-MVCC-3: helper `account_eligibility` вызван под устаревшим snapshot (REPEATABLE READ) ⇒ RPC отклоняет `require_read_committed`; прямой вызов helper без grants недоступен API-ролям.
- T-MVCC-4: S1 `bootstrap` держит shared; S2 `account_deletion_begin` ждёт; S1 коммитит ⇒ удаление проходит; поток из 50 читателей не «морит» удаление (завершается за ограниченное время).
- T-MVCC-5: статический тест: у `sync_provision_account/sync_bootstrap/sync_account_eligibility` `provolatile='v'`, `prolang=plpgsql`, `prosecdef`, `proconfig` содержит `search_path=`; в теле lock и читающий оператор — разные операторы.
- T-MVCC-6: bootstrap — нет DML (`pg_stat_xact_user_tables` без изменений), нет row-lock (`pg_locks` без `RowShareLock`).
- T-MVCC-7: head+control+marker+coverage в bootstrap из одного snapshot: конкурентный writer 0029 не создаёт расхождения cursor/feed (скан пропусков/дублей).

**FIX-02 (реестр):**
- T-REG-1: для каждой таблицы из `account_deletion_person_tables()` на **обеих** цепочках (Production+0026+0023/0024+0027+0028–0030, полная Q4) есть запись реестра; добавление фиктивной person-таблицы без записи ⇒ `registry_incomplete`.
- T-REG-2: по одному следу каждого источника класса 2 (включая tombstone `deleted_at`, файл Storage без строки, `risk_internal.heads` с revision 0, `game_accounts.state='local'`) ⇒ `legacy`; класс 1/3 не влияет.
- T-REG-3: отсутствующая таблица (цепочка Ц без Q4) ⇒ известное отсутствие; нечитаемая таблица (REVOKE у владельца функции в тесте) ⇒ `undetermined`, не `new_eligible`.
- T-REG-4: `cloud_sync` или `game_sync` = TRUE без строк ⇒ `legacy(writers_enabled)`.

**FIX-03 (конкурентность):**
- T-CON-1 provisioner × provisioner (40 сессий, один UID) ⇒ ровно одна `account_control`, один epoch, один `provision_audit`; остальные — replay.
- T-CON-2 provisioner × legacy writer: S1 `BEGIN; INSERT journal_trades` (флаг TRUE закоммичен раньше) ⇒ provisioner видит флаг ⇒ `legacy`. S1 включает флаг (с fence): S2 provisioner держит lock — S1 ждёт; после коммита provisioner S1 включает флаг, control уже есть.
- T-CON-3 (без fence, вариант §6.4): флаг включается между чтением и коммитом provisioner ⇒ аккаунт `active`+следы; детектор §6.4 находит его; данных не потеряно.
- T-CON-4 provisioner × lifecycle: S1 держит `control FOR UPDATE` (будущий reset); provisioner не ждёт и не обновляет — replay; обратный порядок.
- T-CON-5 provisioner × deletion: S1 provisioner держит deletion(shared)+provision; S2 `account_deletion_begin` ждёт, затем marker; control-строка заморожена; повторный provisioning ⇒ `sync_account_deleted`.
- T-CON-6 порядок блокировок: нет deadlock в комбинации {provisioner, deletion, flag-enable, lock_account}; `deadlock_timeout` не срабатывает ни в одном прогоне 1000 итераций.
- T-CON-7 `ON CONFLICT`: два provisioner обходят lock (искусственно) ⇒ PK даёт одну строку.

**FIX-04 (audit и удаление):**
- T-DEL-1 `account_deletion_coverage()` пуст после 0031 на обеих цепочках; `provision_audit` и `provisioning_policy` классифицированы.
- T-DEL-2 прямые `INSERT/UPDATE/DELETE/TRUNCATE` от `anon/authenticated/service_role` ⇒ отказ; RLS без политик; нет grants.
- T-DEL-3 удаление **уже provisioned** аккаунта: marker → guard запрещает запись в `provision_audit` и `account_control`; финальное удаление `auth.users` каскадом очищает control, receipts, feed, cursor и audit; `0027`-покрытие чистое.
- T-DEL-4 конкурентная запись: S1 provisioning-повтор/replay и S2 `account_deletion_begin` в обе очерёдности; ни одной «висящей» строки после каскада.
- T-DEL-5 повторное создание auth-пользователя с тем же UUID: epoch/revision выше всех выданных (sequences), старый epoch не получает полномочий.
- T-DEL-6 `0031.down` на пустой/непустой audit; `account_control` не удаляется никогда.

**FIX-05 (матрица):** по тесту на каждую строку §8.2 (1–21), включая границу `created_at = new_accounts_since` (микросекунды), `created_at > now()`, отсутствующую policy,
`resetting`/`migration_required`/`clean_start_required` (provisioner не сбрасывает и не меняет epoch), повторный provisioning, несовместимые project/schema.

**Общие:** негативные RLS/grants для каждого нового объекта; PGlite-миграции (применение дважды, `0031.down`, повторное применение); hash parity 5000/5000;
регрессия SYNC-01–05A; отсутствие изменений `game_*`/`journal_*`/`market_*`/`risk_internal.*`/ledger/XP/Coins после provisioning (счётчики до/после).

## 13. Что НЕ сделано и почему
Миграция 0031, provisioner, bootstrap и клиентский координатор **не реализованы**: единственная содержательная часть — правило E1–E8 и якорь — не утверждена, а реализация без неё
означала бы самостоятельную политику классификации старых аккаунтов. RED→GREEN не приводится: дефектов в утверждённых 0028–0030 и SYNC-05A не выявлено; тесты §12 описывают
будущие функции. Утверждения о поведении PG (snapshot VOLATILE/STABLE, очередь advisory-lock) опираются на документацию PostgreSQL и исходники 0028/0030; их подтверждение —
сценарии T-MVCC/T-CON на PG16 после утверждения. Остаточные риски: якорь зависит от оператора (граница; ущерб ограничен E4); окно закрытия старых клиентов (§6.4); Q4-писатели (D5).

После утверждения: PR 05B-1 (0031 + PG16 concurrency; fence — отдельной миграцией по D4) и PR 05B-2 (клиентский bootstrap-координатор, не подключён к runtime).
