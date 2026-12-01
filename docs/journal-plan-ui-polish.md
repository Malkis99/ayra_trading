# J2.3-UI — Plan Tab Polish & Layout Cleanup

## Область изменений

База: `origin/main` — `533fb5a6a49aa158fcda0742e6d63890281f3a3a`, включая merged PR #248 и #249.
Только представление Journal → Plan, без изменения сохранённых пользовательских данных.

- `PlanBackupTools.tsx`: единая панель экспорта/импорта, иконки, кнопка открытия нативного файлового диалога, видимое полное имя файла с переносом, разделённый предпросмотр и подтверждение. Скрытый input не дублирует видимую кнопку в дереве доступности.
- `PlanFactsCard.tsx`: заголовок, период/timezone/account scope, четыре компактные ячейки, раскрытие фактов по дням, отдельное раскрытие методологии. Источники и версии оформлены парами. Неизвестность исторического риска остаётся в деталях дня.
- `PlanProgress.tsx`: новый вариант `plan` только для Plan. Dashboard/Profile используют прежний вариант по умолчанию; общий расчёт не изменён.
- `TradingPlanTab.tsx` / локальные CSS: единый вертикальный ритм, порядок toolbar → backup → quick actions → facts → форма. На узком экране метрики перестраиваются в две колонки, факты дня — в одну; имя файла переносится, кнопки выбора/экспорта не меньше 44 px.
- RU/EN: подпись отсутствующего файла и название раздела методологии.

Обработчики экспорта, проверки файла, Web Locks, additive restore, conflict handling, drafts, факты, финансовые формулы, cloud sync и награды сохранены. SQL, Supabase, Auth, production-флаги и глобальная навигация не затрагивались. Новых зависимостей нет.

## Проверка вручную

1. Открыть `/journal?tab=plan`, переключить день/неделю, проверить порядок блоков.
2. Раскрыть резервную копию с клавиатуры, открыть выбор файла клавишей Enter. Проверить длинное имя и предпросмотр; неверный JSON должен дать ошибку без изменения планов.
3. Раскрыть факты по дням, затем источники и методологию. Сверить значения с прежним представлением, включая `0`, `—`, неизвестность и исходные версии.
4. Повторить RU/EN на 360/390/768/1024/1440 px. Проверить фокус, переносы и отсутствие горизонтального overflow страницы.

Все скриншоты ниже — реальный Chromium и синтетические локальные записи, не production-данные. «До» снято с указанного main до правок, «после» — с локальной production-сборки этой ветки. Рамки фокуса демонстрируют управление раскрытием с клавиатуры.

## До / после — резервная копия

| Экран | До | После |
| --- | --- | --- |
| RU 1440 | ![RU desktop до](screenshots/journal-plan-ui/before/ru-1440-backup.png) | ![RU desktop после](screenshots/journal-plan-ui/after/ru-1440-backup.png) |
| EN 1440 | ![EN desktop до](screenshots/journal-plan-ui/before/en-1440-backup.png) | ![EN desktop после](screenshots/journal-plan-ui/after/en-1440-backup.png) |
| RU 390 | ![RU mobile до](screenshots/journal-plan-ui/before/ru-390-backup.png) | ![RU mobile после](screenshots/journal-plan-ui/after/ru-390-backup.png) |
| EN 390 | ![EN mobile до](screenshots/journal-plan-ui/before/en-390-backup.png) | ![EN mobile после](screenshots/journal-plan-ui/after/en-390-backup.png) |

## До / после — факты плана

| Экран | До | После |
| --- | --- | --- |
| RU 1440 | ![RU desktop до](screenshots/journal-plan-ui/before/ru-1440-facts.png) | ![RU desktop после](screenshots/journal-plan-ui/after/ru-1440-facts.png) |
| EN 1440 | ![EN desktop до](screenshots/journal-plan-ui/before/en-1440-facts.png) | ![EN desktop после](screenshots/journal-plan-ui/after/en-1440-facts.png) |
| RU 390 | ![RU mobile до](screenshots/journal-plan-ui/before/ru-390-facts.png) | ![RU mobile после](screenshots/journal-plan-ui/after/ru-390-facts.png) |
| EN 390 | ![EN mobile до](screenshots/journal-plan-ui/before/en-390-facts.png) | ![EN mobile после](screenshots/journal-plan-ui/after/en-390-facts.png) |

## Проверки и ограничения

- TypeScript: `npx tsc --noEmit` — PASS.
- ESLint: `npm run lint` — PASS с существующими предупреждениями других компонентов; новых предупреждений этих компонентов нет.
- Production build: `next build` в изолированном mock-auth окружении, каталог `.next-plan-ui` — PASS. Подключение к production/Supabase исключено.
- Unit: **36 PASS** — `PlanFactsCard` (3), `plan-facts` (13), `plan-backup` (5), словари/игровой контракт `game` (15). Проверены сохранность входного объекта, нули, неизвестность, версии и пустой период.
- Chromium: **33 PASS** — `journal-daily-plan` (9), `journal-plan-integrity` (13), новая RU/EN-матрица `journal-plan-ui` (10) и отдельный клавиатурный сценарий (1). Последний после явного ожидания enabled/focus проверяет Enter → нативный file chooser → неверный JSON → ошибка без записи.
- Responsive: RU/EN × 360/390/768/1024/1440, клавиатурное раскрытие дня/источников, длинное имя файла, отсутствие горизонтального переполнения.
- Сохранены проверки reload, быстрого перехода дат, копирования, отказа записи/retry, timezone, Web Locks/конфликтов двух вкладок, durable draft recovery, additive restore и неизменности сделок/наград.

