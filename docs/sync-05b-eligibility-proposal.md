# SYNC-05B — аудит, контракт eligibility и provisioning (на согласование)

**Статус: BLOCKED на решении владельца / AYRA CORE.** Документ — архитектурный контракт и план проверок. Кода, SQL-миграции
и подключения к runtime здесь **нет**: правило, отличающее новый аккаунт от legacy, не утверждено
(`automatic-cross-device-sync-architecture.md` §5.4, §8 «Ограничение автоматизации», §15 п.3), а текущая схема его не даёт.
База: `origin/main` `9f67da7` (SYNC-05A, #311, слит). Свободный номер миграции по всем веткам: **0031**.
Ревизия 2 (к `41111f7`): FIX-01 MVCC и барьер удаления (§4), FIX-02 реестр серверных следов (§5), FIX-03 конкурентная eligibility (§6),
FIX-04 `provision_audit` и покрытие удаления (§7), FIX-05 матрица (§8).
**Ревизия 3 (к `67285d3`, ревью AYRA CORE «FINAL ARCHITECTURE HARDENING»):** FIX-06 сценарий `TRUE → FALSE` и активный legacy writer —
**подтверждён воспроизведением**, строгий контракт «историческая отметка + fence» (§6.3–§6.4); FIX-07 единый snapshot, противоречие R5/R6
устранено (§4.2); FIX-08 строгий реестр источников (§5); FIX-09 закрытие несовместимых writers по итоговым grants обеих цепочек (§6.5–§6.7);
согласованы приоритеты матрицы (§8), формулировка гарантий `ON CONFLICT` (§9), решения D1–D9 (§11).
Чёткое разделение «**доказано экспериментом на синтетической схеме PostgreSQL 16.16**» и «**будущий тест на реальных объектах**» — §14;
скрипты и вывод — `docs/sync-05b-experiments.md`. Ничего из описанного не реализовано; RED→GREEN для будущих функций не заявляется.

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
  владельца**; миграция её **не** создаёт. Нет строки → `new_eligible` невозможен: аккаунт без доказанных признаков legacy получает `undetermined(policy_missing)`; доказанный legacy (след, запись истории, флаг) остаётся `legacy` (приоритеты §8.1).
  **Эффективная граница** `effective_since = GREATEST(new_accounts_since, writer_fence_state.installed_at)` (E9): аккаунт, созданный до
  установки fence, никогда не `new_eligible`, потому что включения флагов до fence не зафиксированы историей. `GREATEST` в PostgreSQL игнорирует NULL: без строки `writer_fence_state`
  значение вырождается в якорь, но P4 всё равно блокирует provisioning (`fence_not_enabled`), поэтому вырождение безопасно. `GREATEST` в PostgreSQL игнорирует NULL: без строки `writer_fence_state`
  значение вырождается в якорь, но P4 всё равно блокирует provisioning (`fence_not_enabled`), поэтому вырождение безопасно.
- **E2 — новизна.** `new_eligible` ⇔ **выполнены все** предусловия P1–P13 (§8.1). **Равенство** `created_at = effective_since`
  само по себе eligible **не** даёт: остальные предусловия обязательны (граница включена только как «≥» внутри P3).
- **E3 — следы.** Только класс 2 реестра §5.2 (реальные данные пользователя), включая мягко удалённые строки (`deleted_at IS NOT NULL`),
  файлы Storage и **`sync_internal.writer_history`** (E9 — решающий исторический признак).
- **E4 — ограниченный ущерб.** Provisioner создаёт только пустую control-строку и audit-запись. Bootstrap никогда не загружает
  INITIAL_GAME_STATE и не уничтожает локальные pending/drafts/conflicts/legacy evidence. Ошибочное `new` не теряет данных (§6.7).
- **E5 — граница Q4/экономики.** Provisioner не вызывает `game_mig_activate_new`/`game_economy_transition`, не создаёт
  `game_accounts/game_profile/ledger`, не начисляет XP/Coins/rewards, не открывает игровой день и не меняет Journal/Risk/Prop/Auth.
- **E6 — флаги как текущий факт.** `user_features.cloud_sync` или `game_sync` = TRUE ⇒ `legacy(writers_enabled)`. **Флаг — не долговечный
  факт** (оператор может вернуть FALSE, удалить строку, а ранее начатая транзакция писателя ещё не закоммичена): поэтому одного E6 **недостаточно**,
  решающим является E9 (воспроизведено, §6.3).
- **E7 — полнота реестра** (§5.3): любая «таблица человека» из `account_deletion_person_tables()`, которой нет в реестре следов,
  ⇒ `undetermined(registry_incomplete)`.
- **E8 — неизвестность не равна отсутствию** (§5.3): обязательная таблица отсутствует, структура неожиданна, видимость строк не доказана,
  источник нечитаем ⇒ `undetermined`. Известное отсутствие — только для **опциональной** таблицы в **подтверждённой цепочке** (§5.3).
- **E9 — неизменяемая история допуска к legacy-записи и fence (строгий серверный контракт, §6.4).** Любое включение `cloud_sync`/`game_sync`
  записывается **в той же транзакции** в `sync_internal.writer_history` (первичный ключ `user_id`, только INSERT, DELETE только каскадом
  удаления аккаунта) и упорядочивается относительно provisioner общим provision-lock. Запись истории ⇒ `legacy(writers_ever_enabled)`
  **навсегда**, независимо от текущего значения флага и от наличия строки `user_features`. Отсутствие или отключённость fence-триггера ⇒
  `undetermined(fence_not_enabled)`.
- **E10 — после provisioning legacy writers не разрешаются штатно.** Fence отказывает во включении флагов для аккаунта с `provision_audit`
  (`sync_writers_forbidden_for_provisioned_account`), пока оператор не провёл отдельный путь реклассификации (§6.7, D8). Открытие legacy-записи
  для provisioned-аккаунта — **не** обычное поведение и **не** операция оператора «на лету».
- **E11 — Q4 не должен обходить провизию.** Если в каталоге есть `public.game_accounts` (Q4-цепочка), `new_eligible` допустим только при
  установленном guard-триггере на `game_accounts`, отказывающем в строке для provisioned-аккаунта (D5); иначе `undetermined(q4_unguarded)`.
  На цепочке Production (Q4 отсутствует) E11 не действует.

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

### 4.2 Обязательные правила для `sync_provision_account`, `sync_account_eligibility`, `sync_bootstrap` (ревизия 3: R5/R6 согласованы)
- **R1.** Внешние RPC — `LANGUAGE plpgsql`, **VOLATILE** (по умолчанию), `SECURITY DEFINER`, `SET search_path = ''`. **Запрещены**
  `STABLE`/`IMMUTABLE` и `LANGUAGE sql` для любой точки входа: они сохраняют snapshot вызывающего запроса, взятый до ожидания lock.
- **R2.** Первый оператор: `PERFORM sync_internal.require_read_committed()` (REPEATABLE READ/SERIALIZABLE → ошибка до любой блокировки).
- **R3.** `auth.uid()` (нет → `sync_no_user`), `check_environment` (project/protocol/schema; читает неизменяемую `environment`, snapshot не важен).
- **R4.** **Отдельный** оператор `PERFORM pg_advisory_xact_lock_shared(public.account_deletion_lock_key(u))` — первая блокировка во всех путях;
  у provisioner следом **отдельный** оператор `pg_advisory_xact_lock(sync_internal.provision_lock_key(u))` (§6.2).
- **R5 (единственный читающий оператор).** После R4 RPC содержит **ровно один** читающий оператор вида `SELECT sync_internal.<snapshot_fn>(…) INTO v_row`.
  Всё, от чего зависит ответ (control, marker, `auth.users.created_at`, policy, `writer_fence_state`, `writer_history`, флаги, следы по реестру,
  проверка реестра E7, для bootstrap ещё head и coverage), читается **этим оператором** — напрямую или через helpers по R6. Snapshot берётся
  в начале этого оператора, **после** возврата lock, поэтому видит всё, что закоммитилось за время ожидания.
- **R6 (helpers внутри снимка).** Каждая функция, вызываемая из R5 **прямо или транзитивно** (включая probe реестра с динамическим `EXECUTE`
  и блоками `EXCEPTION`), обязана быть **`STABLE`** (или вставляемым SQL). `VOLATILE` helper **запрещён**: каждый его внутренний запрос получает
  **новый** snapshot и даёт смешанный результат (эксперимент M-1/M-4: `old/new`; STABLE: `old/old`, §14). Прежняя формулировка «по умолчанию VOLATILE»
  **удалена** — она противоречила R5. Дополнительно: helpers не имеют grants API-ролей, ничего не пишут, не берут блокировок.
  Подтверждается двумя тестами: статическим (`provolatile='s'` для каждой функции явного списка helpers, T-MVCC-5) и динамическим с
  **отрицательным контролем** — тот же сценарий с намеренно `VOLATILE` helper обязан дать смешанный результат (T-MVCC-8/9), иначе тест нечувствителен.
- **R7.** Bootstrap — read-only: ни DML, ни `FOR UPDATE`, **не** берёт provisioning-lock (§6). Его `eligibility` — информационная,
  не разрешение: provisioner заново перечитывает всё под своими блокировками.
- **R8.** Provisioner пишет **только** после R5 под эксклюзивным provisioning-lock; любая ошибка → откат целиком.
- **R9 (объединение запрещено).** Ожидание lock и чтение нельзя сливать в один оператор: эксперимент M-7 — слитый оператор не видит marker,
  закоммиченный во время ожидания (`active` вместо `blocked(deleted)`); раздельные операторы видят (`blocked(deleted)`).

### 4.3 Порядок блокировок (единый, без циклов)
provisioner: `deletion(shared)` → `provision(exclusive)` → `account_control INSERT` → `provision_audit INSERT`; fence-триггер: `deletion(shared)` → `provision(shared)` → `writer_history INSERT`.
**Инвариант: на любом пути `deletion` берётся раньше `provision`.** Нарушение (fence с порядком provision→deletion) вместе с `account_deletion_begin` и provisioner даёт мягкую взаимоблокировку: запрос ждёт `deadlock_timeout` (эксперимент D-1/D-4); PostgreSQL разрешает её перестановкой очереди без отката, но это потеря живучести. Существующий порядок 0028 (`deletion shared → control FOR UPDATE`) сохраняется; provisioner **никогда** не берёт
`control FOR UPDATE` и не обновляет существующую control-строку. Удаление берёт deletion-lock эксклюзивно и **не** берёт provision-lock,
поэтому цикла нет: удаление ждёт provisioner (shared deletion), provisioner не ждёт удаления после R4.

### 4.4 Что именно проверяют двухсессионные сценарии (план §12)
Читатель до/после коммита marker, provisioner до/после marker, удаление во время ожидания lock, проверка, что удаление не «голодает»
под потоком читателей, и что чтение под REPEATABLE READ отклоняется.

### 4.5 Что доказано экспериментом (синтетическая схема, PostgreSQL 16.16) — подробности §14
READ COMMITTED, одна конкурентная транзакция атомарно меняет `ta` и `tb` между двумя чтениями одного ответа:

| Конструкция | Результат (`ta/tb`) |
|---|---|
| один оператор + `VOLATILE` helper (отрицательный контроль) | `old/new` — **смешанный** |
| один оператор + `STABLE` helper | `old/old` |
| один оператор + `STABLE` helper с динамическим `EXECUTE` и блоком `EXCEPTION` | `old/old` |
| один оператор + `VOLATILE` helper с динамическим `EXECUTE` | `old/new` — смешанный |
| RPC из двух читающих операторов | `old/new` — смешанный |
| RPC из одного читающего оператора + `STABLE` helper | `old/old` |
| lock и чтение — отдельные операторы / слитый оператор | `blocked(deleted)` / `active` (**неверно**) |

Эксперимент проверяет **свойство PostgreSQL**, а не реальные функции 0031 (их нет): реальные RPC и helpers проверят T-MVCC-1…12 после утверждения.

## 5. FIX-02 / FIX-08 — строгий реестр серверных источников

### 5.1 Классы
1. **Системная автоматическая запись** — создаётся без действия пользователя; **не** след.
2. **Реальные данные пользователя** — след; ⇒ `legacy`. Сюда же `writer_history` (исторический признак допуска к legacy-записи).
3. **Опциональный источник** — не влияет на eligibility (создаётся и у новых аккаунтов); читается только для audit-снимка; сбой чтения
   фиксируется в снимке как `unreadable`, **не** меняет статус и **не** превращается в «пусто».
4. **Неизвестный/недоступный** — ⇒ `undetermined` (никогда не «пусто»).

### 5.2 Реестр (Ц = цепочка Production после 0025/0026/0023/0024/0027–0030; Q = полная Q4-цепочка из `migrations/`)

Колонки: **О/Н** — обязательный/опциональный; **структура** — что проверяется по каталогу в том же snapshot; **чтение** — роль и права (читает
`SECURITY DEFINER` функция, не клиент); **RLS** — как RLS влияет на чтение.

| Источник | О/Н | Цепочки | Ожидаемая структура / owner-колонка | Чтение: роль и права | RLS | Отсутствие таблицы |
|---|---|---|---|---|---|---|
| `public.user_features` (`cloud_sync`; `game_sync` только Q, 0014) | **О** | Ц, Q | PK `user_id uuid`; `cloud_sync boolean NOT NULL`; `game_sync` ищется по `pg_attribute`, его отсутствие в Ц — известно | владелец функции; клиенту только SELECT своей строки | владелец обходит RLS, если нет `FORCE` (проверка U3) | `undetermined(required_missing)` |
| `journal_accounts/trades/strategies/no_trades/day_plans/week_plans/notes/import_batches/settings` | **О** | Ц, Q | `user_id uuid` (FK `auth.users`), `deleted_at` необязателен; любая строка, **включая** `deleted_at IS NOT NULL` | владелец функции | RLS включён; клиентская политика `auth.uid()=user_id`; владелец обходит (U3) | `undetermined(required_missing)` |
| `journal_attachments` | **О** | Ц, Q | `user_id uuid`; файл может появиться раньше строки | владелец функции | как выше | `undetermined(required_missing)` |
| `storage.objects`, bucket из `account_deletion_buckets()` (`journal-attachments`) | **О** | Ц, Q | префикс имени `<uid>/` (0023:113–120, уже читается процедурой удаления); `bucket_id = ANY(buckets)` | владелец функции; Storage недоступен ⇒ ошибка чтения | RLS на `storage.objects` включён: полная видимость строк **доказывается** U3, иначе `undetermined` | `undetermined(required_missing)` |
| `market_user_data` | **О** | Ц, Q | `user_id uuid` | владелец функции | как выше | `undetermined(required_missing)` |
| `risk_internal.heads / objects / operations` | **Н** | **только Ц** (0025 в `review/`) | `user_id uuid`; `heads` — первая запись CAS | владелец функции; **нет** API-grants (аудит §6.5: 0/0/0), RLS без политик | RLS включён, политик нет ⇒ видимость только владельцу/BYPASSRLS (U3) | известное отсутствие, **если** цепочка подтверждена (U4) |
| Группа Q4: `game_accounts, game_profile, game_ledger, game_source_claims, game_days, game_imports, game_reconciliations, game_legacy_reviews, game_migration_audit, game_migration_windows, game_achievements` | **Н**, группа «всё или ничего» | **только Q** | `user_id uuid` (для дочерних — `user_id` проверяется каталогом; иначе `structure_unexpected`); **любая** строка, включая `game_accounts.state='local'` | владелец функции; API-ролям нет INSERT/UPDATE (аудит §6.5) | RLS включён (политики SELECT своей строки и `game_migration_admin`); владелец обходит (U3) | известное отсутствие группы **целиком** (U4); частично ⇒ `undetermined(q4_partial)` |
| `public.account_deletions` (marker) | **О** | Ц, Q (после 0023) | `user_id uuid` | `account_deleting()` (STABLE, 0023:83) в снимке | — | `undetermined(required_missing)` |
| `sync_internal.account_control` и таблицы 0029 (`command_receipt`, `entity_revision`, `account_cursor`, `change_feed`) | **О** | после 0028/0029 | `user_id uuid` | владелец функции | RLS включён, API-grants нет | `undetermined(required_missing)`; строки 0029 **без** control ⇒ `undetermined(sync_internal_orphan)` |
| `sync_internal.provision_audit` (новая) | **О** | после 0031 | см. §7 | владелец функции | RLS без политик | `undetermined(required_missing)`; audit **без** control ⇒ `undetermined(audit_without_control)`; не след |
| `sync_internal.writer_history` (новая), `writer_fence_state` (синглтон) | **О** | после fence-миграции (D4) | см. §6.4 | владелец функции | RLS без политик | без них `new_eligible` невозможен: `undetermined(fence_not_enabled)` |
| `profiles` (авто `handle_new_user`) | **О** | Ц, Q | класс 1 | — (не читается для решения) | — | в реестре для E7 |
| `notifications` | **О** | Ц, Q | класс 1 (INSERT-политики для клиента нет, 0011) | — | — | в реестре для E7 |
| `notification_settings`, `notification_preferences`, `telegram_identities`, `link_tokens`, `audit_log` | **Н** | Ц, Q | класс 3 | читаются **только** для audit-снимка | — | отсутствие/сбой ⇒ `unreadable` в снимке, статус не меняется |
| `game_privacy_stats, game_deletion_log, game_mission_sources, game_shadow_diagnostics, …` (без владельца) | — | Q | не таблицы человека (нет `user_id`) | не читаются | — | вне E3; E7 их не требует |
| Любая **иная** таблица человека из `account_deletion_person_tables()` | — | любая | — | — | — | `undetermined(registry_incomplete)` (E7) |

### 5.3 Правила обработки (E7, E8, U1–U8)
- **U1.** Обязательная таблица отсутствует ⇒ `undetermined(required_missing:<rel>)`.
- **U2 (структура).** Для каждой найденной таблицы (обязательной **и** опциональной) проверяется по `pg_attribute`: owner-колонка есть и имеет ожидаемый тип.
  Неожиданная структура ⇒ `undetermined(structure_unexpected:<rel>)` — в том числе у опциональной таблицы, потому что её содержимое неизвестно.
- **U3 (видимость строк).** «Строк нет» признаётся фактом, только если полная видимость строк **доказана** в том же snapshot:
  `NOT relrowsecurity` **или** роль выполняющей функции `rolsuper`/`rolbypassrls` **или** (она владелец таблицы и **не** `relforcerowsecurity`),
  и `has_table_privilege(…,'SELECT')`. Не доказано (скрытые RLS-строки, `FORCE ROW LEVEL SECURITY`, нет права) ⇒
  `undetermined(rows_not_provably_visible:<rel>)`. Пустой результат запроса при недоказанной видимости **не** принимается за отсутствие данных.
- **U4 (известное отсутствие).** Только для **опционального** источника и только в подтверждённой цепочке: Ц — `risk_internal.heads` есть, группа Q4
  отсутствует **целиком**; Q — `game_accounts` есть и группа Q4 присутствует **целиком**; обе группы — допустимая будущая цепочка. Ни одной —
  `undetermined(chain_unconfirmed)`. Частичная группа Q4 — `undetermined(q4_partial)`.
- **U5 (ошибка чтения).** Любая ошибка (`insufficient_privilege`, `undefined_column`, `lock_not_available`, таймаут, `undefined_table` для обязательной)
  ⇒ `undetermined(source_unreadable:<rel>:<sqlstate>)`; исключение не глотается и не подменяется FALSE. Реализация probe — `STABLE` plpgsql с блоком
  `EXCEPTION`, возвращающим трёхзначный результат (есть/нет/неизвестно); он остаётся в общем snapshot (эксперимент M-3: `old/old`).
- **U6 (полнота, E7).** В начале R5 `account_deletion_person_tables()` (0027:55; учитывает любые схемы и каскадных потомков) сверяется с реестром;
  таблица человека вне реестра ⇒ `registry_incomplete`. Миграция, добавляющая такую таблицу, обязана внести её в реестр (CI: T-REG-1/2).
  Все **новые** person-таблицы 0031/fence (`provision_audit`, `writer_history`) входят в реестр с явным классом (см. таблицу).
- **U7.** Класс 3 не участвует в статусе; сбой его чтения фиксируется в снимке.
- **U9 (снимок каталога).** `to_regclass`, `has_table_privilege`, `pg_attribute`/`pg_trigger` и разрешение имён в динамическом `EXECUTE` используют **каталожный snapshot**, а не snapshot данных оператора:
  эксперимент M-3 доказывает согласованность **строк данных**, но не согласованность с DDL, выполняемым параллельно. Параллельный DDL приводит к ошибке чтения (U5) ⇒ `undetermined`, а не к смешанному ответу.
- **U10 (владелец функции).** U3 требует, чтобы роль-владелец функций eligibility **владела** каждым обязательным источником (или имела `BYPASSRLS`), включая `storage.objects`: иначе U3 не доказывает видимость и результат
  **навсегда** `undetermined` (fail-closed, но eligibility не работает). Это явное предусловие к D1/D4; проверяется тестом T-REG-7 на роли, моделирующей Supabase.
- **U8.** Версия реестра (константа миграции) и результат каждого источника (`present|absent_known|unknown:<код>`) сохраняются в `provision_audit.traces_seen`.
- **Storage.** Недоступный Storage ⇒ `undetermined`; объекты ищутся по префиксу `<uid>/` без парсинга имени клиентом.

## 6. FIX-03 / FIX-06 / FIX-09 — конкурентная eligibility и закрытие несовместимых writers

### 6.1 Гонки и вывод по исходникам
Существующие писатели **не** берут ни deletion-lock, ни control-lock: journal/market — прямой PostgREST с RLS `cloud_sync_enabled()` (0004:39,
`STABLE`, snapshot оператора писателя, **без** блокировки строки `user_features`); `journal_risk_cas` — проверка флага и `heads FOR UPDATE`; Q4 —
функции с собственным `game_lock_account`. Advisory-lock **только между вызовами provisioner** их не сериализует. Рассмотренные варианты:

| Вариант | Итог |
|---|---|
| `LOCK TABLE` следовых таблиц в provisioner | **Отклонён**: глобальная остановка писателей, риск взаимоблокировки с `lock_account` и Q4 |
| Серверный fence-триггер на каждой следовой таблице (shared provision-lock) — «**writer barrier**» (§6.8) | Точен для **всех** путей, включая service_role и прямой SQL, но добавляет блокировку в каждую пользовательскую запись и меняет существующие таблицы — запрещено в 05B; вариант B, решение D9 |
| **История включения флага + fence на таблице операторских флагов** (E9, §6.4) | **Рекомендуется** (вариант A): закрывает все клиентские пути, трогает только `user_features` |
| Флаг как текущее значение (ревизия 2, E6) | **Недостаточно** — опровергнуто воспроизведением §6.3 |
| Операционное обещание «закрыть старых клиентов» | Не гарантия; допустимо только как дополнительное условие процедуры D2 |

### 6.2 Provisioner × Provisioner, × lifecycle, × deletion
- **× Provisioner.** `pg_advisory_xact_lock(sync_internal.provision_lock_key(uid))`, `provision_lock_key = hashtextextended('sync_provision:'||uid, 0)`.
  Второй вызов ждёт, затем (R5, свежий snapshot) видит закоммиченную control-строку ⇒ replay `existing`. Последняя защита — `PRIMARY KEY (user_id)`:
  `INSERT … ON CONFLICT (user_id) DO NOTHING` + `GET DIAGNOSTICS`; конфликт ⇒ replay. **Гарантия — ровно одна зафиксированная control-строка и
  ровно одна зафиксированная audit-запись**, а **не** отсутствие расхода sequence при конфликте/abort (§9, эксперимент C-1).
- **× Lifecycle-переход.** Provisioner **только** вставляет. Строка уже есть ⇒ `existing`, **без** UPDATE и без `FOR UPDATE`. Переход выполняет будущий
  привилегированный RPC по порядку 0028 (`deletion shared → control FOR UPDATE`); `lock_account` до коммита provisioner получает `sync_control_missing`.
- **× Deletion.** provisioner держит deletion(shared) до коммита ⇒ `account_deletion_begin` (эксклюзивный) ждёт; после коммита marker замораживает
  строку (0027-guard). Если marker уже есть — R5 видит его (свежий snapshot после lock) ⇒ `sync_account_deleted`, **без** записи. Если `auth.users`
  строки нет — `sync_no_user`, INSERT не выполняется (FK тоже отказал бы).

### 6.3 FIX-06 — сценарий `TRUE → FALSE` при активном legacy writer: **подтверждён**
Сценарий ревью: (1) writer видит `cloud_sync=TRUE`; (2) делает допустимую запись и держит транзакцию; (3) оператор ставит `FALSE`; (4) provisioner
видит `FALSE` и отсутствие закоммиченных следов; (5) writer коммитит. Воспроизведено на PostgreSQL 16.16 с тем же шаблоном RLS, что в 0004
(`WITH CHECK (auth.uid()=user_id AND cloud_sync_enabled())`, функция `STABLE SECURITY DEFINER`), эксперимент X1:

Вывод ниже — **сырой вывод скрипта** (метки `SS.MS` — `clock_timestamp()` на сервере, строки в порядке получения; `docs/sync-05b-experiments.md`, X1). Строка `P … open transactions holding an xid`
показывает по `pg_stat_activity.backend_xid`, что транзакция писателя W в момент проверки provisioner **ещё открыта и пишет**:
```
W  42.525  INSERT done (RLS saw cloud_sync=TRUE), transaction stays open, xid=763
O  43.565  cloud_sync set to FALSE, committed
P  44.867  open transactions holding an xid (writer W): 1
P  44.868  provision_v0 -> provisioned
W  46.545  COMMIT
RESULT: account_control rows=1, journal_trades rows=1, cloud_sync=false
```
Итог: аккаунт `new_eligible`/`active` **со следом legacy-записи**. Причина — флаг не является долговечным фактом, а запись писателя невидима до коммита.
Fence **только на включение** этого не закрывает (ревью верно): он упорядочивает `FALSE→TRUE` и provisioner, но не `TRUE→FALSE` после того, как писатель уже
увидел `TRUE`. Любая проверка «текущее значение флага» (в том числе повтор чтения в конце транзакции) уязвима: запись писателя может появиться позже.

### 6.4 Строгий серверный контракт (вариант A): неизменяемая история + fence
Объекты (новая миграция, **отдельное одобрение D4**, трогает только таблицу операторских флагов; не меняет писателей, таблицы следов и 0028–0030):
1. `sync_internal.writer_fence_state` — синглтон: `installed_at timestamptz NOT NULL` (миграция записывает `clock_timestamp()`), UPDATE/DELETE/TRUNCATE запрещены.
2. `sync_internal.writer_history(user_id uuid PK REFERENCES auth.users ON DELETE CASCADE, first_enabled_at, flag text)` — RLS без политик, нет API-grants,
   UPDATE и TRUNCATE запрещены, DELETE — только каскадом удаления аккаунта (как `control_delete_guard` 0028:180); входит в `account_deletion_person_tables()` и
   покрывается `protect_all()`.
3. Триггер `BEFORE INSERT OR UPDATE OF cloud_sync, game_sync ON public.user_features FOR EACH ROW WHEN (NEW.cloud_sync OR NEW.game_sync)`
   (`game_sync` — по каталогу; на Ц следит только за `cloud_sync`). Порядок внутри триггера, **отдельными операторами**:
   (а0) `pg_advisory_xact_lock_shared(account_deletion_lock_key(NEW.user_id))` — **первым**: порядок «deletion → provision» должен быть одинаков на всех путях (§4.3);
   (а) `pg_advisory_xact_lock_shared(provision_lock_key(NEW.user_id))` — упорядочивает включение флага относительно provisioner;
   (б) если существует `provision_audit(NEW.user_id)` ⇒ `RAISE sync_writers_forbidden_for_provisioned_account` (E10);
   (в) `INSERT INTO writer_history … ON CONFLICT DO NOTHING` — **в той же транзакции**, что и включение флага.
   Общий row-guard 0023 `account_deletion_guard()` сам deletion-lock **не берёт** (читает `account_deleting()`; lock берёт только guard `storage.objects` и вызывающие RPC 0028), поэтому
   порядок блокировок fence определяется **только** его собственным телом: без (а0) fence мог бы держать provision(S) и затем запрашивать deletion(S) (§4.3, эксперимент D-1).
4. Eligibility читает `writer_history`, `writer_fence_state` и `pg_trigger.tgenabled = 'O'` для fence-триггера в **том же** снимке (R5). Нет синглтона / нет
   триггера / триггер выключен (`tgenabled <> 'O'`) ⇒ `undetermined(fence_not_enabled)`.

**Почему это закрывает сценарий FIX-06 и смежные.**
- *TRUE→FALSE при открытой транзакции писателя.* Писатель мог увидеть `TRUE`, только если включение закоммичено **до** его оператора. История записана **в той же
  транзакции** ⇒ закоммичена одновременно. Provisioner читает после `provision(exclusive)` свежим snapshot: либо это включение уже закоммичено (запись истории видна ⇒
  `legacy`, **независимо** от текущего значения флага и от следов), либо оно ещё не началось (тогда писатель не мог увидеть `TRUE`). Третьего состояния нет:
  триггер до коммита держит shared-lock, provisioner ждёт его эксклюзивный lock; обратный порядок — триггер ждёт коммита provisioner.
- *Удаление строки `user_features` оператором.* История — отдельная таблица; строка `writer_history` не зависит от `user_features`.
- *Включение флага во время provisioner.* Триггер ждёт, затем (б) видит `provision_audit` и **отказывает**: provisioned-аккаунт не получает legacy-запись.
- *Выключенный/снятый триггер.* Обнаруживается чтением `pg_trigger` в снимке ⇒ `undetermined` (fail-closed), а не `new_eligible`.
- *Аккаунты до fence.* Флаги, включённые и снятые **до** установки fence, не оставили истории ⇒ `effective_since = GREATEST(anchor, installed_at)` (E1):
  аккаунты, созданные раньше, никогда не `new_eligible`.

Эксперименты на синтетической схеме (§14, `docs/sync-05b-experiments.md`):
```
X2  P (flag FALSE, writer transaction uncommitted)  -> legacy(writers_ever_enabled)    [account_control=0, journal_trades=1, writer_history=1]
X2  after DELETE of the user_features row           -> legacy(writers_ever_enabled)
X2  fence trigger DISABLED                          -> undetermined(fence_not_enabled:D)
X3  enable racing provisioner: O waits ≈2.0 s until P commits (57.028 -> 59.075); control already committed
X4  enable for a provisioned account                -> ERROR sync_writers_forbidden_for_provisioned_account (control=1, user_features=0, history=0)
```
**Что контракт НЕ гарантирует транзакционно** — см. §6.5 строки 4–7 и D9: прямой DML `service_role` (BYPASSRLS), владелец БД/суперпользователь
(`DISABLE TRIGGER`, `session_replication_role = replica` не обнаруживается через `tgenabled`), административный Q4-инструмент. Они не выдаются за гарантию.

### 6.5 FIX-09 — аудит путей записи по итоговым grants обеих цепочек
Метод: применены **реальные** миграции обеих цепочек в PGlite (Production-будущая: 21 файл; полная Q4: 27 файлов), затем запрошены каталоги
(`has_table_privilege`, `has_any_column_privilege`, `pg_policies`, `has_function_privilege`, тела функций); скрипт и вывод — `docs/sync-05b-experiments.md` (E-AUD).
Дополнительно построен **граф вызовов** (E-AUD-2): для каждой функции с EXECUTE у `anon/authenticated/service_role` по телам `prosrc` найдены транзитивно достижимые INSERT/UPDATE в таблицы следов и гейты на пути.
Это **статический разбор каталога** (регулярные выражения по телам функций), а не доказательство отсутствия путей; постоянный контроль — T-WRT-4 в CI.

| # | Путь | Итоговые права (обе цепочки после всех миграций) | Серверный барьер | Закрыто E9/E10? |
|---|---|---|---|---|
| 1 | Прямой PostgREST в `journal_*`, `market_user_data` (в т. ч. клиентский `lib/market/watchlist-meta-sync.ts` — браузерный клиент, роль `authenticated`, хук `use-watchlist-priorities.ts`) | `authenticated`: INSERT/UPDATE на уровне колонок (все пользовательские колонки), DELETE нет; `anon`: нет; RLS включён; политики INSERT/UPDATE содержат `cloud_sync_enabled()` | флаг `cloud_sync` (0004:261–266; 0008:86–91; 0023:73 добавляет deletion) | **Да** — флаг не может стать TRUE у provisioned-аккаунта (E10), у остальных остаётся история |
| 1а | Политики `journal_{trades,day_plans,week_plans,notes,no_trades}_game_owner_lock` (**только Q**; UPDATE для роли `game_economy_owner`; 0014:48 даёт `UPDATE(device_id)`) | роль `NOLOGIN`, не API; **флагом не гейтуются** (аудит E-AUD) | нет флага | Не создаёт **первый** след: UPDATE только существующей строки (она уже след); путь вне API |
| 2 | `journal_attachments` (таблица) и `storage.objects` (INSERT) | политики таблицы и `journal_attachments_files_insert` содержат `cloud_sync_enabled()` (0005:153,158,239) | флаг | **Да** |
| 3 | `journal_risk_cas` (Ц; `risk_internal.*`) | `authenticated` EXECUTE, `SECURITY DEFINER`, первый оператор проверяет `cloud_sync IS TRUE` (review/0025:37,51), затем `heads FOR UPDATE`/INSERT :60; таблицы `risk_internal.*` — **0/0/0** у всех API-ролей | флаг | **Да** |
| 4 | **`service_role` прямой DML** в `journal_*`, `market_user_data` | таблично INSERT/UPDATE (BYPASSRLS) | **нет серверного барьера** | **Нет** — доверенный серверный ключ. Файлы с `SUPABASE_SERVICE_ROLE_KEY` в `app/` и `lib/` (кроме тестов): `app/api/account/delete`, `game/achievements`, `game/day/[action]`, `game/migration/snapshot`, `game/missions/verify` — только `.rpc()` (и `storage.remove` при удалении аккаунта); `market-feeds/collect` — глобальные таблицы лент без `user_id`. Прямых `.from("journal_…"/"market_user_data"/"game_…")` с service-клиентом нет (grep, не гарантия; браузерный `watchlist-meta-sync.ts` — строка 1) |
| 5 | Q4: `game_*` (граф вызовов E-AUD-2) | API-ролям **нет** INSERT/UPDATE на таблицы (0/0/0); писать могут только `SECURITY DEFINER` функции. **0019:1060–1062** отзывают `EXECUTE` у `service_role` для `game_economy_transition`, `game_begin_migration`, `game_activate_cloud`. Остаются у `service_role` с прямой записью: `game_import_snapshot` (**INSERT в `game_accounts` до `game_session_check`**, но при `game_session_stale`/`game_import_not_open` вся транзакция откатывается; успех только при `migration_pending/cloud_active`, т.е. строку уже создал администратор) и `game_rebuild_profile` (только UPDATE существующего профиля, иначе `game_profile_missing`) | `game_session_check` + состояние; **не** флаг `game_sync` | Частично: создаёт строку только админ-путь (п.6); транзитивные RPC (`game_apply_reward_for_session`, `game_day_*`, достижения) требуют существующего `game_accounts` — проверит T-WRT-4 |
| 6 | Административный Q4-инструмент: `game_migration_admin` (NOLOGIN, члены — роль, применяющая миграции): `game_mig_reconcile/activate/activate_new/…` (0019:1032–1058) | `EXECUTE` только у `game_migration_admin` | ручной оператор | **Нет**; закрывает только guard-триггер на `game_accounts` (D5) либо E11 (провизия отключена на цепочке с Q4 без guard) |
| 7 | Владелец БД / SQL editor / `ALTER TABLE … DISABLE TRIGGER` | — | — | **Нет** — вне транзакционных гарантий; обнаруживается только для `tgenabled`; процедура и аудит оператора |
| 8 | Переключение UI/PWA, наличие `account_control` | — | **не барьер**: старый PWA-кэш может слать PostgREST-записи | Барьер — флаг+E9/E10, а не клиент и не наличие control-строки |

**Результат графа вызовов E-AUD-2** (полный вывод — `docs/sync-05b-experiments.md`):
- Цепочка Ц: единственная функция API-роли с достижимой записью в след — `journal_risk_cas` (`authenticated`; `heads`/`objects`/`operations`; гейт `cloud_sync`).
- Цепочка Q: девять функций, **все только `service_role`**: `game_apply_reward_for_session` (гейты `game_session_check`, `game_sync`, состояние; пишет `game_ledger/game_source_claims/game_profile`),
  `game_day_open/accept/pass/replace/set_mode` и `game_set_trading_days` (гейт `game_lock_account` — **требует существующую** `game_accounts` в `cloud_active` и профиль, иначе `game_account_not_active`;
  записи в `game_accounts` из них — только `UPDATE` существующей строки, 0015:275, 0016:177,289), `game_import_snapshot` (единственная, кто делает `INSERT` в `game_accounts` до проверок;
  при `game_session_stale`/`game_import_not_open` транзакция откатывается), `game_rebuild_profile` (UPDATE существующего профиля, иначе `game_profile_missing`; гейта нет, строк не создаёт).
- Следствие: **первую** строку Q4 (`game_accounts`) не создаёт ни одна функция API-ролей, которая может завершиться успехом; создаёт её только административный путь (`game_migration_admin`, п.6).
  Все остальные Q4-пути требуют уже существующего `cloud_active`-аккаунта. Это основание E11/D5, а не доказательство: «может завершиться успехом» выведено чтением кода, регрессию ловит T-WRT-4.

Дополнительно: `game_my_day()` (authenticated, 0015:669) пишет только `game_shadow_diagnostics` (глобальная диагностика без `user_id`) — не след.

### 6.6 Строгие серверные предусловия `new_eligible` и `active`
`new_eligible` — **все** P1–P13 (§8.1). Инвариант `active` для provisioned-аккаунта (проверяется тестами и монитором):
(I1) `provision_audit` и `account_control` есть и согласованы; (I2) `writer_history` пуст; флаги `FALSE`/строки нет; (I3) нет строк классов 2 с временем **после**
`provision_audit.provisioned_at`; (I4) нет строки `game_accounts`; (I5) fence включён. Нарушение I2 невозможно транзакционно (E10); нарушения I3/I4 возможны только
путями §6.5 п.4, 6, 7 и обнаруживаются запросом-монитором (не гарантия).

### 6.7 Безопасный путь ошибочной классификации (`new`, но на устройстве есть legacy)
1. Provisioner и bootstrap **не** загружают INITIAL_GAME_STATE, **не** удаляют локальные pending/drafts/conflicts/legacy evidence и **не** делают destructive hydration
   (домены `not_implemented`; hydration — только после отдельной утверждённой фазы).
2. **Остановка writers**: для provisioned-аккаунта флаги `cloud_sync/game_sync` не включаются (E10) — серверных следов не появится; клиент SYNC-05A держит outbox.
3. Оператор видит аккаунт в `provision_audit` и решает реклассификацию **будущим привилегированным RPC** (D8): он берёт `deletion(shared) → control FOR UPDATE`
   (порядок 0028), переводит lifecycle в `migration_required` и **выдаёт новый `data_epoch`** (серверный триггер 0028): клиент SYNC-05A по смене epoch останавливает
   доставку, сохраняя данные. Только после этого и **только** по записи неизменяемого решения оператора (`writers_release`) fence разрешит включение флага.
4. Любое восстановление/слияние данных — после lifecycle/epoch fence и по существующему протоколу legacy-миграции; до этого hydration, выгрузка и удаление запрещены.
Этот RPC **не** реализуется в 05B; тесты T-RECL-1…4 (§12) описывают его контракт.

### 6.8 Вариант B — writer barrier (не рекомендуется сейчас)
Триггер `BEFORE INSERT OR UPDATE` на каждой следовой таблице: `pg_advisory_xact_lock_shared(provision_lock_key(NEW.user_id))` + отказ для provisioned-аккаунта.
Тогда provisioner (эксклюзивный lock) дожидается **любой** открытой записи, включая `service_role` и прямой SQL. Цена: изменение существующих таблиц и lock в каждой
пользовательской записи — запрещено в 05B, добавляет риск взаимоблокировок с `lock_account`/Q4. Вариант A закрывает все клиентские пути; B нужен только если AYRA CORE
не принимает доверие к `service_role`/администратору (D9).

### 6.9 Итог по сериализации
| Пара | Механизм | Остаточный риск |
|---|---|---|
| Provisioner × Provisioner | provision-lock + PK + `ON CONFLICT DO NOTHING` | нет (одна control, один audit; sequence не плотный) |
| Provisioner × Deletion | deletion(shared) до коммита; marker заморожен guard | нет |
| Provisioner × Lifecycle | только INSERT; существующая строка не трогается | нет |
| Provisioner × клиентский writer (journal/market/risk/Storage) | E9 + E10 (история, fence, отказ) | нет при одобренном fence (D4); без fence `new_eligible` невозможен |
| Provisioner × `service_role`/админ Q4/владелец БД | — (вне транзакционных гарантий) | D9; монитор I3/I4 |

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

### 7.1 Дополнение ревизии 3: `writer_history`, `writer_fence_state` и реестр
```sql
-- эскиз, НЕ миграция, не применять (отдельное одобрение D4)
CREATE TABLE sync_internal.writer_fence_state (
  singleton    boolean PRIMARY KEY DEFAULT TRUE CHECK (singleton),
  installed_at timestamptz NOT NULL                       -- clock_timestamp() миграции; неизменяема
);
CREATE TABLE sync_internal.writer_history (
  user_id          uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  first_enabled_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  flag             text NOT NULL CHECK (flag IN ('cloud_sync','game_sync'))
);
-- RLS включён, политик нет; REVOKE ALL у PUBLIC/anon/authenticated/service_role;
-- BEFORE UPDATE и BEFORE TRUNCATE — отказ; BEFORE DELETE — отказ, пока auth.users строка жива (как control_delete_guard).
-- Триггер fence на public.user_features — §6.4 п.3. Миграция заканчивается SELECT public.account_deletion_protect_all();
```
- `writer_history` — таблица человека (`user_id`, FK `auth.users`, RLS, каскад): `account_deletion_coverage()` обязана вернуть **0 строк** после миграции на обеих цепочках (T-DEL-1).
  Запись в неё после marker невозможна (guard 0027): включение флага у удаляемого аккаунта отказывает (`account_deletion_in_progress`) — fail-closed.
- `provision_audit` и `writer_history` входят в реестр §5.2 (U6): их отсутствие или неожиданная структура ⇒ `undetermined`.
- Каскад удаления аккаунта очищает `writer_history` вместе с остальным (T-DEL-3). Повторное создание auth-пользователя с тем же UUID не наследует историю (каскад её удалил) —
  новый пользователь с тем же UUID получает **новый** `created_at`; допустимо только если он удовлетворяет всем P1–P13.

## 8. FIX-05 — полная матрица eligibility (ревизия 3: приоритеты согласованы)

### 8.1 Статусы, приоритет и предусловия
Статусы: `new_eligible / existing / legacy / undetermined / blocked` (+ исключения `sync_*` до классификации). **Порядок вычисления — первое сработавшее правило:**

| Приоритет | Условие | Итог |
|---|---|---|
| 0 | `require_read_committed`, `check_environment` | исключение (`sync_read_committed_required`, `sync_project_mismatch`, `sync_client_incompatible`, `sync_environment_unconfigured`) |
| 1 | нет `auth.uid()` / пользователя в `auth.users` | `sync_no_user` |
| 2 | marker (с control или без) | `blocked(deleted)` |
| 3 | control есть: несовместимые `project/schema_version` → `sync_control_incompatible`; `lifecycle='deleted'` без marker → `sync_control_inconsistent_deletion`; иначе | `existing(<lifecycle>)` |
| 4 | **доказанные** признаки legacy: запись `writer_history`; флаг TRUE; след класса 2; `created_at < effective_since` | `legacy(<причина>)` |
| 5 | неизвестность: нет policy; нет fence/триггер выключен; `registry_incomplete`; источник нечитаем/структура/видимость (U2–U5); цепочка не подтверждена; `created_at > now()`; `audit_without_control`; `sync_internal_orphan`; `q4_unguarded` | `undetermined(<причина>)` |
| 6 | все P1–P13 | `new_eligible` |

**Изменение относительно ревизии 2.** Раньше «неизвестность выигрывала у `legacy`». Теперь **доказанный** положительный факт (след, запись истории, возраст аккаунта)
стоит выше: ни одна неизвестность не может его отменить, а провизия отказывает в обоих случаях. Для клиента `legacy` информативнее (путь legacy discovery), `undetermined` означает «повторить позже».
`undetermined` по-прежнему выше `new_eligible`: пробел в данных никогда не даёт новизну.

**P1–P13 (все обязательны для `new_eligible`; равенство времени одно из них):**
P1 есть `auth.users` строка, нет marker, нет control; P2 policy есть; P3 `effective_since ≤ created_at ≤ now()` (**равенство с `effective_since` допустимо, но не достаточно**);
P4 fence установлен и включён (`writer_fence_state` + `tgenabled='O'`); P5 `writer_history` пуст; P6 `cloud_sync`/`game_sync` FALSE или строки нет;
P7 реестр полон (E7); P8 ни одного следа класса 2; P9 все обязательные источники читаемы, структура ожидаема, видимость строк доказана (U1–U5);
P10 цепочка подтверждена (U4), группа Q4 не частична; P11 при наличии `game_accounts` установлен guard (E11); P12 нет `provision_audit`/orphan-аномалий;
P13 окружение совместимо (шаг 0).

### 8.2 Матрица
| # | Ситуация (один snapshot R5) | Приор. | Eligibility | Provisioner | Клиент |
|---|---|---|---|---|---|
| 1 | нет `auth.uid()` или пользователя в `auth.users` | 1 | `sync_no_user` | без записи | не провизионирует; повтор после входа |
| 2 | marker без control | 2 | `blocked(deleted)` | `sync_account_deleted`, без записи | «удаляется»; ничего не пишет |
| 3 | marker **и** control | 2 | `blocked(deleted)`; ревизия производная (0028:257) | то же | deleted не воскресает |
| 4 | control `resetting` | 3 | `existing(resetting)` | replay, **не** сбрасывает | ждёт завершения |
| 5 | control `migration_required` | 3 | `existing(migration_required)` | replay | будущий путь legacy-миграции; **не** new |
| 6 | control `clean_start_required` | 3 | `existing(clean_start_required)` | replay | решение пользователя вне 05B |
| 7 | control `active` | 3 | `existing(active)` | replay (идемпотентно) | обычный bootstrap |
| 8 | control `lifecycle='deleted'` без marker | 3 | `sync_control_inconsistent_deletion` (0028:259) | без записи | fail-closed |
| 9 | несовместимые project/protocol/schema клиента или окружения | 0 | `sync_project_mismatch`/`sync_client_incompatible`/`sync_environment_unconfigured` | без записи | обновление клиента/конфигурации |
| 10 | control есть, `project`/`schema_version` не совпали | 3 | `sync_control_incompatible` | без записи | fail-closed |
| 11 | нет control/marker, **policy отсутствует**, доказанных признаков legacy нет | 5 | `undetermined(policy_missing)` | `sync_not_eligible`, без записи | ждёт |
| 12 | `created_at > now()`, доказанных признаков legacy нет | 5 | `undetermined(created_at_future)` | `sync_not_eligible` | — |
| 13 | `created_at < effective_since` (policy есть) | 4 | `legacy(before_anchor)` | отказ | legacy discovery; capture/backup до destructive hydration |
| 14 | `created_at = effective_since`, **все остальные P выполнены** | 6 | **`new_eligible`** (граница включена; тест на микросекунды) | provisioning | — |
| 14а | `created_at = effective_since`, но **нарушено другое P** (след/флаг/история/нечитаемый источник/нет fence) | 4 или 5 | статус нарушенного предусловия (`legacy`/`undetermined`) — **не** `new_eligible` | отказ | — |
| 15 | `created_at > effective_since`, все P выполнены | 6 | `new_eligible` | создаёт control `active` + audit | bootstrap после provisioning |
| 16 | любой след класса 2 (в т.ч. tombstone, Storage) | 4 | `legacy(server_trace:<источник>)` | отказ | legacy discovery |
| 17 | `cloud_sync`/`game_sync` = TRUE | 4 | `legacy(writers_enabled)` | отказ | legacy discovery |
| 17а | флаг сейчас FALSE (или строки `user_features` нет), но есть `writer_history` | 4 | `legacy(writers_ever_enabled)` — FIX-06 | отказ | legacy discovery |
| 18 | источник нечитаем / структура неожиданна / видимость не доказана / `registry_incomplete` / Storage недоступен / цепочка не подтверждена | 5 | `undetermined(<причина>)` | отказ | повтор позже |
| 18а | fence не установлен или триггер выключен | 5 | `undetermined(fence_not_enabled)` | отказ | повтор позже |
| 18б | есть след класса 2 **и** другой источник нечитаем | 4 | `legacy(server_trace:…)` — доказанный факт выше неизвестности | отказ | legacy discovery |
| 19 | повторный provisioning (потеря ACK) | 3 | `existing(active)` | replay, **epoch не меняется**, новых строк нет | продолжает bootstrap |
| 20 | ошибочная классификация `new`, на устройстве legacy-копия | 3 | `existing(active)`, домены `not_implemented` | — | локальная копия нетронута; путь реклассификации §6.7 |
| 21 | клиент offline | — | не статус сервера | не вызывается | «статус неизвестен», не новизна |
| 22 | флаг включают для provisioned-аккаунта (оператор) | — | fence отказывает (E10) | — | — |

### 8.3 Запреты на provisioner (проверяются тестами)
Нет `INSERT/UPDATE` в `game_*`, `journal_*`, `market_*`, `risk_internal.*`, `profiles`, `user_features`, `writer_history`, ledger; нет изменения XP/Coins/rewards; нет
вызова `game_mig_*`/`game_economy_transition`; нет сброса epoch; нет UPDATE существующей control-строки; нет создания игровых записей и экономических начислений.
Единственные записи — `account_control` (INSERT) и `provision_audit` (INSERT) в одной транзакции.

### 8.4 Ошибочная классификация — почему обратима
`new` ошибочно ⇒ провизионирована пустая `active`-строка; локальные данные и серверные следы не тронуты; домены `not_implemented`; legacy-запись для аккаунта закрыта (E10);
оператор видит аккаунт в `provision_audit` и проводит реклассификацию (§6.7, D8). `legacy` ошибочно ⇒ новый аккаунт остаётся без sync до решения оператора (безопасная сторона).

## 9. Транзакция provisioning и протокол bootstrap (после утверждения)

`public.sync_provision_account(p_project, p_protocol, p_schema) → jsonb`, `GRANT EXECUTE` только `authenticated`, UID = `auth.uid()`.
1. R2–R4 (§4.2): `require_read_committed` → uid → `check_environment` → **deletion(shared)** → отдельный оператор **provision(exclusive)** (`provision_lock_key`).
2. R5: **один** читающий оператор — control, marker, `created_at`, policy, `writer_fence_state`/`tgenabled`, `writer_history`, флаги, следы, реестр (все helpers `STABLE`). Control есть ⇒ replay (без записи).
3. Не `new_eligible` ⇒ `sync_not_eligible(<причина>)`, без записи (статус возвращается клиенту как данные, см. §8).
4. `INSERT INTO account_control (user_id, project, lifecycle) VALUES (…, 'active') ON CONFLICT (user_id) DO NOTHING` + `GET DIAGNOSTICS n = ROW_COUNT`:
   `n = 1` ⇒ в той же транзакции `INSERT INTO provision_audit` (снимок реестра U8); `n = 0` ⇒ replay без audit. Откат целиком при любой ошибке.
5. **Что гарантируется.** Для одного UID после любого числа конкурентных/повторных вызовов существует **ровно одна зафиксированная** `account_control` и **ровно один
   зафиксированный** `provision_audit`. **Чего не гарантируется:** отсутствия расхода sequence. `epoch`/`revision` выдаёт триггер 0028 из глобальных sequence;
   `INSERT … ON CONFLICT DO NOTHING` вычисляет `DEFAULT nextval(...)` **до** обнаружения конфликта, а откатившаяся транзакция sequence не возвращает. Эксперимент C-1
   (PostgreSQL 16.16, 40 сессий × 3 вызова на UID): только PK ⇒ 1 строка, 1 audit, но `epoch = 3`, а из sequence взято 120 значений ради одной строки (119 впустую); с provision-lock и проверкой «control уже есть»
   до INSERT ⇒ `epoch = 1`, один `nextval`. Следовательно, значения epoch/revision **не плотные и не предсказуемые**; тесты не должны утверждать `epoch = 1` или отсутствие пропусков —
   только уникальность, монотонность и «одна строка».

`public.sync_bootstrap(p_project, p_protocol, p_schema) → jsonb` — read-only, R1–R6, **без** provision-lock: `account`, `project`, capabilities, `eligibility`
(информационная), `control` (`dataEpoch`, `controlRevision`, `lifecycle`; для deleted — производная ревизия), `migration` (Q4 как факт или `unavailable`),
`timezonePolicy` (`unavailable`), `head`, `coverage[]` (`not_implemented|unavailable|partial|complete` на каждый домен реестра), `snapshot`. Неизвестное
никогда не превращается в 0/пусто/Synced. Отдельный `public.sync_account_eligibility(...)` — read-only, R1–R6.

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

**0031** (`0031_sync_provisioning.sql` + `.down.sql`): `sync_internal.provisioning_policy`, `sync_internal.provision_audit` (RLS, `REVOKE ALL` у API-ролей, триггеры запрета UPDATE/DELETE/TRUNCATE);
функции `sync_internal.provision_lock_key(uuid)`, `sync_internal.eligibility_snapshot(...)` и probe реестра (**STABLE**), `public.sync_account_eligibility(...)`, `public.sync_provision_account(...)`,
`public.sync_bootstrap(...)` — `REVOKE ALL … FROM PUBLIC, anon, authenticated, service_role`, затем `GRANT EXECUTE … TO authenticated` только трём public.
**0032** (отдельное одобрение D4): `writer_fence_state`, `writer_history`, fence-триггер на `public.user_features` (§6.4, §7.1). Без 0032 `new_eligible` невозможен (P4).
Обе миграции заканчиваются `SELECT public.account_deletion_protect_all();` и проверкой `account_deletion_coverage()` (0 строк). Миграции 0028–0030, hash v1, Auth/Journal/Risk/Prop/экономика/UI
не меняются; `game_mig_activate_new` клиенту не открывается. Номера 0031/0032 — предложение, занятость проверяется перед реализацией.

**Решения владельца / AYRA CORE (ревизия 3).** Для каждого: рекомендуемый вариант, зависимости, критерий подтверждения.

| ID | Решение | Рекомендация | Зависит от | Критерий подтверждения |
|---|---|---|---|---|
| **D1** | Утвердить E1–E11 (включая «доказанный legacy выше неизвестности», приоритеты §8.1, P1–P13) | **Утвердить как написано.** Любое иное правило — новый раунд ревью | — | Подпись AYRA CORE под §3 и §8; каждая строка §8.2 имеет тест T-MATRIX-n, зелёный на PG16; владелец функций eligibility владеет/обходит RLS всех источников (U10) |
| **D2** | Значение и процедура `new_accounts_since` | **Не устанавливать сейчас.** Процедура: (1) 0031+0032 применены, `installed_at` записан; (2) закрыты старые клиенты/PWA-кэш (операционное, не гарантия); (3) владелец называет время **не раньше** `installed_at` и записывает его отдельным операторским шагом (`approved_by`, `reason`); `effective_since = GREATEST` | D4 (без fence якорь не может быть применён) | Строка policy есть, `CHECK` проходит; T-POL-1…3 (нельзя UPDATE/DELETE; якорь до `installed_at` ничего не расширяет) |
| **D3** | Состав классов реестра §5.2 | **Принять:** `journal_settings`, tombstone, `storage.objects`, `risk_internal.*`, все `game_*` с владельцем и `writer_history` — следы; `profiles`, `notifications` — не след; `notification_*`, `telegram_*`, `audit_log` — класс 3 | — | T-REG-1…9 на обеих цепочках |
| **D4** | Fence на `user_features` (0032, §6.4): история + отказ для provisioned + синглтон `installed_at` | **Одобрить.** Это единственный способ получить транзакционную (а не операционную) гарантию против `TRUE→FALSE`; без него provisioner не запускается (P4) | D1 | T-HIS-1…6, T-CON-2/3; эксперименты X1–X4 повторены на реальных объектах; `tgenabled` проверяется в снимке |
| **D5** | Q4: guard-триггер `BEFORE INSERT` на `game_accounts` для provisioned-аккаунтов (закрывает админ-путь §6.5 п.6) | **До утверждения — E11:** на любой цепочке с `game_accounts` provisioner возвращает `undetermined(q4_unguarded)`. Production сейчас без Q4 — влияния нет. Guard — вместе с задачей активации Q4 | D1; согласование с экономикой | T-WRT-5 (INSERT в `game_accounts` для provisioned отказ; для legacy — без изменений); T-WRT-4 |
| **D6** | Lifecycle новой строки | **`active`, домены `not_implemented`.** Альтернатива `migration_required` до первого адаптера — отклоняется: она смешала бы «новый» и «legacy» | D1 | T-MATRIX-7/15; клиент SYNC-05A не пишет в домены `not_implemented` |
| **D7** | Вызов provisioner клиентом | **Разрешить `authenticated`**, UID только `auth.uid()`, `anon` и `service_role` не имеют EXECUTE | D1, D4 | T-GRANT-1 (матрица EXECUTE), T-CON-1 |
| **D8** | Путь оператора для ошибочно provisioned аккаунта (§6.7) | **Отдельная будущая задача до любой hydration:** привилегированный RPC `sync_operator_reclassify` (lifecycle → `migration_required`, новый epoch, неизменяемая запись `writers_release`); не часть 05B | D4 | T-RECL-1…4 (§12) |
| **D9** *(новое)* | Пути вне транзакционных гарантий: `service_role` DML, админ Q4, владелец БД (§6.5 п.4, 6, 7) | **Принять как операционное доверие** + (а) статический CI-тест «серверный код не пишет в `journal_*`/`market_user_data` напрямую», (б) монитор I3/I4 §6.6. **Вариант B** (writer barrier §6.8) — только если AYRA CORE не принимает доверие к `service_role` | D1 | CI-тест (grep по `app/api`, `lib/**/server`) зелёный; монитор возвращает 0 строк на PG16-фикстуре |

## 12. План PostgreSQL 16 (независимые соединения, как 0028–0030; запускается после утверждения)

Все сценарии ниже — **будущие тесты** на реальных объектах 0031/0032. Что уже доказано экспериментами на синтетической схеме — §14.

**Базовые 13 сценариев задания:** 40 параллельных provisioning одного UID (одна control, один audit; epoch не плотный, §9); потеря ACK; abort; provisioning × deletion;
× epoch transition; два аккаунта; старый аккаунт с пустым браузером → `legacy`; legacy без cloud-записей не `new`; чужой UID/недопустимый lifecycle;
snapshot × writer; медленный commit/rollback; snapshot/cursor без пропусков/дублей; XP/Coins/rewards не меняются.

**FIX-01/FIX-07 (MVCC, единый snapshot), две сессии, `pg_locks`/`pg_stat_activity` для ожиданий:**
- T-MVCC-1: S1 `BEGIN; account_deletion_begin(u)` (marker uncommitted, эксклюзивный lock); S2 `sync_bootstrap` блокируется; S1 `COMMIT` ⇒ S2 `blocked(deleted)`, **не** `active`.
- T-MVCC-2: то же для `sync_provision_account`: после коммита marker — `sync_account_deleted`, control **не** создана.
- T-MVCC-3: вызов под REPEATABLE READ/SERIALIZABLE ⇒ `sync_read_committed_required` до любой блокировки; helpers недоступны API-ролям (нет grants).
- T-MVCC-4: S1 `bootstrap` держит shared; S2 `account_deletion_begin` ждёт; S1 коммитит ⇒ удаление проходит; поток из 50 читателей не «морит» удаление.
- T-MVCC-5 (статический): у `sync_provision_account/sync_bootstrap/sync_account_eligibility` `provolatile='v'`, `prolang=plpgsql`, `prosecdef`, `proconfig` с `search_path=`; в теле lock и читающий оператор — **разные** операторы, читающий **ровно один**;
  у **каждого** helper из явного списка `provolatile='s'` (`VOLATILE` helper ⇒ красный тест).
- T-MVCC-6: bootstrap — нет DML (`pg_stat_xact_user_tables`), нет row-lock (`pg_locks` без `RowShareLock`).
- T-MVCC-7: head+control+marker+coverage из одного snapshot: конкурентный writer 0029 не создаёт расхождений cursor/feed.
- T-MVCC-8 (**динамический, смешанный результат невозможен**): S2 вызывает `sync_account_eligibility`, helper реестра с `pg_sleep` (тестовая инъекция) внутри снимка; S1 за это время **атомарно** коммитит
  одновременно след класса 2 и marker. Ожидание: ответ целиком «до» или целиком «после» (`new_eligible`+нет marker либо `blocked`/`legacy`), никогда комбинация «нет marker, но след есть» или «есть marker, но eligible».
- T-MVCC-9 (**отрицательный контроль**): тот же сценарий с подменой одного helper на `VOLATILE` ⇒ тест **обязан** выявить смешанный ответ (доказывает чувствительность T-MVCC-8; в CI — ожидаемый «красный» внутри мета-теста).
- T-MVCC-10: динамические probe реестра (`EXECUTE format`) и блоки `EXCEPTION` внутри `STABLE` helper остаются в общем snapshot (концевой аналог эксперимента M-3 на реальных probe).
- T-MVCC-11: provisioner: чтение после provision-lock; коммит чужого provisioner за время ожидания виден (replay), а не создаёт вторую строку.
- T-MVCC-12: lock и чтение слиты в один оператор (намеренно сломанная копия) ⇒ тест T-MVCC-1 красный (аналог M-7).

**FIX-02/FIX-08 (реестр):**
- T-REG-1: для каждой таблицы из `account_deletion_person_tables()` на **обеих** цепочках есть запись реестра; добавление фиктивной person-таблицы без записи ⇒ `registry_incomplete`.
- T-REG-2: по одному следу каждого источника класса 2 (tombstone, файл Storage без строки, `risk_internal.heads` с revision 0, `game_accounts.state='local'`, `writer_history`) ⇒ `legacy`; класс 1/3 не влияет.
- T-REG-3: опциональная таблица отсутствует в подтверждённой цепочке ⇒ известное отсутствие; цепочка без `risk_internal` **и** без `game_accounts` ⇒ `chain_unconfirmed`; частичная группа Q4 ⇒ `q4_partial`.
- T-REG-4: `cloud_sync` или `game_sync` = TRUE без строк ⇒ `legacy(writers_enabled)`.
- T-REG-5 (**удаление обязательного источника**): `DROP TABLE` (в тестовой БД) любой обязательной таблицы по очереди (`journal_trades`, `journal_settings`, `market_user_data`, `user_features`, `account_deletions`, `provision_audit`, `writer_history`) ⇒ `undetermined(required_missing:<rel>)`, **не** `new_eligible`.
- T-REG-6 (**неожиданная структура**): переименование owner-колонки / смена типа / добавление таблицы-двойника ⇒ `undetermined(structure_unexpected:<rel>)`; для опциональной таблицы тоже.
- T-REG-7 (**скрытые RLS-строки**): таблица с `FORCE ROW LEVEL SECURITY` и политикой, скрывающей строки от роли функции, содержит след ⇒ `undetermined(rows_not_provably_visible)`, не «нет следов»; затем роль с `BYPASSRLS` ⇒ след виден ⇒ `legacy`.
- T-REG-8: нечитаемый источник (`REVOKE SELECT` у роли функции) ⇒ `undetermined(source_unreadable)`; ошибка не превращается в FALSE (проверка кода SQLSTATE в аудит-снимке).
- T-REG-9: `provision_audit` без control ⇒ `undetermined(audit_without_control)`; строки 0029 без control ⇒ `sync_internal_orphan`; `provision_audit` и `writer_history` присутствуют в реестре и покрыты `account_deletion_coverage()`.

**FIX-03 (конкурентность):**
- T-CON-1 provisioner × provisioner (40 сессий, один UID) ⇒ ровно одна `account_control`, один `provision_audit`; остальные — replay; `epoch` уникален и монотонен, **плотность не проверяется**.
- T-CON-2 provisioner × legacy writer (с fence): S1 `INSERT journal_trades` с открытой транзакцией (флаг TRUE закоммичен раньше) ⇒ provisioner видит флаг/историю ⇒ `legacy`.
- T-CON-3 включение флага во время provisioner: S2 provisioner держит lock — включение флага ждёт, затем (E10) отказ `sync_writers_forbidden_for_provisioned_account`; control и audit целы.
- T-CON-4 provisioner × lifecycle: S1 держит `control FOR UPDATE`; provisioner не ждёт и не обновляет — replay; обратный порядок.
- T-CON-5 provisioner × deletion: S1 provisioner держит deletion(shared)+provision; S2 `account_deletion_begin` ждёт, затем marker; повторный provisioning ⇒ `sync_account_deleted`.
- T-CON-6 порядок блокировок: во всех путях сначала `deletion`, затем `provision` (в т. ч. fence-триггер: (а0) → (а)); комбинации {provisioner, `account_deletion_begin`, fence, `lock_account`} — по тройкам сессий в обеих очерёдностях;
  ни один вызов не ждёт дольше собственного времени держания (**ни одного срабатывания `deadlock_timeout`**: мягкая взаимоблокировка PostgreSQL разрешает перестановкой очереди без отката, но с задержкой = `deadlock_timeout`, эксперимент D-1); 1000 итераций.
  Отрицательный контроль: fence с обратным порядком (provision→deletion) обязан дать задержку ≥ `deadlock_timeout` в тройке сессий (проверка чувствительности теста).
- T-CON-7 `ON CONFLICT`: два provisioner обходят lock (искусственно) ⇒ PK даёт одну строку.

**FIX-06 (история и fence):**
- T-HIS-1: сценарий ревью **дословно**: S1 писатель видит TRUE и держит транзакцию; S2 оператор `TRUE→FALSE`; S3 provisioner ⇒ `legacy(writers_ever_enabled)`, control **не** создана; S1 коммитит (воспроизведение X2 на реальных политиках 0004/0023).
- T-HIS-2: оператор `DELETE FROM user_features` после включения ⇒ история остаётся ⇒ `legacy`.
- T-HIS-3: `ALTER TABLE user_features DISABLE TRIGGER` ⇒ `undetermined(fence_not_enabled)`; повторное включение ⇒ снова допустим `new_eligible`.
- T-HIS-4: включение флага для provisioned-аккаунта ⇒ отказ; для нового (не provisioned) — запись истории; повтор включения идемпотентен (`ON CONFLICT DO NOTHING`).
- T-HIS-5: `game_sync` на Q-цепочке, `cloud_sync` на Ц-цепочке: триггер создаётся по каталогу; INSERT строки `user_features` сразу с TRUE (а не UPDATE) тоже пишет историю.
- T-HIS-6: `writer_history`: прямые INSERT/UPDATE/DELETE/TRUNCATE от `anon/authenticated/service_role` — отказ; DELETE владельцем при живом пользователе — отказ; каскад удаления аккаунта — проходит.

**FIX-09 (закрытие writers; после provisioning — `active`):**
- T-WRT-1: для provisioned-аккаунта прямой PostgREST INSERT/UPDATE в **каждую** таблицу `journal_*`, `market_user_data` от `authenticated` ⇒ отказ RLS (флаг не включён и не может быть включён).
- T-WRT-2: `storage.objects` INSERT (`journal-attachments`) и `journal_attachments` ⇒ отказ.
- T-WRT-3: `journal_risk_cas` ⇒ отказ `cloud_sync` для provisioned-аккаунта; `risk_internal.*` без строк.
- T-WRT-4: каталожный тест (аналог E-AUD §14, но в CI): для **каждой** таблицы реестра класса 2 — перечень ролей с INSERT/UPDATE и политик; для каждой функции с EXECUTE у `anon/authenticated/service_role`, транзитивно пишущей в такие таблицы,
  есть флаг/состояние-гейт; любая **новая** такая функция без гейта ⇒ красный тест. Дополнительно: `service_role` вызывает `game_import_snapshot`, `game_rebuild_profile`, `game_apply_reward_for_session`, day/achievement RPC для provisioned-аккаунта ⇒ ни одна строка `game_*` не создана.
- T-WRT-5: INSERT в `game_accounts` для provisioned-аккаунта (админ-путь `game_mig_activate_new`) ⇒ отказ guard (D5); для не-provisioned — поведение прежнее.
- T-WRT-6: статический тест: `app/api/**` и серверные модули не содержат `.from("journal_…"|"market_user_data")` с записью (D9).
- T-WRT-7: монитор I3/I4 (§6.6) на фикстуре с искусственным `service_role` INSERT: находит аккаунт; на чистой — 0 строк.
- T-WRT-8: UI/PWA-регресс не нужен: тест показывает, что barrier — серверный: «старый клиент» (прямой PostgREST без нового UI) не пишет.

**Реклассификация (D8, контракт будущего RPC; в 05B не реализуется):**
- T-RECL-1: lifecycle → `migration_required`, новый `data_epoch`; порядок блокировок `deletion shared → control FOR UPDATE` без deadlock.
- T-RECL-2: до записи `writers_release` включение флага отказывает; после — разрешено, история записывается.
- T-RECL-3: клиент SYNC-05A при смене epoch останавливает доставку; локальные pending/drafts не удаляются.
- T-RECL-4: operator RPC недоступен `authenticated`/`anon`.

**FIX-04 (audit и удаление):**
- T-DEL-1 `account_deletion_coverage()` пуст после 0031/0032 на обеих цепочках; `provision_audit`, `writer_history`, `provisioning_policy`, `writer_fence_state` классифицированы.
- T-DEL-2 прямые `INSERT/UPDATE/DELETE/TRUNCATE` от `anon/authenticated/service_role` ⇒ отказ; RLS без политик; нет grants.
- T-DEL-3 удаление **уже provisioned** аккаунта: marker → guard запрещает запись в `provision_audit`, `account_control`, `writer_history`; финальное удаление `auth.users` каскадом очищает control, receipts, feed, cursor, audit и history; покрытие чистое.
- T-DEL-4 конкурентная запись: provisioning-повтор/replay и `account_deletion_begin` в обе очерёдности; ни одной «висящей» строки после каскада.
- T-DEL-5 повторное создание auth-пользователя с тем же UUID: epoch/revision выше всех выданных (sequences); история не унаследована.
- T-DEL-6 `0031.down`/`0032.down` на пустой/непустой audit; `account_control` не удаляется никогда.

**FIX-05 (матрица):** T-MATRIX-1…22 — по тесту на **каждую строку** §8.2 (включая 14/14а/17а/18а/18б/22) и **порядок приоритетов** §8.1: попарные проверки «control + след ⇒ existing», «marker + control ⇒ blocked»,
«след + нечитаемый другой источник ⇒ legacy», «policy отсутствует + `created_at` в будущем ⇒ undetermined», граница `created_at = effective_since` с микросекундами (с и без нарушенного P), `effective_since = GREATEST(anchor, installed_at)`;
T-POL-1…3: policy неизменяема; отсутствие policy ⇒ `undetermined`; якорь раньше `installed_at` не расширяет eligible.

**Sequence (§9):** T-SEQ-1 — 40 сессий × N вызовов: `count(account_control)=1`, `count(provision_audit)=1`; тест **не** проверяет плотность; T-SEQ-2 — `epoch/revision` монотонны и уникальны между аккаунтами.

**Общие:** негативные RLS/grants для каждого нового объекта (T-GRANT-1…); PGlite-миграции (применение дважды, `.down`, повторное применение); hash parity 5000/5000;
регрессия SYNC-01–05A; отсутствие изменений `game_*`/`journal_*`/`market_*`/`risk_internal.*`/ledger/XP/Coins после provisioning (счётчики до/после).

## 13. Что НЕ сделано и почему
Миграции 0031/0032, provisioner, bootstrap и клиентский координатор **не реализованы**: содержательная часть — правило E1–E11 и якорь — не утверждена, а реализация без неё означала бы
самостоятельную политику классификации старых аккаунтов. Якорь `new_accounts_since` **не** установлен. RED→GREEN не приводится: дефектов в утверждённых 0028–0030 и SYNC-05A не выявлено;
тесты §12 описывают будущие функции. Миграции 0028–0030, hash v1, Journal, Risk, Prop, Auth, экономика, UI, CI и существующие тесты не менялись; SQL на удалённый Supabase не отправлялся
(эксперименты — в изолированном локальном контейнере PostgreSQL 16.16 и in-memory PGlite, без проектных данных); runtime не подключён; SYNC-06 и JOURNAL-02 не начаты.

После утверждения: PR 05B-1 (0031 + PG16 concurrency), PR 05B-0/1b (0032 fence — отдельное одобрение D4, до включения provisioner в любой среде), PR 05B-2 (клиентский bootstrap-координатор, не подключён к runtime).

## 14. Доказано и не доказано (чёткое разделение)

**Доказано экспериментом (синтетическая схема, PostgreSQL 16.16 в Docker; PGlite на реальных миграциях для каталожного аудита). Скрипты и вывод — `docs/sync-05b-experiments.md`:**

| ID | Утверждение | Результат |
|---|---|---|
| X1 | Сценарий FIX-06 (`TRUE→FALSE` при открытой транзакции писателя) при флаг-гейте + fence на включение приводит к `account_control=1` **и** `journal_trades=1` | **воспроизведён** |
| X2 | История включения в той же транзакции, что и флаг, закрывает X1: provisioner ⇒ `legacy(writers_ever_enabled)`; удаление строки `user_features` не стирает признак; выключенный триггер ⇒ `undetermined` | подтверждено |
| X3 | Fence: включение флага ждёт коммита provisioner (≈2,0 с в опыте), control к этому моменту закоммичена | подтверждено |
| D-1…D-4 | Порядок блокировок fence: обратный порядок (provision→deletion) вместе с `account_deletion_begin` и provisioner даёт **мягкую взаимоблокировку**: запрос fence ждёт `deadlock_timeout` (в опыте 200 мс: 18.496→18.698), затем PostgreSQL переставляет очередь, без отката; единый порядок deletion→provision — без задержки; нагрузка 16 клиентов×20 с: 41 257 транзакций (единый порядок, `deadlock_timeout` 1 с) против 8 265 (обратный, 100 мс) при 0 отказов в обоих | подтверждено; **отказов нет — эффект на живучесть, не на корректность**; гарантии «нет deadlock» это не заменяет (T-CON-6) |
| X4 | Fence отказывает во включении флага для provisioned-аккаунта | подтверждено |
| M-1…M-6 | Один оператор + `STABLE` helper (в т.ч. динамический `EXECUTE`, блок `EXCEPTION`, `SET search_path`) ⇒ `old/old`; `VOLATILE` helper и два читающих оператора ⇒ `old/new` | подтверждено, **включая отрицательный контроль** |
| M-7 | Раздельные операторы lock/чтение видят marker, закоммиченный за время ожидания; слитый оператор — нет | подтверждено |
| C-1 | 40 сессий × 3 вызова на UID: одна control, один audit; без lock sequence расходуется (120 значений ради строки, `epoch=3`) | подтверждено; гарантия формулируется как «одна зафиксированная строка», не «без пропусков» |
| E-AUD / E-AUD-2 | Итоговые grants/политики/EXECUTE и **граф вызовов** по **реальным** миграциям обеих цепочек (§6.5): `authenticated` пишет journal/market только через RLS с `cloud_sync_enabled()`; `risk_internal.*` и `game_*` без API-grants на таблицы; `service_role` имеет прямой DML на journal/market; 0019:1060–1062 отозвали три Q4 функции у `service_role`; Storage INSERT гейтован | каталожный факт; граф вызовов — статический разбор, регрессию ловит T-WRT-4 |

**НЕ доказано (будущие тесты на реальных объектах 0031/0032, §12):** поведение реальных RPC/helpers/реестра; реальные политики 0004/0023 под сценарием T-HIS-1; видимость строк владельцем на Supabase (U3 — проверяется
в самом eligibility, но не на удалённой БД); отсутствие deadlock в комбинации блокировок (T-CON-6); транзитивные пути Q4; поведение при `session_replication_role = replica`;
корректность монитора I3/I4. Утверждения о документации PG (snapshot VOLATILE/STABLE, очередь advisory-lock) подтверждены X/M-опытами, но финальным доказательством остаются сценарии T-MVCC/T-CON.

**Окончательная архитектурная рекомендация.** (1) Принять E1–E11 и порядок §8.1; (2) разрешить fence-миграцию (D4) — **без неё provisioning не запускается**; (3) якорь не устанавливать до D2;
(4) на цепочках с Q4 провизия отключена до guard D5; (5) принять доверие к `service_role`/администратору как **операционное** (D9), зафиксировав его статическим CI-тестом и монитором, и **не** называть гарантией;
(6) реклассификация (D8) — отдельная задача до первой hydration. Полная транзакционная гарантия достигается для всех клиентских путей записи; для `service_role`, админ-инструмента Q4 и владельца БД — нет.
