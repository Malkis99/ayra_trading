# SYNC-05 — Sync runtime и координатор доставки

Статус: Draft PR, **не подключено к продуктовому runtime**. Нет автоматической синхронизации пользователей, нет
новых публичных write RPC, нет миграций. Код: `lib/sync/runtime/`, lease — `lib/sync/local/lease.ts`.

## 1. Архитектурный аудит и зависимости

| Зависимость | Состояние на main `22d1d57` | Влияние на SYNC-05 |
|---|---|---|
| SYNC-01 scope/owner generation | есть (`captureSyncScope`, `syncAnswerBelongs`) | координатор привязан к scope; каждая запись проверяет владельца внутри транзакции |
| SYNC-02 lifecycle/epoch/control | есть (`GET /api/sync/control`), миграция 0028 не в Production | `dataEpoch`/`controlRevision`/lifecycle берутся из owner context, который читает вызывающий |
| SYNC-03A/03B receipts, feed | есть (0029/0030, `GET /api/sync/changes`), не в Production | feed-координатор использует только одобренный read-only GET |
| SYNC-04 outbox | есть (`ayra_sync_v1`) | доставка — только через его переходы; схема расширена до v2 (store `leases`) |
| **Account Provisioner / eligibility** | **отсутствует** (control API отвечает `control_not_provisioned`) | без него в реальной среде координатор каждого аккаунта уйдёт в `BLOCKED control_not_provisioned`. Различение нового/legacy/offline аккаунта (критерий SYNC-05 в дорожной карте) **не реализовано**: требует серверной eligibility и отдельного согласования. Обход не делался |
| Публичный write RPC доменов | **отсутствует** (первый — JOURNAL-02) | доставка работает через интерфейс `SyncTransport`; реальный адаптер отправки появится с JOURNAL-02; сейчас только тестовые адаптеры |
| Интеграция account deletion | `eraseAccount` не подключён | подготовлен контракт (раздел 8); защищённый flow не менялся |
| Доменные адаптеры | отсутствуют | координатор не применяет payload и не создаёт команды; feed только помечает сущности `stale` |

**Расхождение с дорожной картой.** В утверждённой архитектуре строка SYNC-05 — «read-only bootstrap/catch-up
coordinator и owner barrier», а lease назван частью SYNC-04. Задача владельца для этого этапа — координатор, lease,
доставка и feed. Реализовано: catch-up (feed), owner barrier, lease, доставка через транспорт. **Не реализовано
и вынесено на отдельное решение:** bootstrap (capabilities, consistent snapshot, coverage доменов) и различение
нового/legacy аккаунта: для них нужны provisioner, серверная eligibility и bootstrap API, которых ещё нет.

## 2. Координатор

`createSyncCoordinator({ store, transport, now, config?, timers?, monotonic?, random?, network?, onState? })`.

- Явные `start()` / `stop()`; без `transport` конструктор бросает ошибку. Код runtime не содержит `fetch`, XHR, WebSocket
  (проверяется тестом). Feed-адаптер `createHttpChangesReader(fetchFn)` принимает fetch только явно.
- Привязка к scope, захваченному при `start()`: project, account, dataEpoch, authGeneration, spaceGeneration,
  lifecycle `active`. Если owner context изменился, координатор останавливается (`STOPPED owner_changed`). Проверка
  выполняется в начале каждого шага, на каждом heartbeat и при `kick()`, поэтому запрос в полёте прерывается сразу.
- Один цикл одновременно (single-flight + флаг повтора), один pending-таймер плюс heartbeat лидера. `stop()` очищает
  оба, прерывает запрос (`AbortController`), отписывается от сети и освобождает lease; после этого колбэков нет.
- Offline: запросов нет, lease освобождается; событие online вызывает немедленную проверку.
- После перезапуска: committed очередь этого UID/epoch поднимается из IndexedDB; новый лидер сразу восстанавливает
  `sending` прежних сроков lease.

Состояния (`status()` / `diagnostics()`): `IDLE`, `OFFLINE`, `FOLLOWER`, `LEADER`, `SYNCING`, `BACKOFF`, `BLOCKED`,
`STOPPED`, причина остановки и счётчики очереди по состояниям, `otherEpochs`, `corrupt`, `quarantined`, `cursor`,
`unfinished`. Содержимое команд, wire, hash, id и holder lease не выводятся.

