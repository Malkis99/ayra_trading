# SYNC-05B — аудит и предложение правила eligibility (на согласование)

**Статус: BLOCKED на решении владельца / AYRA CORE.** Этот документ — архитектурный аудит и точное предложение. Кода,
SQL-миграции и подключения к runtime здесь **нет**: правило, отличающее новый аккаунт от legacy, не утверждено
(`automatic-cross-device-sync-architecture.md` §5.4, §8 «Ограничение автоматизации», §15 п.3), а текущая схема его не даёт.
База: `origin/main` `9f67da7` (SYNC-05A, #311, слит). Свободный номер миграции по всем веткам: **0031**.

## 1. Карта серверных объектов (что уже есть — не дублируем)

| Объект | Миграция | Роль для 05B |
|---|---|---|
| `sync_internal.environment` | 0028 | Одна неизменяемая строка (project, protocol, schema). Пуста по умолчанию → всё fail-closed. UPDATE/DELETE/TRUNCATE запрещены |
| `sync_internal.account_control` | 0028 | Единственная запись «аккаунт под sync»: `data_epoch`, `control_revision` выдаются только триггером из глобальных sequence; INSERT без epoch/revision; `deleted` не хранится; DELETE живого пользователя запрещён |
| `sync_internal.control_invariants()` | 0028 | Триггер: epoch/revision server-only, lifecycle-переходы, `deleted` только через Account Deletion |
| `sync_internal.lock_account / check_environment / require_read_committed` | 0028 | Барьер записи: shared deletion-lock → `FOR UPDATE` control → epoch/lifecycle. Только READ COMMITTED |
| `public.sync_account_control(...)` | 0028 | Read-only чтение control; `sync_control_missing`, если строки нет. **Строки не создаёт** |
| `command_receipt / entity_revision / account_cursor / change_feed`, `begin_command`, `apply_change` | 0029 | Receipts, cursor под барьером, commit-order = cursor-order |
| `public.sync_changes(...)` | 0030 | Read-only страница ленты; control+marker+head+страница в **одном** statement (один snapshot) |
| `public.account_deletions`, `account_deletion_lock_key`, `account_deleting`, `account_deletion_protect_all` | 0023/0024/0027 | Единственный источник «deleted»; marker замораживает control-строку |
| `public.handle_new_user()` (триггер на `auth.users`) | 0001/0002 | Создаёт **только** `profiles`. Строк sync/game не создаёт |
| `public.game_accounts` (`local → migration_scheduled → migration_pending → cloud_active`) | 0014/0018/0019 | Q4. Строка создаётся **лениво** при первом серверном вызове (`game_begin_migration`, `game_economy_transition`), а не при регистрации |
| `public.game_mig_activate_new(uid, actor, reason)` | 0019 | **Административный** путь «настоящего нового аккаунта»: только роль `game_migration_admin`; требует `migration_pending`, **закрытое** 7-дневное окно, нет snapshots/reconciliations/Journal/ledger, причину и актора. Клиенту недоступен (все API-роли отозваны) |

Принципиально: Q4-миграции 0014–0024 (кроме 0023/0024/0027, нужных sync) могут быть не применены в окружении;
0028 заявлена независимой от Q4. Правило eligibility не может опираться на таблицы Q4 как на обязательные.

## 2. Что сервер может и не может знать (причина BLOCKED)

Данные legacy-аккаунта, существующие **только в локальных браузерах** (GameState, drafts, guest-копия), не оставляют
на сервере никакого следа: ни `game_*`, ни `journal_*`, ни `account_control`. Для сервера такой аккаунт неотличим от
только что зарегистрированного по любому набору «отсутствующих записей». Поэтому единственные доступные серверу
независимые признаки — **время создания `auth.users.created_at`** и **наличие серверных записей использования**.
Ни то ни другое по отдельности не доказывает новизну; ни одного явного «provisioned/legacy» маркера в схеме нет.
Запрещённые клиентские признаки (пустой localStorage/IndexedDB, новое устройство, «клиент сказал») не используются.

`game_mig_activate_new` не подходит как автоматический путь: он по замыслу ручной (окно 7 дней стартует только после
`migration_pending`, которое инициирует клиентский вызов), а §15 п.3 прямо запрещает давать клиенту произвольный доступ к нему.

## 3. Матрица eligibility (предлагаемая)

Серверная функция `sync_internal.account_eligibility(uid)` (read-only, STABLE, без побочных эффектов):

| Статус | Условие (проверяется на сервере, один snapshot) | Действие клиента |
|---|---|---|
| `blocked` | есть marker в `account_deletions`, либо control.lifecycle ∈ {`deleted`,`resetting`} | Ничего не писать, показать состояние; deleted не восстанавливается |
| `existing` | есть строка `account_control` (любой lifecycle ≠ blocked) | Обычный bootstrap по её lifecycle/epoch |
| `new_eligible` | нет control-строки **И** политика утверждена **И** `created_at ≥ policy.new_accounts_since` **И** нет серверных записей использования (см. E3) **И** нет marker | Может вызвать provisioner |
| `legacy` | нет control-строки И (`created_at < new_accounts_since` **ИЛИ** есть серверные записи использования) | Legacy discovery; никакого provisioning/INITIAL_GAME_STATE; будущий capture/backup до destructive hydration |
| `undetermined` | политика не утверждена/не настроена, `created_at` отсутствует/в будущем, окружение не настроено, проверка записей недоступна | Fail-closed: ничего не создавать; повторить позже |

Клиентские `offline` / `unavailable` (нет ответа) — **не** статус eligibility и не доказательство новизны: клиент
остаётся в состоянии «статус неизвестен» и ничего не провизионирует.

## 4. Предлагаемое точное правило (требует утверждения)

- **E1 — якорь времени.** Новая таблица `sync_internal.provisioning_policy` (singleton, как `environment`: неизменяема,
  TRUNCATE запрещён, нет API-grants): `project` (FK на environment), `new_accounts_since timestamptz NOT NULL`,
  `approved_by text NOT NULL`, `approved_at`, `reason`. Строку вносит **оператор** при rollout (не миграция); значение
  `new_accounts_since` = момент, с которого регистрация возможна **только** через sync-capable клиент (после закрытия старых
  клиентов/PWA-кэша). Нет строки → `undetermined` для всех (fail-closed по умолчанию).
- **E2 — условие новизны.** `new_eligible` ⇔ нет `account_control` ∧ `auth.users.created_at ≥ new_accounts_since` ∧ нет marker ∧ E3.
- **E3 — отсутствие серверных следов использования.** Нет строк у пользователя в: `journal_trades/notes/no_trades/day_plans`,
  `game_ledger`, `game_imports`, `game_reconciliations`, `game_accounts` со `state <> 'local'` (таблицы Q4 проверяются через
  `to_regclass`: отсутствующая таблица = нет следов; присутствующая, но нечитаемая → `undetermined`). Любой след → `legacy`.
- **E4 — ограниченный ущерб при ошибке классификации.** Provisioner создаёт только пустую control-строку; bootstrap
  никогда не загружает INITIAL_GAME_STATE и не уничтожает локальные pending/drafts/conflicts/legacy evidence. Поэтому ошибочное
  `new` (аккаунт ≥ T, но с локальным legacy-прогрессом из устаревшего клиента) не теряет данных: локальная копия остаётся
  доказательством для будущего capture. Ошибочное `legacy` для истинно нового обратимо оператором.
- **E5 — граница Q4.** Provisioner **не** вызывает `game_mig_activate_new`/`game_economy_transition`, не создаёт
  `game_accounts/game_profile/ledger`, не начисляет XP/Coins/rewards, не завершает квесты, не открывает игровой день. Связь с
  `cloud_active` — отдельное согласование (вместе с экономическим adapter-ом).

**Вопросы AYRA CORE / владельцу:** (1) утверждается ли E1–E5; (2) значение/процедура фиксации `new_accounts_since`;
(3) состав набора E3; (4) lifecycle новой control-строки: рекомендуется `active` (строка пустая; домены отражаются в coverage
как `not_implemented`); (5) разрешён ли клиентский вызов provisioner через `authenticated` (см. §5).

## 5. Схема транзакции provisioning (после утверждения)

`public.sync_provision_account(p_project, p_protocol, p_schema) → jsonb`, SECURITY DEFINER, `search_path=''`, GRANT только
`authenticated`; UID = `auth.uid()` (параметра UID нет). Одна транзакция, READ COMMITTED (`require_read_committed`):

1. `check_environment`; `pg_advisory_xact_lock_shared(account_deletion_lock_key(uid))`; если marker → `sync_account_deleted`.
2. `pg_advisory_xact_lock(hashtextextended('sync_provision:'||uid,0))` — сериализует 40 параллельных вызовов одного UID
   (второй после ожидания видит уже закоммиченную строку и возвращает `existing`, не создавая новую).
3. Повторное чтение: control есть → вернуть его (идемпотентный replay, без записи).
4. `account_eligibility(uid)` внутри той же транзакции; не `new_eligible` → ошибка `sync_not_eligible` с причиной, **без записи**.
5. `INSERT account_control (user_id, project, lifecycle='active')` — epoch/revision назначает триггер 0028; INSERT в
   `provision_audit(user_id PK, policy_ref, created_at_seen, provisioned_at)` (append-only, источник идемпотентности/аудита).
6. Любая ошибка → откат целиком: частично подготовленного аккаунта не бывает. Существующие данные не перезаписываются
   (INSERT только при отсутствии строки; UPDATE существующих запрещён триггером). Удалённый не воскресает (marker перед шагом 5).
   Старый epoch не получает полномочий: epoch всегда новый из sequence, `lock_account` сравнивает точное значение.

Отдельные RPC (логически и тестово независимы): `sync_account_eligibility` (read-only), `sync_provision_account` (единственный
writer), `sync_bootstrap` (read-only; никогда не вызывает provisioner).

## 6. Протокол bootstrap (read-only)

`public.sync_bootstrap(p_project, p_protocol, p_schema) → jsonb`, **один statement/один snapshot** (как `sync_changes`), только
shared deletion-lock, без row-lock. Содержит: `account` (из JWT), `project`, `protocol/schema capabilities`, `eligibility`,
`control` (`dataEpoch`, `controlRevision`, `lifecycle`; для deleted — производная ревизия как в 0028), `migration` (Q4-состояние
как read-only факт, если таблица есть, иначе `unavailable`), `timezonePolicy` (`unavailable`, пока нет утверждённого серверного
источника), `head` cursor (того же snapshot), `coverage[]` (каждый домен реестра: `not_implemented | unavailable | partial | complete`),
`snapshot` — только то, что реально есть на сервере (в 05B доменных адаптеров нет → пусто с явным `not_implemented`, не «нулевой баланс»).
Unknown никогда не превращается в 0/пусто/Synced. Нет скрытых write-эффектов (STABLE-функция, проверяется тестом на отсутствие DML).

## 7. Матрица состояний клиента (контракт будущего координатора)

| Ситуация | Результат |
|---|---|
| Guest → A | bootstrap A; guest-копия остаётся локальным доказательством, не загружается |
| A → Guest → B; A → Guest → B → A | поколение владельца растёт; поздний ответ A не меняет B (SYNC-05A scope/generation) |
| Logout / смена epoch / удаление во время запроса | ответ отбрасывается по scope/generation/epoch; deleted → blocked |
| Offline / unavailable при первом входе | статус неизвестен, provisioning не вызывается, повтор |
| Потеря ответа после provisioning | повтор → replay `existing` (идемпотентно) |
| Рестарт во время hydration | hydration помечается атомарно; частичные страницы не дают «hydrated» |
| Частично доступные домены / несовместимый ответ | домен `partial/unavailable`; повреждённый ответ → отказ, ничего не применяется |

## 8. SQL/RLS/grants (эскиз diff — **не миграция**, не применять)

Номер: `0031_sync_provisioning.sql` (+ `.down.sql`, который удаляет только новые функции/policy-таблицу и отказывается, если
`provision_audit` непуст без явного подтверждения; строки `account_control` не удаляются никогда).
Новые объекты: таблицы `sync_internal.provisioning_policy`, `sync_internal.provision_audit` (RLS включён, `REVOKE ALL` у всех API-ролей,
BEFORE UPDATE/DELETE/TRUNCATE-триггеры запрета); функции `sync_internal.account_eligibility(uuid)`,
`public.sync_account_eligibility(...)`, `public.sync_provision_account(...)`, `public.sync_bootstrap(...)` — `REVOKE ALL … FROM PUBLIC, anon,
authenticated, service_role`, затем `GRANT EXECUTE … TO authenticated` только для трёх public. Прямого доступа клиента к
`game_mig_activate_new` не появляется. Auth-хуки и правила Q4 activation не меняются.

## 9. Тесты (план; PG16 на независимых соединениях, как 0028–0030)

13 обязательных сценариев задания (40 параллельных транзакций; потеря ACK; abort; provisioning × deletion; × epoch transition;
два аккаунта; старый аккаунт с пустым браузером → `legacy`; legacy без cloud-записей → не `new`; чужой UID и недопустимый lifecycle;
snapshot × writer; медленный commit/rollback; snapshot/cursor без пропусков и дублей; XP/Coins/rewards не меняются) +
негативные RLS/grants для каждого нового объекта + PGlite-миграции + hash parity 5000/5000 + регресс SYNC-01–05A.

## 10. Что НЕ сделано и почему

Миграция, provisioner, bootstrap и клиентский координатор **не реализованы**: единственная содержательная часть — правило E1–E5 —
не утверждена, а реализация без него означала бы самостоятельную политику классификации старых аккаунтов. RED→GREEN не приводится:
дефектов в утверждённых 0028–0030 и SYNC-05A не выявлено. Остаточные риски предложения: E1 зависит от оператора (неверный
`new_accounts_since` смещает границу — ограничено E4); окно между созданием аккаунта старым клиентом и закрытием старых клиентов.

После утверждения: PR 05B-1 (миграция 0031 + PG16 concurrency) и PR 05B-2 (клиентский bootstrap-координатор, не подключён к runtime).
