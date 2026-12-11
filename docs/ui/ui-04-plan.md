# UI-04 — Plan: дата, действия и компактность

База: `09f47890a98bdff7f16b0435485e07d68ce2fc6e` (актуальный origin/main после #293, проверен повторным fetch). Ветка `codex/ui-04-plan-presentation`. Только presentation Plan; требуется независимое ревью, merge владельцем.

## Что изменено

- **AYRA-UI-005:** предыдущий день / дата / следующий день на одной линии, высота 44 px. Сегодня и меню действий — в той же строке на desktop, в отдельной короткой строке на mobile. Общие Button, DateTimePicker, Segmented, AYRA tokens; без нового glow.
- **Plan-часть AYRA-UI-006:** день, диапазон недели, даты фактов и backup preview локализованы RU/EN через строгие civil-date значения. UTC — только carrier форматирования; day-key и timezone расчётов не изменяются. Канонические ISO-ключи остаются в URL, файле и раскрывающихся источниках. Остальные страницы относятся к последующим UI-этапам.
- **VN-013:** Copy, существующее действие переноса лимита Prop и backup/restore находятся в общем меню. Повторно используется безопасный ReportDisclosure, не interactive native-details controller. Опциональная минимальная ширина popup 360 px ограничена viewport; Reports сохраняет прежний default 220 px. Длинный preview прокручивается внутри панели. Escape, закрытие снаружи, возврат фокуса из Copy подтверждены.
- **VN-014/015:** редактор расположен выше подробных фактов. «Текущий план» сохраняет открытия, общий scope, Unknown, превышение и предупреждение о Prop Rules; повторные лимиты/чек-лист раскрываются отдельно. Исторические факты, provenance, revisions, coverage, методология и значения сохранены без пересчёта.
- **VN-016:** короткие empty states направления/уровней/событий; убраны повторение Add, центрированный italic и лишний вертикальный padding. **VN-017 KEEP** — важное ограничение риска остаётся видимым.
- Недельные поля получили связанные labels, цели и удаление — RU/EN aria-label; область удаления цели 44 px.
- Выбранный день отражается в текущем URL после успешной навигации и восстанавливается reload. Нет нового storage, push history, записей плана либо смены схемы. Инициализация deep link не заменяется сегодняшним днём.

## Подтверждённая timezone-проблема календаря

До исправления при device Tokyo, profile New York, `2026-03-08T03:30Z`: внешнее «Сегодня» выбирало **7 марта**, внутреннее «Сегодня» DateTimePicker — **8 марта**. Получен RED trace `ui-04-2026-12-11/timezone-red` вне репозитория. В этот момент общий календарь был неизменён относительно main.

DateTimePicker теперь принимает опциональный civil `todayDate` **только для mode=date**; Plan передаёт тот же день профиля, который использует существующий внешний обработчик. Значение дня не переводится через полночь устройства. Без prop и в datetime остаётся прежнее поведение; отдельный unit сохраняет actual Now instant/seconds provenance. Семантика открытия/закрытия сделок и финансовые формулы не менялись. Это не исправление REG-TODAY-MIDNIGHT-01.

## Проверки

- TypeScript: PASS.
- ESLint: PASS; прежние warnings login/DeviceDataCard/AttachmentManager/LightboxViewer/NoteModal вне scope сохранены.
- Production build: PASS, локальный fake-Supabase, 128 страниц. Production/флаги deployment не изменялись.
- Unit: **97 PASS / 12 файлов** — formatter, PlanToolbar, PlanFactsCard, общие forms/ReportsUI, Plan facts/workspace/persistence/backup и RU/EN scanner game.
- Chromium: **86/86 PASS**, 7 suites (новая навигация, Plan UI/integrity/daily plan, Journal cleanup, timezone, полная Reports Navigation RU/EN). WebKit: **35/35 PASS** (новая матрица, Copy/cancel, Plan UI/backup). Финальная локальная сборка; retries=0.
- CI запускается на опубликованном HEAD; ссылка и статус — в описании PR. По AGENTS.md после подтверждения запуска ожидание/polling не выполняются. Локальные проверки не являются GitHub CI.

Матрица нового `journal-plan-navigation.spec.ts` для **обоих** движков и языков: 320/360/375/390/414/430×844; 768/1024/1440×900; 390×520. Проверки точной высоты и baseline controls, отсутствия перекрытия, calendar month/year, настоящего keyboard focus, доступности Done в низком окне, Escape/возврата фокуса, меню, недельного перехода через Новый год, URL/reload и неизменности journal JSON при просмотре.

Timezone/DST: Tbilisi на следующем дне, New York до/после весеннего DST при device Tokyo. Unit дополнительно проверяет февраль/leap day, осенний DST и отображение civil дат в нескольких device zones. Существующие Plan E2E сохраняют проверки rapid flush, failed write/retry, двух вкладок/conflict, durable draft, backup additions/tombstones/no rewards, Copy-only-fields, Review, checklist, tomorrow и timezone. Таймауты/retries/assertions безопасности не ослаблены.

Первый локальный прогон выявил неверные тестовые focus targets: нефокусируемый grid в WebKit и summary до появления popup. Теперь проверяются реальные roving-day button и видимый/focused summary. Один соседний прогон был прерван локальной пересборкой сервера и не считается результатом приложения; итоговый прогон выполняется на готовой сборке.

## Визуальные доказательства

Только синтетические локальные записи. Before снят с локальной сборки `388e526`: `git diff 388e526 09f4789 -- <Plan files/DateTimePicker>` пуст — проверенные Plan-компоненты совпадают с базой. After — новая production-сборка этой ветки. Даты/fixtures одинаковы внутри каждой пары.

| Сценарий | До | После |
|---|---|---|
| RU day 390 | [до](../screenshots/ui-04-plan/ru-390-day-before.png) | [после](../screenshots/ui-04-plan/ru-390-day-after.png) |
| RU day 1440 | [до](../screenshots/ui-04-plan/ru-1440-day-before.png) | [после](../screenshots/ui-04-plan/ru-1440-day-after.png) |
| EN week 390 | [до](../screenshots/ui-04-plan/en-390-week-before.png) | [после](../screenshots/ui-04-plan/en-390-week-after.png) |
| EN week 1440 | [до](../screenshots/ui-04-plan/en-1440-week-before.png) | [после](../screenshots/ui-04-plan/en-1440-week-after.png) |

Дополнительно: [меню RU390](../screenshots/ui-04-plan/chromium-ru-390-844-actions-after.png), [backup/длинное имя](../screenshots/ui-04-plan/ru-390-backup-after.png), [исторические факты/источники EN1440](../screenshots/ui-04-plan/en-1440-facts-after.png), [WebKit RU390×520](../screenshots/ui-04-plan/webkit-ru-390-520-calendar-after.png), [WebKit EN390×844](../screenshots/ui-04-plan/webkit-en-390-844-calendar-after.png).

Выбранные снимки открыты и визуально рассмотрены: выравнивание controls, читаемость диапазона, компактность пустых карточек, предсказуемое меню. В низком окне календарь имеет внутреннюю прокрутку; нижняя Done доступна с клавиатуры. Дополнительно просмотрены 320/768/1024, дневной/недельный редактор, Review. Полный архив локальных trace/логов/снимков — `ui-04-2026-12-11` вне основного репозитория.

## Границы и ограничения

- Не менялись handlers сохранения/копирования, Plan queues, финансовые функции/лимиты, Evidence 1.1, Auth, Storage, Supabase, экономика, SYNC-02/#290 и Production.
- REG-TODAY-MIDNIGHT-01 и REG-PROFILE-SCROLL-01 остаются [отдельными задачами](known-regressions.md), не объявлены исправленными. Сами их E2E в UI-04 не переписываются.
- Нет физического iPhone/Safari: WebKit — автоматизированный desktop engine с указанными viewport; поведение системной экранной клавиатуры на устройстве не сертифицировано.
- Недельный выбор использует прежние стрелки/«Эта неделя»; отдельный week picker и новый механизм сохранения weekly-mode не вводились.
- Справка собрана в [FAQ backlog](FAQ_MIGRATION_BACKLOG.md#ui-04--сокращения-в-plan-ruen); Help Center не активирован. Нет полного глобального UI PASS; последующие UI-этапы и BL-01 остаются отдельными.