`BLOCKED` — окончательное состояние экземпляра: эпоха сменилась (`epoch_changed`/`epoch_mismatch`), аккаунт удалён,
lifecycle заблокирован, `control_not_provisioned`, `incompatible_client`, `unauthenticated`, `corrupt`,
`cursor_mismatch`, `cursor_ahead`, `resnapshot_required`, `receipt_mismatch`, `invalid_answer`, `invalid_page`.
Владелец контекста перечитывает control, принимает решение или проводит ремонт и запускает новый координатор.

## 3. Lease и fencing contract

- Lease хранится в той же базе `ayra_sync_v1` (апгрейд v1 → v2 добавляет store `leases`; данные v1 сохраняются).
  Ключ — `[project, account]`. Запись: `holder`, `token`, `beat`, `updatedAt` (только диагностика).
- Захват и перехват — одна readwrite-транзакция (атомарно между вкладками). Свободный lease (нет записи или `holder:
  null`) берётся сразу. Занятый перехватывается, только если `token` и `beat` не изменились с момента наблюдения.
- **Fencing token:** каждый новый держатель получает `token + 1`, значение никогда не уменьшается.
  `claimNext`, `recoverInterrupted` и `applyChangesPage` получают fence и проверяют holder + token **в той же
  транзакции**, что и запись. Устаревший лидер (закрытый, зависший, вытесненный) получает `lease_lost` и ничего не
  пишет. Split-brain до данных не доходит.
- **Живость без системного времени:** follower перехватывает lease, только если `beat` держателя не менялся
  `leaseTtlMs` по **своим** монотонным часам (`performance.now`). Лидер считает себя истёкшим, если его последний
  успешный heartbeat старше `leaseTtlMs` по **своим** монотонным часам. Сдвиг системного времени ни на что не влияет.
- claimId захвата начинается с номера срока (`<token>.<uuid>`). Новый лидер сразу восстанавливает `sending` более
  ранних сроков; остальные — по `recoverAfterMs`.
- Exactly-once сетевой доставки **не обещается**: повтор безопасен благодаря серверной идемпотентности (тот же
  operationId и hash → сервер повторяет сохранённый результат).

## 4. Delivery state machine

```
claimNext (fenced: sending зафиксирован ДО запроса) → transport.send(неизменяемые поля команды)
  answer   → recordAnswer   (receipt + состояние + метаданные — одна транзакция)
  refused  → recordRejection (invalid_request, hash_mismatch: окончательно для команды, нужно решение)
  blocked  → markSendUnknown + BLOCKED (epoch / lifecycle / deletion / протокол): команда сохранена
  retry, сетевая ошибка, timeout, abort → markSendUnknown + backoff
```

- Тот же operationId, requestHash, wire и expectedRevision при каждом повторе. Новый operationId не создаётся.
- Ответ не для этой операции или эпохи → `BLOCKED invalid_answer` (не смена владельца).
- Порядок команд одной сущности сохраняет `claimNext`. Параллелизм — `maxInFlight` (по умолчанию 1, максимум 8).
- Неподтверждённые команды не удаляются.

## 5. Retry и recovery contract

Все параметры — **технические placeholder-значения** (не продуктовые правила, не измерены; архитектура требует
подобрать их после проверки нагрузки). Каждый настраивается, валидируется (`syncRuntimeConfig`) и проверен тестами
с фейковыми часами.

| Параметр | По умолчанию | Назначение |
|---|---|---|
| `leaseRenewMs` | 5 000 | heartbeat лидера |
| `leaseTtlMs` | 15 000 (≥ 2 × renew) | после этого молчания heartbeat lease можно перехватить |
| `leaseCheckMs` | 5 000 | период проверки lease у follower |
| `pollMs` | 30 000 | период проверки feed у лидера без работы |
| `requestTimeoutMs` | 20 000 | прерывание запроса (команда становится `unknown`) |
| `backoffBaseMs` / `backoffMaxMs` | 1 000 / 60 000 | экспонента с full jitter в [base/2, min(max, base·2ⁿ⁻¹)] |
| `retryAfterMaxMs` | 300 000 | верхняя граница учёта Retry-After |
| `recoverAfterMs` | 60 000 | восстановление `sending` без более нового срока lease |
| `maxSendsPerCycle` / `maxPagesPerCycle` | 50 / 20 | ограничение одного цикла (нет бесконечных циклов) |
| `pageLimit` | 200 (≤ 500) | размер страницы feed |
| `maxInFlight` | 1 (≤ 8) | параллельные отправки одного лидера |

