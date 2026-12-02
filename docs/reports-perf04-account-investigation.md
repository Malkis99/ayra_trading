# Reports P1: Account picker и интеграция PERF-04

## База и сохранность работы

Ветка Reports объединена с main `eb975a5fdb15f5b49adca0b30202787e36931cbf` обычным merge-коммитом `950797da2a142e76ce59d27a823f3a867ffa872d`, без переписывания истории. Предыдущий HEAD Reports `500d7114cb4a6f42083ab7b00b6a446d1c0034b5` сохранён локальной резервной веткой. Конфликтов не было.

В `app/journal/page.tsx` сохранены `useLazyModal("AddTradeModal", ...)` из PERF-04 и динамический импорт Reports. Auth/profile-read PERF-04 не изменены этим исправлением.

## Доказанная причина воспроизводимого падения

Первые 24 цикла в каждом браузере не воспроизводили сбой. Расширение проверки на пустой список счетов выявило устойчивое падение: открыть меню, нажать «Все», затем статический текст внутри меню. Фокус переходит с кнопки на внешний focusable-контейнер; обработчик `onBlur` синхронно закрывает native `details` во время переноса фокуса. Chromium renderer завершает работу с `EXCEPTION_BREAKPOINT`. Это page crash, а не исключение React или ошибка загрузки чанка.

Минимальный HTML без React/Auth воспроизводит тот же сбой в Chromium 153 и установленной Opera 141 (движок 158). Проверены три варианта: видимый legend, скрытый legend, группа без fieldset — все падают при таком закрытии. Без обработчика закрытия и без внешнего focusable-контейнера контрольные варианты проходят. Следовательно, сам legend не является причиной падения. Перенос закрытия на `focusin` недостаточен: Chromium всё ещё падает. Контрольный вариант с button/div disclosure проходит в обоих браузерах.

Это установленная причина воспроизведённого сбоя, согласующаяся с последовательностью владельца. Без оригинального crash dump нельзя доказать идентичность внутреннего стека исторического падения Opera. Номер внутреннего дефекта Chromium не установлен.

## Изменение

- Интерактивные Account/More используют button/div disclosure вместо native `details`; `aria-expanded`, `aria-controls`, Enter/Space, Escape с возвратом фокуса, закрытие вне меню и при уходе фокуса сохранены.
- Методология и пояснение Backtests сохраняют native disclosure, без опасного закрытия в обработчике переноса фокуса.
- Legend «Счёт» остаётся доступным названием fieldset, но скрыт визуально через `sr-only`. Пустой список счетов получает отдельный RU/EN текст. «Все» снимает только account filter.
- Сохранены общие стили контролов, спокойный фиолетовый keyboard focus, multi-select и все восемь вкладок Reports.
- Финансовые формулы, Auth-контракты, cloud sync, Plan, награды, SQL/RLS и production-флаги не изменяются.

## Регрессии

`e2e/journal-reports-account.spec.ts` проверяет естественные browser events, включая точный статический клик, вызвавший падение до исправления. По 48 циклов на браузер: RU 390 / EN 1440, Guest со счетами, reload, пустые счета. Диагностика проверяет отсутствие pageerror, crash, console error и ошибок статических чанков. Без увеличения timeout/retries.

`journal-reports-navigation.spec.ts` проверяет все восемь вкладок и их содержимое/активный цвет в RU/EN на 360/390/768/1024/1440, заполненную/пустую выборку и Backtest Notes без live-сделок. Проверяются outside click, focus и отсутствие перехвата кликов.

Fake-Supabase Reports проверяет два независимых устройства, reload, offline/reconnect, 3 цикла Account и неизменность сохранённых торговых записей. Отдельный authenticated Account-тест выполняет ещё 18 циклов (первый вход, reload и возврат из Trades), чтобы не объединять stress и двухустройственный сценарий в один 30-секундный тест. Отдельные PERF-04/Auth тесты проверяют profile reads, поздние ответы, две вкладки, независимое устройство и A → B → Guest → A. Все данные синтетические; production не используется.

Скриншоты: `screenshots/journal-reports/perf04-account/`; исходные визуальные before-снимки: `screenshots/journal-reports/navigation-p1/before/`. Результаты итоговых прогонов фиксируются в описании PR после завершения.

## Итог локальных проверок

- TypeScript и ESLint: PASS (прежние warnings вне Reports сохранены).
- Production build: PASS в обоих локальных E2E harness (mock-auth и fake-Supabase).
- Unit проекта (app/components/lib): 220 файлов, 2126 PASS / 1 прежний SKIP. Целевые Reports/Profile: 63/63 PASS.
- Chromium: 39/39 Reports/Journal/lazy editor/CRUD/export E2E PASS.
- Opera 141: 14/14 Reports navigation/Account/lazy editor E2E PASS.
- Fake-Supabase Chromium: 12/12 Auth/Profile/Dashboard интеграционных сценариев PASS; двухустройственный Reports и отдельный authenticated Account также PASS (2/2).
- Fake-Supabase Opera: двухустройственный Reports и authenticated Account PASS (2/2).
- Итог Account: на каждом движке 48 Guest/restored/empty циклов + 18 authenticated stress + 3 двухустройственных/reload цикла. JS exceptions, crashes и ошибки чанков не обнаружены.
- В fake-Supabase точно классифицированы существующие HTTP 503 /api/game/day/status и HTTP 404 /rest/v1/notifications: отсутствуют соответствующие локальные producers. Эти transport-ответы приложены к диагностике отдельно; остальные console errors остаются failures. В mock-auth все console errors должны отсутствовать.

Расширенный двухустройственный тест первоначально превысил прежний 30-секундный бюджет при 18 дополнительных UI-циклах; stress выделен в самостоятельный сценарий, проверки данных/двух устройств сохранены. Таймауты и retries не менялись.

Production не использован. Полный GitHub CI и Vercel Preview проверяются отдельно на опубликованном финальном SHA; локальные PASS не подменяют удалённый результат.

## Финальная интеграция PERF-05

Main подтверждён повторным fetch: ccda0edbd7b995256411843e28ddad901d3a60f7. Включён обычным merge 562b0ff5712483087ad90f66109c6c9c8b95013d, без конфликтов и переписывания Reports history. Локальная резервная ссылка: codex/backup-reports-before-perf05-be25dc9.

Reports продолжает использовать IANA id профиля для дат и общий timeZoneLabel для подписи. Новая e2e/journal-reports-timezone.spec.ts проверяет RU 390 / EN 1440, профиль New York/Tbilisi при устройстве Tokyo, границу суток в день DST fold, обе повторяющиеся 01:30, today/custom range, пересечение с instrument и reload. Числовые результаты и исходные записи проверяются; raw IANA не становится visible text.

Приложение и финансовые формулы дополнительно не менялись. Сохранены PERF-04 lazy AddTradeModal, dynamic Reports, все принятые Account/navigation исправления и PERF-05 PlanZone/formatter.

Локально: 69/69 целевых unit; 35/35 E2E (timezone Reports, восьмисекционная навигация на пяти ширинах RU/EN, Account renderer regression, PlanZone и lazy editor) PASS. TypeScript, lint и production build PASS, прежние lint warnings сохранены. Полный GitHub CI запускается один раз на финальном опубликованном SHA.
