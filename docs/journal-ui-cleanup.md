# J2.1.2 — Journal UI Cleanup

## Область

Основа: main `fccdbd73f5ca0c082670947e76b1d2b31d8ab1b4` после #238/#239/#240. Только Journal UI и соответствующие тесты. J2.2-B и новый Dashboard не реализуются.

- Общий JournalKpiStrip и его period-state убраны из page layout. Сам компонент, helpers и бизнес-вычисления остаются для существующих потребителей.
- TodayPanel рендерится один раз и только при `dashboard`; данные, быстрые действия и checklist остаются прежними. Другие вкладки используют всю ширину без пустого aside.
- Ошибки проецируются из сохранённых ID: счётчик с RU/EN plural, существующий viewport-positioned Popover, перенос длинных слов, scroll полного списка. Hover, pinned click, touch, Space/Enter, Escape/focus return. Никаких записей ошибок или изменений score/snapshots.
- Copy from previous day расположен сразу под навигацией, выше сводки. Существующий handler/queue, обязательное подтверждение, последний существующий предыдущий план; копируются limits и структура checklist с `done=false`. Bias/levels/events/review/note/date/trades/weekPlans не меняются. No source plan → сообщение без создания записи. Save/Error/Retry остаются подтверждёнными локальными операциями.

## Колонки и обратная совместимость

Новый default/reset (после компактного action control): время, счёт, символ, направление, PnL, комиссия, доходность %, риск %, **реализованный R**, исход, сессия, стратегия, набор правил, ошибки.

Реализованный R не назван плановым RR: сохранена корректная существующая семантика. Плановый RR и остальные дополнительные колонки доступны отдельно; доходность при отсутствии подтверждённой базы остаётся `—`. Финансовые формулы не изменяются.

Было: account-scoped localStorage `ayra_journal_trade_columns_v1` — массив дополнительных колонок, порядок JSX фиксирован. Ручного порядка прежде не было.

Безопасное расширение: новый reader понимает прежний массив и сохраняет прежние видимость и фактический порядок (включая старый result), **не записывает ничего при загрузке**. Только явное изменение/Reset сохраняет `{version:2, visible, order}` в том же локальном пространстве. New user/no valid preferences и Reset получают новый default. Неизвестные ID игнорируются, дубликаты удаляются, обязательные основные колонки возвращаются. Данные журнала/облачный контракт не меняются, SQL не нужен.

Ограничение rollback: старый клиент не понимает новый object-format preferences и использует прежний default в UI; записи сделок не затрагиваются. Это локальная UI-настройка, не новая cloud migration. Для отката с сохранением новой раскладки надо предварительно экспортировать object preferences; старая версия всё равно не умеет произвольный порядок. Данные preferences никогда не сбрасываются автоматически при обновлении.

## Проверки

Целевые unit: legacy/default/reset/order, RU/EN склонения, неизменность финансовой проекции и local/cloud plan persistence. Chromium: все вкладки/Today, hover/click/keyboard/touch, длинные ошибки, preferences/reload/reset/order, quick view/edit, daily copy/cancel/retry, weekly plan, firstPlan/firstReview и отсутствие повторной выдачи.

Реальные снимки Chromium сделаны исключительно на синтетических локальных данных; результаты и CI публикуются в Draft PR. Production, Auth/RLS, SQL, cloud protocols, Q4.7, PERF, flags и пользовательские данные не изменяются.

## Результаты локальной приёмки

- Unit: **89/89 PASS**, 6 файлов (UI preferences/plural/order + professional financial projection, plan persistence, trades-view, overview, cloud repository).
- Новые Chromium UI: **6/6 PASS** на финальной production mock сборке; RU/EN, 360/390/1024/1440, hover/click/tap/Space/Enter/Escape, viewport/no overflow, legacy preferences/reset/reorder/reload и quick view → edit.
- Существующие Chromium регрессии: **34 PASS** (achievement-unlock 5, daily-plan 9, journal-page 5, professional-trades 15). Новый тест legacy preferences первоначально прочитал pre-hydration UI; исправлен ожиданием точного сохранённого порядка, без sleep/retry/ослабления проверки.
- Дополнительный целевой прогон: **16/16 PASS** (включает повторные copy/cancel и write failure/retry + import/export/results + Quest links/preparation). Проверены сохранность Review/levels/bias/events/note, отсутствие изменения предыдущего дня/weekly data и отказ выдавать Saved при неудачном копировании.
- TypeScript, целевой ESLint и production mock build: **PASS**. Полный CI запускается один раз на HEAD Draft PR. Live cloud/production-записи не выполнялись; fake-Supabase E2E выполняет обязательный CI.

## Скриншоты

Синтетические локальные данные, реальный Chromium:

- [Dashboard + единственный Today, RU 1440](screens/journal-2-1-2/ru-1440-dashboard.png)
- [Trades RU 1440](screens/journal-2-1-2/ru-1440-trades.png)
- [Полный список ошибок, RU 1440](screens/journal-2-1-2/ru-1440-mistakes.png)
- [Trades RU 390](screens/journal-2-1-2/ru-390-trades.png)
- [Plan RU 1440](screens/journal-2-1-2/ru-1440-plan.png)
- [Plan RU 390](screens/journal-2-1-2/ru-390-plan.png)
- [Копирование с подтверждением](screens/journal-2-1-2/ru-copy-confirmation.png)
- [Trades EN 1024](screens/journal-2-1-2/en-1024-trades.png)
- [Touch popover EN 360](screens/journal-2-1-2/en-360-mistakes.png)
- [Plan EN 360](screens/journal-2-1-2/en-360-plan.png)

## Разовый аудит тестов после удаления общего UI

Проверены `e2e/`, `e2e-supabase/` и unit-тесты `components/` / `lib/`: ссылки на JournalKpiStrip/journal-kpis, названия «Единицы»/Units и `$`/`%`/`R`, TodayPanel/Сегодня, column preferences/header/order/reset и copy-план. Изменения ограничены действительно устаревшими ожиданиями.

| Область | Заключение |
|---|---|
| Общая статистическая панель | Оставшиеся `journal-kpis` в journal-page, journal-ui-cleanup, journal-t6b проверяют **отсутствие**. Расчётные unit-тесты не относятся к удалённому UI и сохранены |
| Переключатель единиц | Найдены 4 устаревшие проверки в journal-settings (1) и journal-setup-window (3). Заменены на реальный Settings control + account-scoped saved preferences + Dashboard values; остальные radio selectors относятся к действующим Settings/Setup |
| Today | Проверки journal-page/ui-cleanup уже требуют единственный Today только на Dashboard. Одноимённые UI/Quests tests не являются Journal Today и не изменены |
| Колонки | TradesTable unit, professional/ui-cleanup E2E и projection unit используют новый default или явно проверяют legacy preferences. Legacy fixtures в journal-final-polish намеренно сохранены; это действующий контракт обратной совместимости |
| Копирование плана | journal-daily-plan/ui-cleanup используют актуальный словарь, подтверждение и точные сохранённые поля. Устаревших требований к прежней позиции кнопки не найдено |

### Исправленные Cloud-сценарии

- `journal-settings.spec.ts`: unit/main account/session/timezone и синхронизация двух устройств. Проверяются `defaultUnit=money`, неизменные defaults счёта/сессии, сохранённая сделка NAS100 с net PnL 40 и отображение **+40 USD** на обоих устройствах после reload. Все прежние cloud-sync/manual/guest проверки сохранены.
- `journal-setup-window.spec.ts`: Save сохраняет money/session и показывает **+20 USD**; Skip после изменения чернового выбора на `%`/London не сохраняет preferences и оставляет **+2.00 R**; percent приходит со второго устройства и показывает **+2.00%** до/после reload. Обе точки Save сохраняют cloud-only семантику и отсутствие повторного Setup.
- Финансовые значения в этих проверках — исключительно синтетическая fixture: две закрытые сделки по 10 USD / 1R, счёт 1000 USD. Fixture сохраняет уже записанные preferences. Никаких production-записей, изменений формул, настроек Auth/RLS или протоколов cloud sync.
- Shared test-only helper `e2e/helpers/journal-units.ts` проверяет действующие настройки, сохранённый account-scoped defaultUnit и точный основной Dashboard KPI за всё время (без примеси предупреждения о малой выборке).

Все старые проверки синхронизации и изоляции остаются. Таймауты/retries/skip и конфигурация CI не изменены.

Явное `R` дополнительно проверяется записью через Settings на устройстве B: cloud row получает `defaultUnit=R`, устройство A получает его штатно, оба Dashboard показывают **+2.00 R**, после reload значение сохраняется. Это отдельная проверка сохранения R, а не только fallback после Skip.

В Setup-тесте также усилено ожидание подсказки: `aria-expanded=true` и видимый текст до Escape, затем `aria-expanded=false` при остающемся открытым Setup. Прежний `toContainText` находил и скрытый текст. Нет изменений реализации hints/modal.

Результаты после правок: все **8 затронутых Cloud-сценариев PASS** в адресных прогонах (Settings 3; первые Setup 4; отдельный финальный second-device Setup 1). Unit **72/72 PASS** в 8 файлах, TypeScript PASS. Использован production build с локальным fake-Supabase; повторные адресные проверки использовали тот же build (`SKIP_BUILD=1` только в локальной команде, не в конфигурации CI). Приложение и финансовые формулы не менялись. Полный GitHub CI запускается один раз на новом HEAD; результат запуска фиксируется в отчёте без polling.