Полный GitHub CI запускается один раз на финальном HEAD при создании Draft PR; его итог не подменяется локальными результатами. Согласно экономному протоколу после подтверждения запуска дальнейший polling не выполняется.
Production не используется для тестов. Визуальная проверка ограничена локальным Chromium и указанными ширинами; отдельного Safari/Firefox прогона нет.

## Исправление CI после первого ревью

В run [46701365109](https://github.com/Malkis99/ayra_trading/actions/runs/46701365109) check, mock-auth и три PostgreSQL job прошли; fake-Supabase дал 368 PASS / 1 FAIL. Лог подтверждает strict mode violation у глобального `getByText("Не удалось обновить данные")`: он совпал с общим статусом календарных фактов Economy и со статусом независимой карточки `monetary-yields`.

На неизменённом HEAD `a7c5b70690451fb92b067989e244d981af661531` выполнен локальный запуск исходного сценария 390 px. В нём проявилась вторая часть того же дефекта: общий `getByRole("button", {name: "Повторить"})` нашёл и общий Retry, и Retry yields. Завершение независимого запроса определяло, на каком из двух глобальных локаторов возникал strict mode violation. Это дефект тестового адресования, а не основание менять Market.

Сравнение с актуальным main `533fb5a6a49aa158fcda0742e6d63890281f3a3a`: нет различий в `e2e-supabase/market-economy.spec.ts`, `components/market`, `lib/market` и `app/market`. Blob теста в обеих версиях — `4cf49fa2a2f8f2aba1080b41701aa6cacd0ae5a5`. Неоднозначность существовала в main до UI-изменений Plan; отдельная пересборка main не выполнялась.

Изменён только тест:

- Статус выбран семантически внутри `market-economy`: `role=status`, содержащий собственную кнопку Retry. И текст ошибки, и нажатие ограничены этим статусом. `.first()` не используется, strict mode сохранён.
- В тесте yields получает контролируемый 503, чтобы соседняя ошибка была всегда и регрессия не зависела от реального Treasury. Проверяется её сохранение после успешного Retry календарных фактов.
- Ошибка чтения `market_events` вызывается обновлением смонтированного компонента через поддерживаемое событие focus. Reload сбросил бы модульный cache и не доказывал сохранность прежних фактов.
- Во время ошибки видимы GDP, предыдущее GDP, NFP и Initial Claims; нет отметки «Подтверждено». После scoped Retry проверяются успешный сетевой ответ, все три исходные записи в нём, исчезновение общего статуса ошибки, возврат отметки «Подтверждено» и все прежние значения.
- Целевой RU 390 / EN 1440 набор: **2 PASS**. Оба сценария также прошли в полном fake-Supabase наборе.

Полный локальный fake-Supabase прогон выполнен один раз: **367 PASS / 2 FAIL**, 41,5 минуты. Падения вне исправленного spec:

- `e2e-supabase/market-focus-catalog.spec.ts:73`: `account library and V3 export stay isolated through A → B → Guest → A` — общий таймаут теста 30 секунд. В trace последнее действие — клик вкладки «Вход» после перехода `/login`; при завершении также зафиксирована ошибка закрытого API request context.
- `e2e-supabase/market-focus-notifications.spec.ts:23`: `A → B → Guest → A preserves isolated opt-ins` — общий таймаут 30 секунд. Сохранён error-context; при экспорте trace дополнительно возникла ошибка неполного ZIP, поэтому полную трассу этого сценария не заявляем.

Оба spec и их auth/onboarding helpers совпадают с main. В исходном GitHub run на `a7c5b70` эти два сценария прошли за **28,2** и **26,5 секунды** соответственно. Это не доказывает причину локальных таймаутов и не является исправлением Market Focus. Приложение, assertions, timeout и retries этих тестов не меняются.

Единственный отдельный диагностический запуск этих двух сценариев также дал **2 FAIL** по общему таймауту 30 секунд. Это повторяемое локальное наблюдение; flaky-классификация и заявление об исправлении не делаются. Полный локальный набор не повторялся. Итог нового GitHub CI должен быть проверен отдельно: полностью зелёная готовность не подтверждается локальными результатами.

TypeScript и ESLint изменённого spec — PASS. Сборка приложения для fake-Supabase заново выполнена перед воспроизведением; последующие запуски использовали её повторно, поскольку менялись только E2E и этот отчёт.

Market production-код, Plan UI, timeout/retry и финансовые формулы не изменены этим исправлением. SQL/production не использовались.
