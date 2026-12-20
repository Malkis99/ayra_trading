# SYNC-04 — атомарный IndexedDB cache и outbox

База: main `e395b7864ba36cb6181b553d5bfcce12fd18d750` (merge #309, SYNC-03B). Дата: 16.12.2026.
Статус: код и тесты; **к продуктовому runtime не подключено** — нет автоматической отправки, синхронизации и
доменного применения. Миграции 0028–0030, hash v1 и SQL-инварианты не менялись.

## 1. Архитектура

Одна база `ayra_sync_v1` (версия 1), модуль `lib/sync/local/`:

| Файл | Назначение |
|---|---|
| `schema.ts` | Имена, версия, шаги обновления, открытие (таймаут, `blocked`, `versionchange`), проверка схемы, транзакции |
| `records.ts` | Типы записей и строгие декодеры (повреждённая запись = `corrupt`, никогда не «пустая») |
| `machine.ts` | Чистая state machine outbox |
| `store.ts` | Атомарные операции |

Почему одна база: «изменение + команда», «receipt + состояние», «изменения сервера + cursor» — каждое ровно
**одна** транзакция IndexedDB. Межбазового commit, который мог бы пройти наполовину, нет.

Изоляция: каждая запись содержит `project`, `account`, `dataEpoch`, и с них начинается каждый ключ (кроме
глобально уникального `operationId`). `localStorage` не используется вовсе.

## 2. Object stores и индексы

| Store | Ключ | Индексы | Логический компонент |
|---|---|---|---|
| `accounts` | `[project, account]` | — | Метаданные аккаунта: текущий epoch устройства, `nextSeq`, add-only метка удаления |
| `entities` | `[project, account, dataEpoch, domain, entityId]` | `byOwner [project, account]` | Entity cache + revisions + tombstones: последняя проверенная серверная ревизия, tombstone, `stale`, локальный overlay |
| `outbox` | `operationId` | `bySeq [project, account, dataEpoch, seq]` (unique), `byOwner` | Очередь команд |
| `receipts` | `operationId` | `byOwner` | Ответы сервера (форма `receipt_answer` 0029) |
| `cursors` | `[project, account, dataEpoch]` | `byOwner` | Cursor change feed и наибольший виденный head |
| `quarantine` | `id` (autoIncrement) | `byOwner`, `byKey` (исходный ключ) | Повреждённые записи и противоречивые receipts с исходным значением; `byKey` держит `operationId` занятым |

Ревизии и tombstone хранятся в одной записи сущности: tombstone — состояние ревизии, а не отдельная строка, которая
могла бы с ней разойтись. Серверная ревизия только растёт; меньшая ревизия не снимает tombstone.

Команда outbox хранит: `operationId`, project/account/epoch, domain, kind, entityId, action, expectedRevision,
`hashVersion` (1), `requestHash`, `canonical`, неизменяемый `wire` (snapshot SYNC-03B), `seq`, `createdAt`, состояние,
`attempts`, claim, код отказа. При чтении `canonical` пересчитывается из identity + wire: повреждённый wire —
`corrupt`, а не «исправленная» команда.

Обновление схемы: шаги `UPGRADES[v]` выполняются в одной versionchange-транзакции (всё или ничего). Соединения
закрываются по `versionchange`. Если обновление заблокировано чужим соединением, после ограниченного ожидания
возвращается `blocked`, и **позднее разблокированное обновление отменяется** — оно не может завершиться за спиной
вызвавшего. Более новая база → `schema_newer`, чужая схема → `schema_invalid`; ничего не создаётся и не удаляется.

## 3. State machine outbox

```
pending ──claim──▶ sending ──send_unknown / recover──▶ unknown ──claim──▶ sending   (тот же operationId/hash/wire)
sending|unknown ──applied──▶ applied        (валидный receipt; терминальное)
sending|unknown ──conflict──▶ conflict      (валидный receipt; нужно доменное решение)
sending|unknown ──rejected──▶ rejected      (типизированный неповторяемый отказ; нужно решение)
pending|sending|unknown|conflict|rejected ──retire──▶ retired   (новый epoch или удаление аккаунта)
conflict|rejected|retired ──abandon──▶ abandoned   (только явное решение)
```

- Других переходов нет; таблица переходов проверяется тестом целиком.
- `pending` не может стать `applied`: подтверждение — только receipt после зафиксированной отправки.
- Результат устаревшей попытки (`claimId` другой) не завершает новую.
- Удалять можно только `applied` с сохранённым receipt и только явным `pruneSettled`. Receipt остаётся, поэтому
  `operationId` никогда не используется повторно. `abandoned` и все остальные команды остаются в outbox: у них нет
  receipt, и иначе ничто не резервировало бы их `operationId` (ревью FIX-02). Автоматического GC/retention нет.
- Удаление разрешает только **валидный** receipt именно этой команды: operationId, project, account, epoch,
  requestHash и исход `applied` (ревью FIX-08). Повреждённый или чужой receipt ничего не удаляет и не принимается
  `recordAnswer` как повтор (`corrupt`).
- `operationId` занят во всех состояниях (pending … abandoned), после явного prune (receipt) и после карантина
  повреждённой команды или receipt (индекс `quarantine.byKey`, проверяется перед каждой постановкой) — ревью FIX-07.

## 4. Границы транзакций

| Операция | Одна транзакция |
|---|---|
| `commitLocalChange` | команда (`pending`, следующий `seq`) + локальный overlay сущности + `nextSeq`; до транзакции SHA-256 `canonical` сверяется с `requestHash` (FIX-10) |
| `recordAnswer` | receipt + состояние команды + проверенные серверные метаданные сущности |
| `applyChangesPage` | метаданные всех записей страницы (ревизия/tombstone, `stale`) + cursor |
| `switchEpoch` | retire команд старых epoch + удаление их производного кэша и cursor + новый epoch аккаунта |
| `markAccountDeleted` | add-only метка + retire всех незавершённых команд + повреждённая строка аккаунта в карантин (ревью FIX-01) |
| `eraseAccount` | только при читаемой метке удаления: все записи аккаунта во всех stores, метка остаётся; без метки → `not_deleted`, нечитаемая строка → `corrupt`, ничего не стирается (FIX-11) |

- Хеширование (`prepareCommand`) — до транзакции. Внутри транзакций нет сети, таймеров и digest.
- **Целостность hash (ревью FIX-03).** `claimNext` в два шага: (1) вне транзакции SHA-256 `canonical` каждой открытой
  команды epoch сравнивается с `requestHash`; (2) в одной readwrite-транзакции следующая доставляемая команда должна
  совпадать с записью, проверенной на шаге 1 (все неизменяемые поля). Неверный hash → `corrupt`, команда не
  становится `sending`; запись, изменённая между шагами, не захватывается. `readQueue` считает такие команды
  повреждёнными, `quarantineCorrupt` переносит их в карантин (повторно проверив неизменность внутри транзакции).
- Любая ошибка (quota, constraint, повреждение, отказ fence) откатывает всю транзакцию. Durability — `strict`, где браузер
  поддерживает подсказку.
- Cursor продвигается только если страница начинается ровно с сохранённого cursor (иначе `cursor_mismatch`:
  регрессия или разрыв) и head не уменьшился.
- Change feed содержит только метаданные: сущность помечается `stale`, payload не выдумывается и не применяется.

## 5. Изоляция аккаунта и epoch

- Каждая запись по владельцу получает синхронный `now()` и проверяет его **внутри** транзакции перед записью
  (`syncAnswerBelongs`/`commandAnswerBelongs`/`changesReplyBelongs` SYNC-01/03B). После A → Guest → B → A, reset или
  удаления поздний вызов или ответ прежнего контекста отвергается (`owner_changed`) и ничего не пишет.
- Ревью FIX-04: **каждый** изменяющий метод по владельцу (`commitLocalChange`, `claimNext`, `markSendUnknown`,
  `recordAnswer`, `recordRejection`, `recoverInterrupted`, `abandon`, `pruneSettled`, `applyChangesPage`,
  `quarantineCorrupt`) проверяет внутри транзакции и fence владельца, и сохранённое состояние аккаунта: метку
  удаления (`deleted`) и сохранённый epoch (`epoch_stale`/`epoch_mismatch`). Поэтому вкладка с устаревшим контекстом
  ничего не меняет после смены epoch или удаления в другом соединении. `prepareCommand` проверяет владельца до и
  после асинхронного hash.
- Ревью FIX-05: `readReceipt` возвращает receipt только текущего epoch scope; receipts старых epoch этим путём не
  читаются (отдельный исторический архив архитектурой не требуется).
- Ревью FIX-09: scope, подготовленная команда и страница feed копируются и замораживаются **один раз** в начале
  вызова; все последующие шаги (после await, в следующих транзакциях) используют эту копию. Изменение объекта
  вызывающим во время hash не может приписать вызов другому контексту. Все публичные методы асинхронны: отказ —
  всегда отклонённый promise.
- Ревью FIX-06: нечитаемая строка аккаунта (возможно, метка удаления) **никогда** не удаляется — ни
  `quarantineCorrupt`, ни `eraseAccount`; она продолжает давать `corrupt`, аккаунт не считается активным. Заменить её
  может только `markAccountDeleted` (подтверждённое сервером удаление). Восстановление нечитаемой строки активного
  аккаунта — отдельная процедура (решение владельца).
- Другой epoch никогда не принимается неявно: меньший → `epoch_stale`, больший → только явный `switchEpoch`.
- Команды старого epoch становятся `retired`: они сохранены, не отправляются и не переносятся в новый epoch.
- Метка удаления только добавляется; любая последующая запись аккаунта → `deleted`.

## 6. Гарантии восстановления

| Событие | Гарантия |
|---|---|
| Закрытие вкладки / перезапуск браузера | Каждая транзакция либо целиком есть, либо её нет (проверено в трёх браузерах) |
| Прерванная транзакция, quota | Откат целиком; `quota`/`aborted`, ложного «сохранено» нет |
| Отправка с неизвестным результатом | `unknown`, повтор с тем же operationId/hash/wire; подтверждение только receipt |
| Receipt до завершения локального сохранения | `not_found`: ничего не создаётся и не подтверждается |
| Падение во время `sending` | `recoverInterrupted` (порог задаёт вызывающий, lease — SYNC-05) переводит в `unknown`, не в `applied` |
| IndexedDB недоступна | `unavailable`; запись в память не подменяет хранение |
| Повреждённая запись | Зависящие операции → `corrupt` (fail closed); `quarantineCorrupt` переносит исходное значение в карантин |
| Противоречивый receipt | Сохраняется в карантине, команда не меняется, `receipt_mismatch` |
| Повтор receipt после `pruneSettled` | Тот же ответ → `settled` (ничего не применяется повторно); противоречивый → карантин и `receipt_mismatch`; чужой account/epoch → `not_found`; повреждённый → `corrupt` (FIX-12) |

Несколько вкладок: корректность обеспечивают транзакции IndexedDB (readwrite над общими stores сериализуются
между соединениями), а не mutex одной вкладки. Активный sync worker / lease — SYNC-05.

## 7. Проверки

- Unit (fake-indexeddb): `lib/sync/local/store.test.ts`, `store-recovery.test.ts` — 26 тестов.
- Настоящие браузеры: `e2e/sync-local-idb.spec.ts` — Chromium, Firefox, WebKit: атомарность и reload, вкладка закрыта
  посреди 40 записей, гонка двух вкладок (seq, operationId, claim, cursor), восстановление, `versionchange` и blocked
  upgrade, перезапуск браузера (persistent profile). Реальная quota — только Chromium (CDP
  `Storage.overrideQuotaForOrigin`); у Firefox/WebKit в Playwright нет управления quota — в unit она инъецируется.
- Мутационный RED: 11 мутантов, каждый пойман.
- Ревью: `lib/sync/local/store-review.test.ts` (11 тестов, 9 RED на `76da516`) и браузерный тест «review» во всех
  трёх движках (RED на `76da516`: команда с подменённым hash захватывалась).
- Финальное ревью: `lib/sync/local/store-final.test.ts` (12 тестов, 11 RED на `d2553a2`) и два браузерных теста
  «final review» во всех трёх движках (RED на `d2553a2`: повторное использование `operationId` после карантина;
  удаление повреждённой метки удаления карантином).

- Финальное усиление: `lib/sync/local/store-hardening.test.ts` (10 тестов, 7 RED на `6fbced7`) и браузерный тест
  «hardening» во всех трёх движках (RED на `6fbced7`: команда с поддельным, но формально верным hash сохранялась).
  - FIX-10: `commitLocalChange` не доверяет `PreparedCommand`: snapshot замораживается один раз, SHA-256 `canonical`
    проверяется до транзакции, затем fence владельца; внутри транзакции identity + wire сверяются с `canonical`.
    Поддельная команда → `invalid`, ничего не записано (ни команды, ни overlay, ни `seq`).
  - FIX-11: `eraseAccount` стирает только аккаунт с подтверждённой меткой удаления (`markAccountDeleted`). Без метки
    незавершённые команды не теряются и аккаунт не остаётся в состоянии, которое поздний вызов мог бы снова привязать.
  - FIX-12: после `pruneSettled` receipt остаётся источником истины: повтор того же ответа → `settled`, противоречие
    → карантин, как и до prune. Повторного применения не было и до исправления; исправлена классификация ответа.

## 8. Не входит в SYNC-04

Автоматическая отправка, coordinator/lease, bootstrap/catch-up (SYNC-05), доменное применение и чтение snapshot,
подключение `eraseAccount` к `lib/storage/account-erase.ts` (защищённый контракт удаления — при интеграции в runtime,
с отдельным решением владельца), JOURNAL-02, provisioner.
