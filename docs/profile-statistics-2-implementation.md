# Profile Statistics 2.0

Base: `cc62425e2b42bcc7bd4b3bf8c78d10c1ff30405d` (main после Overview #267 и Layout #265).

## Результат

Правая колонка Statistics теперь содержит период, торговые KPI 2×2, отдельные факты плана/процесса, реальную активность AYRA и раскрываемый игровой прогресс. CharacterStage, его управление и ProfileLayout не изменены. После CI scroll hook получил минимальную защиту от событий предыдущего viewport (см. диагностику ниже).

Убраны демонстрационный Sparkline, literal 100%, `history.length / 2`, фиктивные недельные приросты характеристик и наблюдения без фактов. Переключатель заданий/XP теперь меняет сохранённую дневную величину. Нет записей — не ноль; сохранённый ноль остаётся нулём. Достижения используют канонический каталог и server/legacy/pending states. Coins назван балансом, XP показан внутри текущего уровня относительно существующего порога.

Период Statistics по умолчанию — **30 дней**, все торговые счета. Выбор сохраняется при переходах внутри Profile для текущего владельца; другой владелец не наследует период. Overview остаётся фиксированным 30d, Reports сохраняет собственные фильтры. Селектор валюты/капитала и новый фильтр счёта не добавлялись.

## Канонические источники

| Представление | Источник / ограничение |
|---|---|
| Закрытые сделки, R, исходы, открытия | `profileJournalEvidence`, `reportTrades`, `dashboardFinance`, `dashboardOutcomes`, `planTrades`. По прежним формулам, без пересчёта риска. Даты закрытия и открытия явно различаются |
| План, подготовка, Review | `journalEvidence` / `planPeriodFacts` Evidence 1.1. Отметка подготовки не доказывает соблюдение; завершённый Review не означает качественное заполнение |
| Process Score и правила | `executionEvidence`: сохранённая самооценка, количество оценённых/закрытых сделок; неизвестные и NA не считаются успехом |
| Активность | `GameContext.dailyStats`: totalQuestsCompleted и xpGained. Это **XP за задания**, не полный lifetime XP-ledger. Сохранённые day keys не мигрируют вслед за timezone |
| Игровое состояние | Прежние GameContext, calculateStats/getCharacterPower, xpForNextLevel. «Сейчас», независимо от периода; не торговая дисциплина |
| Коллекция/достижения | itemState, equipment, unlockedTitles, PROFILE_ACHIEVEMENTS и achievementViews. Pending и legacy показаны отдельно от verified |
| История/экспорт | Существующие chronicle renderer и exportProfileDataJSON с прежним owner scope guard; формат экспорта и producers не изменены |

`profileActivity` — только read-only проекция сохранённых дневных полей и выбранного календарного периода. Использует reportRange/profile timezone; исключает future/invalid keys и недопустимые величины. Не объединяет history и dailyStats, чтобы не считать события дважды. Карта адаптируется к реальной ширине правой области и не рисует лишние месяцы вне периода.

Отсутствие исторической версии плана/риска остаётся Unknown. Нет нового Discipline Score, финансовых рекомендаций или наград за просмотр.

## Навигация и редактор

Основная навигация содержит пять вкладок. Редактор остаётся route state: `/profile?tab=edit`, alias `?tab=settings`, `from`, Back/Forward, reload и Save/Discard/Stay сохранены. Вместо карандаша — компактная шестерёнка с локализованными title/aria-label. Возврат не меняет сцену и переводит фокус в Overview или исходную вкладку.

В редакторе активна исходная Profile-вкладка; tabpanel связан с реальным существующим tab ID, а не удалённым `profile-tab-edit`. Поля и save logic редактора не переписаны.

## Отображение Overview

В редактор добавлены три независимых checkbox: Plan, Trading, AYRA progress. Основная карточка пользователя и доступ к настройкам видимы всегда.

- Default — все включены. Скрытие только исключает UI-блок; не удаляет Journal/Game и не меняет статистику.
- Настройки применяются **сразу**, отдельно от кнопки сохранения остальных полей. В интерфейсе прямо указано, что они сохраняются на этом устройстве.
- Новая локальная UI preference `ayra_profile_display_v1` проходит через AppStorage и существующий owner write guard. Guest и `ayra:<userId>:` используют разные ключи. Это не новая схема БД/GameState/Cloud; миграции и schema version не менялись.
- `useSyncExternalStore` получает стабильный primitive snapshot, SSR defaults и уведомления текущей/другой вкладки. Событие не содержит чужих данных: всегда перечитывается текущий owner. Stale-owner write отклоняется; неуспешный readback показывает ошибку, а не ложное подтверждение сохранения.
- «Сбросить отображение» возвращает три true. Настройки не синхронизируются между устройствами, что явно указано в UI и проверено E2E.
- Состояние раскрытия расширенного Statistics сохраняется отдельно в sessionStorage через `lib/storage/profile-statistics`, по владельцу и вкладке браузера. Это сохраняет контекст для существующего восстановления scroll, включая 600 px; исходная архитектура scroll hook сохранена, viewport guard описан ниже.

Общие storage/Auth/Academy модули не переписаны. Архитектурного конфликта с Academy #266 не выявлено: новые preference repositories независимы, существующие ключи и locks не менялись. Account deletion, SQL/RLS и production не затронуты.

## Проверки

- **83 различных целевых unit/integration — PASS**: Statistics/Overview, Profile display и session view, canonical Profile Evidence и контекст, owner switching, другое устройство, zero/unknown, invalid/future days, DST, source/storage scanners и RU/EN dictionaries/leakage.
- **63 mock-auth Profile/Quests E2E — PASS**: все Profile views, старые editor URLs/aliases, сохранение/несохранённые формы, сцена/вращение/одежда, scroll/resize/Back/Forward/reload, read-only Journal, timezone, Statistics и отображение.
- После изменения компактности карты и сохранения disclosure повторены только затронутые Statistics/Layout: **23 PASS**, RU/EN × 360/390/768/1024/1440.
- **3 fake-Supabase Profile E2E — PASS**: два устройства и offline/reconnect; A→Guest→B→A; локальные предпочтения, reset и отсутствие переноса на независимое устройство. Проверки исходных cloud trade records и scroll 600 px сохранены.
- **TypeScript, ESLint, production builds mock-auth и fake-Supabase — PASS**. В полном lint только прежние warnings других файлов.

При тестировании выявлены и разобраны две причины, не требующие изменения Auth/экономики: main уже обновляет rev/commitId при reload; новый Cloud-тест первоначально пытался восстановить сессию, отозванную предыдущим logout-сценарием. Тесты сравнивают все продуктовые поля между reload и полные snapshots внутри каждого этапа, а независимые устройства входят с отдельными свежими сессиями. Таймауты/retries не увеличивались; проверки не отключались.

Полный GitHub CI запускается после публикации финального HEAD. До его завершения результат 7/7 не заявляется; согласно AGENTS.md после регистрации запуска работа останавливается без CI polling. Ссылки и фактические статусы находятся в PR.

## Before / After

Одинаковые synthetic fixtures и фиксированный asOf 5 декабря 2026 12:00 UTC; main-сборка до изменения и финальная реализация. Снимки mobile выровнены по заголовку, чтобы разница прокрутки не подменяла сравнение.

| | До | После |
|---|---|---|
| RU 1440 | [До](screenshots/profile-statistics-2/ru-1440-before.png) | [После](screenshots/profile-statistics-2/ru-1440-after.png) |
| EN 390 | [До](screenshots/profile-statistics-2/en-390-before.png) | [После](screenshots/profile-statistics-2/en-390-after.png) |

[Настройки EN mobile](screenshots/profile-statistics-2/en-390-display.png), [шестерёнка RU desktop](screenshots/profile-statistics-2/ru-1440-settings-gear.png), [все три раздела скрыты, карточка сохранена](screenshots/profile-statistics-2/ru-1440-overview-hidden.png), [активность и подробности](screenshots/profile-statistics-2/ru-1440-activity.png).

## Ограничения

Игровая история неполна: dailyStats ограничен существующим retention, coinLog не доказывает lifetime earnings. Не восстанавливаются исторические уровни, процент выполнения всех квестов или weekly average без полного знаменателя. Достоверность финансовых итогов ограничена уже сохранёнными R/исходами/оценками. Данные не объявляются broker-verified.

Новые предпочтения — локальные для устройства; экспорт/облачная синхронизация этих UI preferences не добавлялись. Пять вкладок остаются доступными на mobile через существующий keyboard/scroll Tabs pattern. Merge и deployment вручную не выполнялись.

**MINOR — часовые пояса:** календарь Statistics использует timezone профиля аккаунта, а игровые дневные записи создаются по timezone игрового профиля. При различии этих настроек границы суток могут не совпадать. Сохранённые day keys не перекладываются задним числом, XP и игровые сутки не пересчитываются. Ограничение сохранено; унификация не входит в #268.

## Исправление CI #47507836494

Разобраны error-context и Playwright trace четырёх упавших сценариев на HEAD `293d200bac70f1a63e6b5f5a8542f62ceaac0d6c`.

| Сценарий | Причина | Исправление |
|---|---|---|
| Profile resize | При смене breakpoint CSS может обнулить scrollTop до обновления React snapshot. Старый scroll listener записывал 0 в ключ предыдущего viewport; в CI после возврата ожидалось 600, получилось 0. Disclosure при этом оставался открытым | `use-profile-scroll.current()` теперь проверяет актуальный media-query режим перед сохранением и восстановлением; owner и URL guards сохранены |
| Market Focus catalog export | JSON-кнопка перенесена внутрь закрытого «Игровые характеристики и прогресс». Trace заканчивается ожиданием клика, скачивание ещё не запускалось | Общий E2E helper раскрывает этот блок и проверяет видимость scoped-кнопки перед ожиданием реального download |
| Market Focus A/B/Guest export | Та же устаревшая последовательность, без раскрытия Statistics | Сохранены исходные проверки JSON Market Focus: A присутствует, B и Guest отсутствуют |
| Prop Rules export | CSS locator находил существующую, но скрытую кнопку; отдельный download promise маскировал это тайм-аутом | Тот же helper; сохранена проверка имени файла, добавлены чтение JSON, наличие propRules и сохранённой Funded Phase |

Resize на исходной сборке локально прошёл три раза, поэтому сбой не объявлялся flaky. Ошибка воспроизведена детерминированно порядком «viewport уже изменился → CSS-clamped scroll → React resize»: новый unit-тест падал на исходном коде (`0` вместо сохранённых `600`) и проходит с guard. Он также проверяет обратное направление и сохранность mobile `300`. E2E по-прежнему требует desktop `600`, mobile `300`, сцену `30` и main `0`, дополнительно проверяет отдельные storage keys.

Функция приложения, создающая экспорт, формат, Market Focus storage и Prop Rules не менялись. Не изменены Overview, Statistics UI, preferences, финансовые формулы, Auth или Academy. Экспорт следует действующему пользовательскому пути; раскрытие не подменяется force-click.

Новые регрессии экспорта RU/EN × 390/1440 проверяют настоящий файл, полную историю вне выбранных 30 дней, счета USD/EUR, XP/Coins, Market Focus, работу при уже открытом блоке и неизменность сохранённого Game/Journal. [EN mobile](screenshots/profile-statistics-2/export-en-390.png), [RU desktop](screenshots/profile-statistics-2/export-ru-1440.png).

Проверки исправления: 21 целевой unit/integration (scroll/storage/i18n/source scanners), 29 mock-auth E2E (Layout, Statistics, Prop Rules), TypeScript, ESLint и production builds обоих тестовых режимов — PASS. Оба Cloud Market Focus spec выполнены целиком на стандартном порту: 32 PASS. Новый полный CI указан в PR. Локальный стенд приведён к стандартному API-порту 54329: ранние ошибки ECONNREFUSED другого порта не выдаются за дефекты приложения или исправления CI.

Ни тайм-ауты, ни retries, ни workflow, ни существующие assertions не ослаблены. Отчёт о новом CI содержит фактические статусы; 7/7 не заявляется до завершения.

## Интеграция Academy AC-4a из main

В существующую ветку #268 включён `origin/main` **`d630cdd2a269c8b944520a336e4011fb41e0b9fd`** обычным merge, без rebase и force-push. Все 45 входящих файлов Academy, общего хранения и удаления данных сохранены из main; ручных конфликтов не было. Для RU/EN проверено точное совпадение добавлений Profile относительно прежней базы: новые переводы Academy не заменены переводами Profile. CharacterStage, финансовые и игровые расчёты не менялись.

Добавлен `lib/storage/profile-academy.integration.test.ts`: удаление Guest, локальной копии аккаунта и копии после подтверждённого серверного удаления убирает и Profile preferences, и Academy progress только целевого владельца. Данные двух других пространств остаются; запоздалое событие A не меняет настройки B. При недоступной базе Academy стирание отклоняется и настройки Profile сохраняются. Это четыре новых теста с синтетическими данными, без обращения к Production.

В локальном Profile E2E выявлена несинхронизированная последовательность кликов: после нажатия Coins тест немедленно нажимал ещё активную Statistics, пока App Router не зафиксировал первую навигацию. Trace содержит `aria-selected="true"` у Statistics во время второго клика, а итоговый error-context — Coins. В `e2e/profile-statistics.spec.ts` добавлены ожидания выбранной Coins и её tabpanel, затем выбранной Statistics; исходная проверка сохранённого `7d` оставлена. Обработчики навигации приложения не менялись; timeout/retries не менялись.

Проверки интеграционного прохода: 256 прежних целевых unit/integration + 4 новых — PASS; 19 Academy progress, 13 Profile layout и 14 Statistics/JSON export E2E — PASS (Statistics повторён целиком после исправления последовательности). Ещё **28 Cloud E2E — PASS**: полный набор account-deletion и все Profile journal/display сценарии, включая два устройства, offline/reconnect, A → Guest → B → A, настройки и их отсутствие на другом устройстве. RU/EN, пять ширин 360/390/768/1024/1440; TypeScript, ESLint и обе production-сборки — PASS. Новый GitHub CI и фактические статусы указаны в PR.

### История CI до интеграционного merge

HEAD **`390b9243d3afcb3ec7f8d168c8f56716d2cc9ef4`**, [CI #47512698968](https://github.com/Malkis99/ayra_trading/actions/runs/47512698968):

- Attempt 1 — FAILURE: пять jobs SUCCESS; fake-Supabase завершился с 381 PASS / 1 FAIL, итоговый gate FAILURE. Единственное падение — `screenshot-counts.spec.ts:88`, `page.goto: WebKit encountered an internal error`, на втором (мобильном) устройстве при входе в Journal, до удаления скриншота.
- На PR и прежнем main выполнено 18 целевых локальных проверок Chromium/WebKit: все PASS, включая проверку облачных записей и обновления счётчика другого устройства. Ошибка не воспроизведена. Точная внутренняя причина Linux WebKit не установлена; локальные проверки Windows не объявляются её доказательством. Код синхронизации не менялся.
- Attempt 2 — **7/7 SUCCESS** на том же точном HEAD, после одного разрешённого штатного повтора упавших jobs. История первой ошибки сохранена, она не объявляется исправленным дефектом приложения.

Новый интеграционный HEAD проходит отдельный полный CI. Успех прежнего HEAD не переносится на него автоматически. MINOR о различных timezone аккаунта и игры остаётся открытым; продуктовый scope #268 не расширяется.
