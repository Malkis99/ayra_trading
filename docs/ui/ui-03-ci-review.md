# UI-03 / PR #293 — исправления после независимого CI-ревью

База: `0934d2b6e5c89c8b772cecd648b91dade0b20b9c`. Проверенный исходный HEAD: `388e526d47838b48e6cf82e055faaa802241cb84`. Изменения остаются в том же Draft PR; финансовые формулы, Auth, Storage, Supabase, #290 и Production не менялись.

## 1. Reports focus — подтверждённый дефект теста

В [CI48801094465](https://github.com/Malkis99/ayra_trading/actions/runs/48801094465), job150039008541, все10 Reports Navigation завершаются на строке150: ожидание1px, реальный утверждённый focus2px. Поиск по всем Reports E2E нашёл единственное оставшееся старое ожидание именно здесь.

Исправлено на точное `await expect(trigger).toHaveCSS("outline-width", "2px")`. CSS не возвращён к1px. Проверки selected paint, геометрии, всех восьми секций, реального контента/empty states, keyboard, hover, multi-select, outside-click и Escape не удалены и не ослаблены.

## 2. Account popup — следующая подтверждённая регрессия UI-03

После прохождения focus assertion полная Navigation выявила перекрытие: нижнее абсолютное меню счетов пересекало компактную строку Reports. При попытке одного клика по Process Playwright фиксировал `fieldset ... intercepts pointer events`. Это реальный дефект размещения, а не основание менять целевую вкладку/force-click/таймаут теста.

На неизменённом main те же Navigation RU390 и EN1440 прошли в том же Linux-контейнере. В исходном UI-03 подтверждён перехват; после correction оба сценария и все остальные геометрии проходят без изменения поведения теста.

Исправление: переиспользован существующий `usePlacement` из общего Popover. Добавлен необязательный выбор стороны above только для Account popup; прежняя auto-ветка остальных потребителей сохранена. При достаточном месте меню находится над контролом с запасом для фиксированной шапки; при недостатке места используется существующая автоматическая ветка. Размещение обновляется на scroll/resize. Ограничение высоты и прокрутка находятся в fixed-wrapper, поэтому нет сдвига toolbar, перекрытия нижних tabs в проверенных состояниях или скачка при outside-click. DOM меню остаётся внутри Account disclosure, без portal и без native details. События открытия/закрытия, multi-select, подпись fieldset и фильтрация не менялись.

Три unit проверяют сохранение default auto, above с границами viewport/шапки и scroll, fallback при нехватке места сверху. Общие popup вне Reports не переводились в новый режим.

## 3. Today Panel — что доказано и что остаётся неизвестным

Из CI скачан `playwright-results-mock-auth-2`. Первые неудачные попытки RU390/RU1440/EN390 имеют error-context с отсоединением checkbox, новой датой30 ноября и корректным empty state без чек-листа. Конфигурация CI сохраняет trace на первом retry: имеющиеся trace.zip относятся к успешным повторным попыткам, **не к первоначальному сбою**. Поэтому нельзя назвать конкретное событие, вызвавшее первый повторный рендер в CI.

Сравнение выполнено на main0934d2b и исходном приложении388e526 в одном `mcr.microsoft.com/playwright:v1.63.0-noble` (image `sha256:eff16c30e6f3f4af0a03fa4b706120d5e9b0891c344a27d64559aff5900a4a27`), одном dependency install из package-lock, одинаковом `CI=true AYRA_E2E_AUTH_MOCK=1`, синтетических данных и Chromium. Копии исходников read-only; сборки/серверы внутри изолированного контейнера. Исходный Today E2E не менялся, retries0:

| Проверка | main | candidate |
|---|---:|---:|
|Исходные4 сценария RU/EN390/1440, по2 прогона|8 PASS|8 PASS на исходном388e526|
|Контролируемый возврат focus после полуночи|4 PASS|4 PASS на исходном388e526|
|Штатный минутный таймер с virtual clock / fastForward91s через полночь|4 PASS|4 PASS после UI-only correction|

В двух причинных probes отдельно сохранён handle старого checkbox. После смены дня handle отсоединён, Today показывает30 ноября, checkbox отсутствуют, массив сохранённых планов полностью по JSON-структуре не изменён: вчерашний план не перезаписан, новый не создан. Sleep, увеличение таймаутов, retries и изменения application state контрактов не использовались. Диагностические сценарии находятся только во внешнем архиве, не заменяют исходный E2E.

Механизм подтверждается исходниками, идентичными main: `GameContext` проверяет календарный день раз в60 секунд и при window focus/visibility; обновление context вызывает рендер `DashboardTab`, который выбирает plan по новому day-key. `TodayPanel` закономерно удаляет вчерашние checkbox. Его отдельный guard также отказывается сохранять вчерашний план после полуночи; unit это проверяет.

**Вывод:** исходный E2E имеет гонку предпосылки «после перевода часов старый checkbox ещё существует к моменту browser click». Общая причина недетерминированности доказана на baseline; самопроизвольный CI-сбой не воспроизведён в8+8 исходных запусках, а точный триггер именно той первой попытки не установлен. Это не заявление, что flaky исправлен или что найдена новая ошибка сохранения данных. Today Panel, GameContext, Dashboard и `journal-today-panel.spec.ts` в этом correction не изменены. Отдельная задача: [REG-TODAY-MIDNIGHT-01](known-regressions.md#reg-today-midnight-01--today-panel-e2e-на-границе-суток).

## 4. Финальная локальная валидация

- TypeScript, ESLint и production build — PASS. Прежние lint warnings вне diff сохранены.
-84 unit — PASS: Reports/словарь, ReportsTab, ReportsUI, TodayPanel и placement.
-71 Chromium E2E в Linux mock-auth — PASS, retries0: все Reports файлы, T6b, Today Panel и Journal cleanup. Включена полная10-сценарная Navigation RU/EN360/390/768/1024/1440.
-34 WebKit E2E в том же image — PASS, retries0: Account, полная Navigation и toolbar (включая320–1440 и390×520). Независимые contexts, output directories и screenshot folders.
- T6b дополнительно PASS на main в том же mock-auth image. Предварительный запуск этого mock-auth сценария на локальной fake-Supabase сборке закончился DOM-detach; не объявляется исправленным. Финальные результаты выше получены на соответствующем ему окружении CI.
- Четыре дополнительных runtime-проверки низкого Account menu: RU/EN, Chromium/WebKit390×520; дождались двух реальных checkbox, прошли их фокусом и проверили доступную геометрию. Шесть опубликованных новых снимков просмотрены визуально.

Полный GitHub CI запускается на новом точном HEAD после push; локальные результаты не выдаются за GitHub PASS. По AGENTS.md после подтверждения старта workflow — URL/статус и остановка, без polling. История первого красного запуска сохранена.

## 5. Снимки после исправления Account popup

Это новые снимки correction; исходные before/after верхней зоны остаются в [отчёте UI-03](ui-03-journal-reports.md).

|Состояние|Снимок|
|---|---|
|Chromium RU390×1000, Account + Symbols|[Открыть](../screenshots/ui-03-journal-reports/account-fix-chromium-ru-390-1000.png)|
|Chromium EN1440×1000, Account + Symbols|[Открыть](../screenshots/ui-03-journal-reports/account-fix-chromium-en-1440-1000.png)|
|Chromium RU390×520|[Открыть](../screenshots/ui-03-journal-reports/account-fix-chromium-ru-390-520.png)|
|Chromium EN390×520|[Открыть](../screenshots/ui-03-journal-reports/account-fix-chromium-en-390-520.png)|
|WebKit RU390×520|[Открыть](../screenshots/ui-03-journal-reports/account-fix-webkit-ru-390-520.png)|
|WebKit EN390×520|[Открыть](../screenshots/ui-03-journal-reports/account-fix-webkit-en-390-520.png)|

Внешний архив `ui-03-2026-12-11`: исходные CI error-context/retry traces, `today-original-comparison.json`, `today-probe-comparison.json`, `today-timer-comparison.json`, `navigation-baseline.json`, `review-all-related.json`, `review-webkit.json`, build/server logs и screenshot geometry. Большие traces и диагностические скрипты не включены в репозиторий. Ни Production, ни реальные пользовательские записи не использовались.
