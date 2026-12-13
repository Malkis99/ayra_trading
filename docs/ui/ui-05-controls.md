# UI-05 — Priority UI Consistency

Base main: `646082c1b6974e9213e7f3247d26c07ec0ac9286`, после merge #294. Ветка `codex/ui-05-control-consistency`. Узкий presentation scope, без повторного глобального аудита.

## Изменения

- Общие Button sm, Segmented и ChipMultiSelect сохраняют мобильную высоту 44 px, desktop dense 36/40 px остаётся. Legacy btn-классы получили общий min-height, выравнивание, gap, icon 16 px, disabled и focus-visible 2 px через существующие токены.
- ReportSelect, Account disclosure, unit и Export согласованы: радиус 12 px, padding 12 px, chevron 16 px с одинаковым отступом, violet hover и спокойный expanded-state. Контракт фокуса outline 2 px сохранён, без glow.
- Остаток AYRA-UI-010: Review rating/ответ/эмоции, Account legacy actions и Comparison labels имеют мобильные 44 px. У Comparison один доступный focus на родительской области вместо двойного focus-ring. Семантические цвета оценки/Yes/No сохранены; недействующий acc-token эмоций заменён существующим vi.
- P1/AYRA-UI-016: Community использует общие Tabs, aria-selected, связанные tabpanel и Arrow/Home/End. Все четыре состояния сохранены. VN-047: убраны дублирующий subtitle, «Вкладка: …», технический T11 и пустая декоративная рамка. Статус разработки и ограничение платных подписок остаются. Backend не добавлен.

Общие primitives переиспользованы; новой дизайн-системы, зависимостей и логики нет. Не менялись Journal data/финансовые формулы, Auth/Storage/Supabase, XP/Coins, SYNC-02/#290. Изменения Review исключительно className; handlers и значения неизменны. Общие legacy стили имеют более широких потребителей, поэтому требуется полный CI и независимое ревью.

## Проверки и доказательства

- TypeScript PASS; ESLint PASS (только прежние warnings вне scope); production build PASS.
- Unit: **58/58 PASS**, Community RU/EN, Tabs/Button/forms, ReportsUI, PlanToolbar и RU/EN scanner.
- E2E: новая UI-05 матрица RU/EN на 320/390/768/1024/1440, 390×520, Chromium/WebKit; точные radius/focus/min-height, видимые Account/Comparison targets, Plan overflow и Community keyboard/tab-panel result.
- Соседние suites: journal-daily-plan, journal-plan-ui, journal-reports-toolbar. Соседние Chromium scenarios: 42 PASS. Новая матрица: 10/10 Chromium + 10/10 WebKit PASS после исправления видимых locators; 4 первоначальных mobile FAIL были в новых geometry locators скрытых labels, а не в соседних suites. CI на точном HEAD — в описании PR. Retries=0; timeout/tolerance не увеличивались.
- В первой новой geometry-проверке выборка включала скрытые label/buttons popup/modal. Исправлены только locators видимых targets с обязательным ожиданием содержимого; минимальные размеры/focus assertions сохранены.

| Сценарий | До | После |
|---|---|---|
| Community RU390 | [до](../screenshots/ui-05-controls/ru-390-community-before.png) | [после](../screenshots/ui-05-controls/ru-390-community-after.png) |
| Community EN1440 | [до](../screenshots/ui-05-controls/en-1440-community-before.png) | [после](../screenshots/ui-05-controls/en-1440-community-after.png) |
| Reports controls RU390 | [до](../screenshots/ui-05-controls/ru-390-reports-before.png) | [после](../screenshots/ui-05-controls/ru-390-reports-after.png) |
| Review targets RU390 | [до](../screenshots/ui-05-controls/ru-390-review-before.png) | [после](../screenshots/ui-05-controls/ru-390-review-after.png) |

Все 8 снимков открыты и визуально рассмотрены: единый спокойный active/focus, компактность Community, читаемые 44px targets Review. Только локальные синтетические fixtures. Before — сохранённый build 9b3f2f2; `git diff 9b3f2f2 646082c -- app components lib` пуст, код эквивалентен актуальному main. After — финальный UI-05 production build. Полный архив trace/логов — `ui-05-2026-12-12` вне репозитория.

## Оставшиеся ограничения

Не заявляется глобальный UI PASS: Market/Backtest/Import полные lifecycle и физический iPhone не повторялись. Следующие UI-06–UI-12 остаются отдельными этапами; BL-01 — отдельный трек. REG-TODAY-MIDNIGHT-01, REG-PROFILE-SCROLL-01 и baseline Windows Reports keyboard-расхождение из UI-04 не объявляются исправленными. Community остаётся placeholder четырёх разделов; реальные публикации/социальная модель не реализованы. Перед merge нужны полный CI и независимое ревью; merge владельцем.