Восстановление: потеря сети → `unknown` и повтор; потеря ответа после серверного commit → повтор, сервер отвечает
replay; ответ получен, но вкладка упала до локального commit → `sending` восстанавливается следующим лидером →
повтор → replay → `applied` (сервер применил один раз).

## 6. Change feed

Страницы читаются строго последовательно от сохранённого cursor. Каждая декодируется против своего запроса и
сохраняется через fenced `applyChangesPage` (метаданные + cursor одной транзакцией). Разрыв (`invalid_page`), регрессия
head (`cursor_mismatch`), повреждённая страница, `cursor_expired` (→ `resnapshot_required`, без молчаливого перезапуска
с 0), эпоха, удаление и несовместимый протокол останавливают координатор. Метаданные только помечают сущность
`stale` и не считаются доменным payload или завершённой синхронизацией.

## 7. Account lifecycle safety (проверено тестами)

A → Guest → B → A во время отправки; logout во время отправки (запрос прерван, команда сохранена); reset/смена epoch
в другой вкладке при активном lease; удаление аккаунта во время запроса; поздний receipt; поздняя страница feed;
повторное открытие браузера после удаления (остаётся `BLOCKED account_deleted`). Устаревший координатор ничего не
пишет в новый scope: ни owner fence, ни lease fence этого не допускают.

## 8. Контракт интеграции `eraseAccount` (не подключён; защищённый flow не менялся)

Предлагаемый порядок для `lib/storage/account-erase.ts` — изменение требует отдельного разрешения владельца:

1. Источник — только **подтверждённое сервером** удаление (`confirmedDeletions` существующего механизма Account
   Deletion). Ответ feed/доставки `account_deleted` переводит координатор в BLOCKED, но **сам** удаление не помечает.
2. Остановить все координаторы этого UID (`stop()`), после чего никаких запросов и записей.
3. `markAccountDeleted(project, uid)` — add-only метка + retire незавершённых команд, одна транзакция.
4. `eraseAccount(project, uid)` — стирание cache/outbox/receipts/cursors/quarantine/lease этого UID; метка остаётся.
   Без метки → `not_deleted`, ничего не стирается.
5. Ошибка шага сообщается в существующий flow как неудача очистки (повторяемо и идемпотентно); другие аккаунты
   устройства не затрагиваются.
6. После повторного открытия браузера метка продолжает блокировать bind/acquire/enqueue.

## 9. Проверки

- Unit (fake-indexeddb, фейковые часы): `lib/sync/runtime/lease.test.ts`, `coordinator.test.ts`, `lifecycle.test.ts`,
  `retry.test.ts`, апгрейд v1 → v2 в `lib/sync/local/store-recovery.test.ts`.
- Настоящие браузеры: `e2e/sync-runtime-idb.spec.ts` (Chromium, Firefox, WebKit): две вкладки, один лидер, каждая
  команда применена один раз; закрытие вкладки лидера → перехват; падение после серверного commit → replay; после
  `stop()` нет запросов.
- RED → GREEN: logout во время зависшего запроса не прерывал запрос до его окончания (`stopped` вместо
  `owner_changed`). Исправлено: проверка владельца в `kick()` и heartbeat.

**Расхождение в 11 unit-тестов между локальным запуском и CI:** `lib/journal/today-checklist.test.ts:153` повторяет
блок из 11 тестов для часового пояса устройства, если он отличается от UTC (`new Set(["UTC", deviceZone])`). На CI пояс
UTC, поэтому блок один (25 тестов); локально на Windows в другом поясе — два (36 тестов). Это ожидаемое поведение, а не
пропуск тестов.

## 10. Не входит в SYNC-05

Bootstrap и различение нового/legacy аккаунта (provisioner/eligibility), реальный write-транспорт (JOURNAL-02),
подключение к UI/runtime, интеграция `eraseAccount` в защищённый flow, Web Locks/BroadcastChannel-подсказки,
доменные адаптеры.
