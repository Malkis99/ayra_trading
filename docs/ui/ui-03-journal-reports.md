# UI-03 — Journal и Reports: компактная верхняя зона

База: `0934d2b6e5c89c8b772cecd648b91dade0b20b9c` (main после #292). Ветка: `codex/ui-03-journal-reports-toolbar`. Scope: AYRA-UI-004 / AYRA-UI-007, VN-007 / VN-020 по [стандарту UI-00](ayra-ui-standard.md).

## Что изменено

- Убрано дублирующее описание Journal. Import / Export / Add Trade используют существующие Button и единую геометрию: три текстовых действия на мобильном, иконки 16 px на desktop; Add Trade остаётся primary. На планшете заголовок расположен над действиями, поэтому sidebar не сжимает их в конфликтующую строку. Условный InitialSyncButton сохранён.
- В Reports постоянно видны период, счёт, сброс, единица результата и экспорт. Семь второстепенных фильтров доступны в общей панели «Фильтры / Filters». Панель раскрывается в потоке документа и прокручивается вместе с ним, не закрывает вкладки overlay. Выбранные ограничения остаются видимыми после закрытия панели; точка на кнопке отмечает активные второстепенные фильтры.
- Произвольные даты остаются рядом с выбранным периодом. Существующие multi-select счетов, Escape, закрытие снаружи, восстановление фокуса, CSV и состояния disabled сохранены. Общий chevron ReportsUI прежний; отступы, радиус и фиолетовый focus 2 px согласованы со стандартом, без glow. Мобильные действия имеют высоту не менее44 px.

## Защищённые границы

Формулы, финансовые проекции, данные, период по умолчанию, обработчики фильтрации/сброса, Auth, Storage и Supabase не изменены. AST-сравнение JSX event handlers с main: **59/59 Journal и27/27 Reports идентичны**. Открытие/закрытие ReportDisclosure сохраняет исправление прежнего renderer crash при закрытии native details. После CI-ревью добавлено только позиционирование Account popup существующим placement helper; Escape, outside-close и multi-select прежние.

**VN-018 / AYRA-UI-008 перенесён к UI-07:** существующее предупреждение финансовой неполноты, валютная несопоставимость и coverage сохранены полностью. VN-019/021, Backtest, Accounts presentation, Plan и Profile не входят в этот PR. BL-01 остаётся отдельным треком. UI-04–UI-08, #290 / SYNC-02 и Production не затронуты.

## Измеряемый результат

Одинаковые синтетические записи, язык, viewport и неполнота5/6; измерение Y кнопки первого KPI от верхней границы страницы без прокрутки:

| Chromium | До | После | Выше на |
|---|---:|---:|---:|
| RU390×844 |785.89px|522.89px|263px|
| EN390×844 |689.89px|522.89px|167px|
| RU/EN1440×900 |457.30px|387.30px|70px|

Это геометрия конкретной фикстуры, не универсальная гарантия высоты: предупреждения, активные ограничения и пользовательские даты по-прежнему занимают необходимое место.

## Реальные снимки

| Сценарий | До | После |
|---|---|---|
|Chromium RU390×844|[До](../screenshots/ui-03-journal-reports/chromium-ru-390-844-before.png)|[После](../screenshots/ui-03-journal-reports/chromium-ru-390-844-after.png)|
|Chromium EN390×844|[До](../screenshots/ui-03-journal-reports/chromium-en-390-844-before.png)|[После](../screenshots/ui-03-journal-reports/chromium-en-390-844-after.png)|
|Chromium RU1440×900|[До](../screenshots/ui-03-journal-reports/chromium-ru-1440-900-before.png)|[После](../screenshots/ui-03-journal-reports/chromium-ru-1440-900-after.png)|
|Chromium EN1440×900|[До](../screenshots/ui-03-journal-reports/chromium-en-1440-900-before.png)|[После](../screenshots/ui-03-journal-reports/chromium-en-1440-900-after.png)|
|WebKit RU390×520, фильтры|[До](../screenshots/ui-03-journal-reports/webkit-ru-390-520-filters-before.png)|[После](../screenshots/ui-03-journal-reports/webkit-ru-390-520-filters-after.png)|
|WebKit EN390×520, фильтры|[До](../screenshots/ui-03-journal-reports/webkit-en-390-520-filters-before.png)|[После](../screenshots/ui-03-journal-reports/webkit-en-390-520-filters-after.png)|

Снимки «до» сделаны на локальной сборке UI-02: runtime-исходники Journal/Reports сверены с базовым main0934d2b, различий нет. «После» — production build этой ветки. Только синтетические Guest-данные; внешние источники заблокированы. Двенадцать выбранных снимков просмотрены визуально; отдельно просмотрены стресс-состояния320/768px, длинные имена счетов и шапки всех семи вкладок Journal RU/EN. Архив дополнительных снимков/измерений/traces: `ui-03-2026-12-11` вне репозитория.

## Локальные проверки

- TypeScript, ESLint, production build — PASS. У ESLint остаются прежние предупреждения в login/DeviceDataCard/AttachmentManager/LightboxViewer/NoteModal; эти файлы не менялись.
-76 unit: `lib/journal/reports.test.ts`, `lib/game.test.ts`, `ReportsTab.test.tsx`, `ReportsUI.test.tsx` — PASS. Включены новые RU/EN регрессии раскрытия панели, активного ограничения и сброса.
-44 новых Playwright-сценария: RU/EN, Chromium и WebKit;320/360/375/390/414/430×844,768/1024/1440×900,390×520. Проверяются отсутствие пересечений действий, высота кнопок, начало KPI, доступность всех семи фильтров прокруткой и клавиатурой, Escape / outside close, восемь разделов, активные ограничения, реальный CSV, валютное предупреждение и неизменность записей.
-32 существующих Chromium E2E: Reports advanced, Account lifecycle, timezone/DST и Journal cleanup — PASS. Включены1/4/12/20 сделок, смешанные валюты, пустые разделы, Backtest Notes, восстановление после reload, собственная прокрутка и управление фильтрами.
- В существующих E2E добавлено открытие панели перед выбором перемещённых фильтров. CSS assertions focus/disabled ожидают конкретное состояние через `toHaveCSS`, а не снимают computed style до обновления кадра. Старое ожидание focus1px заменено на утверждённый стандарт2px; равенство Account/Period и отсутствие box-shadow сохранены. Таймауты/retries/assertions не ослаблялись. Новый WebKit-сценарий явно фокусирует select перед Escape, как при клавиатурном вводе.

Полный GitHub CI запускается после push Draft PR; локальные проверки не являются GitHub CI. По AGENTS.md после подтверждения старта workflow передаётся URL / PENDING без постоянного polling. Независимое ревью и merge — владельцем.

## Ограничения

- Не заявляется глобальный UI PASS. Недостатки других разделов реестра не закрыты.
- Экстремальные R-значения в узких KPI могут переноситься по цифрам; это существующая компоновка самих карточек, вне верхней зоны UI-03. Числа не сокращались и не пересчитывались.
- Native меню select, реальная экранная клавиатура iPhone и VoiceOver физически не проверялись. Проверены локальные Chromium/WebKit, семантика и keyboard focus; это не физический Safari/iPhone.
- Production / настоящие аккаунты / облачные пользовательские записи не использовались. Изоляция владельца не рефакторилась; существующие unit Account A/B/Guest и локальные lifecycle E2E сохранены. Полные authenticated suites выполняет обязательный CI.

## Повторное ревью CI

Сбой первого CI на388e526, исправление Navigation и сравнительное исследование Today Panel: [отчёт повторного ревью](ui-03-ci-review.md). Первоначальные76 unit /76 E2E выше относятся к первой публикации; correction проверен84 unit,71 Chromium E2E и34 WebKit E2E, включая полную Navigation RU/EN.
