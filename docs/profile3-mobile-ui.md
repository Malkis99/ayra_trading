# Profile 3.0 — PR 1: Mobile UI

База: `b496a13a6494c00a56b590c256ab3610fb18bc28`. Ветка: `codex/profile3-mobile-ui`.

## Изменения

- Шапка: отдельные grid-зоны имени, settings и тарифа/Guest. Длинный ник переносится внутри своей зоны, кнопка настроек остаётся доступной. Ранг отделён от строки имени.
- XP и Coins сохраняют прежние источники и форматтеры; большой баланс не вытесняет XP из контейнера.
- Социальные подписи и числа расположены в трёх равных колонках с общим выравниванием значений. Источник, начальные нули, загрузка и диалоги не изменены — достоверность social data относится к PR 2.
- Большие значения R полностью остаются в KPI с переносом текста. Нет compact-округления, ellipsis, подмены данных или новых финансовых формул.
- Intrinsic CSS Grid учитывает ширину правой колонки: причёски от 7rem, предметы от 8rem, достижения от 13rem. Для предметов auto-fill сохраняет размер карточки и при коротком отфильтрованном списке. Rarity-бейдж может перейти на следующую строку без выхода за карточку; полные названия предметов больше не обрезаются.
- Основные controls Гардероба и кнопки поворота сцены имеют область нажатия минимум 44px. Исходные персонаж, внешний вид, анимации, вращение и обработчики сохранены.
- Новых зависимостей, глобальных CSS-правил и изменений модели хранения нет. Все новые значения в тестах и на снимках — синтетические fixtures, не продуктовые placeholders.

## Проверки

| Проверка | Результат |
|---|---|
| TypeScript | PASS |
| ESLint | PASS; существующие warnings в Login, DeviceDataCard и Journal-компонентах вне diff |
| Production build | PASS; финальная версия auto-fill проверяется отдельной сборкой |
| Целевые unit/integration | 161/161 PASS, 20 файлов: Profile, Evidence, Reports finance, storage, i18n/source scanner |
| Новые Chromium E2E | 14/14 PASS: RU/EN × 360/390/768/1024/1440 плюс 390×520 и 1440×520 |
| Новые WebKit E2E | 4/4 PASS: RU/EN × 390×844 и 390×520 |
| Прежние Profile/Reports regressions | 51/51 PASS: Layout, Overview, Statistics, Journal consistency, Reports period/account |
| Прежний функциональный Profile | 17/17 PASS: внешность/save/reset, unsaved guard, экипировка, редактор, старые URL, регистрационный mock-сценарий, социальные диалоги |
| GitHub Actions | Ссылка и текущий статус публикуются в описании Draft PR; локальные проверки не заменяют GitHub CI |

В новых E2E проверяются результат переключения каждой вкладки, grid без overflow, одинаковые Y социальных чисел, полное имя, крупный баланс, большой R (ожидание вычислено независимо), сохранённый Process Score, неизменность Game/Journal, стабильный DOM сцены, её поворот/reset, размер controls и keyboard focus-visible.

Первый локальный запуск Chromium/WebKit столкнулся при записи trace, поскольку оба процесса использовали один output directory (ENOENT на завершении context). После разделения output directories чистые прогоны прошли без изменения timeout/retries/assertions. Первое новое unit-ожидание большого баланса не учитывало EN-разделители тысяч; исправлено ожидаемое локализованное представление, форматтер приложения не менялся. Sandbox-блокировки записи кешей устранены выполнением проверок с разрешением только для task worktree; постоянные настройки sandbox не менялись.

## Визуальные доказательства

Все пары сняты с одинаковыми синтетическими данными и фиксированным тестовым временем. Before — неизменённый main в отдельном baseline worktree; After — эта ветка. Ключевые 14 снимков открыты и визуально проанализированы. Основные снимки показывают Guest; вариант Pro и его переход в `/plans` дополнительно проверены unit-тестом.

| Состояние | До | После |
|---|---|---|
| RU, 390×844, шапка | [Before](screenshots/profile3-mobile-ui/ru-390x844-overview-before.png) | [After](screenshots/profile3-mobile-ui/ru-390x844-overview-after.png) |
| EN, 360×844, длинный ник и большой баланс | [Before](screenshots/profile3-mobile-ui/en-360x844-long-header-before.png) | [After](screenshots/profile3-mobile-ui/en-360x844-long-header-after.png) |
| EN, 1440×900, сцена и Overview | [Before](screenshots/profile3-mobile-ui/en-1440x900-desktop-before.png) | [After](screenshots/profile3-mobile-ui/en-1440x900-desktop-after.png) |
| RU, 1024×900, Гардероб | [Before](screenshots/profile3-mobile-ui/ru-1024x900-wardrobe-before.png) | [After](screenshots/profile3-mobile-ui/ru-1024x900-wardrobe-after.png) |
| RU, 1024×900, Достижения | [Before](screenshots/profile3-mobile-ui/ru-1024x900-achievements-before.png) | [After](screenshots/profile3-mobile-ui/ru-1024x900-achievements-after.png) |
| EN, 360×844, экстремальный R | [Before](screenshots/profile3-mobile-ui/en-360x844-large-kpi-before.png) | [After](screenshots/profile3-mobile-ui/en-360x844-large-kpi-after.png) |
| WebKit, EN, 390×520 | [Before](screenshots/profile3-mobile-ui/en-390x520-short-webkit-before.png) | [After](screenshots/profile3-mobile-ui/en-390x520-short-webkit-after.png) |

## Границы и дальнейшее ревью

- Социальный backend, unknown/zero/error и live updates не исправлялись: PR 2.
- Calendar activity, его 16px ячейки и числовая визуализация не изменялись: PR 3.
- Не менялись Reports, PnL/R/Process формулы, Plan persistence, Auth, Supabase/SQL/RLS, XP/Coins, достижения и reward producers.
- Chromium/WebKit автоматизированы локально; физический iPhone/Safari browser chrome/safe-area отдельно не проверены. Исходный снимок владельца использован для анализа дефекта, не опубликован с реальными пользовательскими данными.
- Полный CI, Vercel и независимое ревью оцениваются отдельно. До их подтверждения и решения владельца PR не объединять. Merge/deploy не выполнялись; работа Claude PLAN2-W не изменялась.

Проверка вручную: открыть `/profile` на 390px; проверить обычное/длинное имя, gear и социальные колонки; открыть Statistics; на 1024px проверить Гардероб и Достижения; пройти tab/arrow/Enter, вернуться Back; убедиться в независимой прокрутке и неизменности персонажа.
