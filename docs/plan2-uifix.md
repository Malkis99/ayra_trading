# PLAN2-UIFIX — исправление шести визуальных дефектов

Дата: 9 декабря 2026. База: `origin/main` `0101aa044be737347e7f9708f793f12de282e1af` (merge #283); CI main — success,
Production — READY. Дефекты найдены при UI QA PLAN2-1 ([отчёт](plan2-1-ui-qa.md), раздел 6).

Торговая логика, финансовые формулы и расчёты, хранение данных, SQL, Supabase и Production не изменялись.
Недельный план не расширялся (это PLAN2-W).

## 1. Исправления

| # | Дефект | Было | Исправление | Файлы |
|---|---|---|---|---|
| 1 | P1. «Ключевые уровни»: подпись и кнопка удаления за краем карточки | Правило `.plan input[type="number"] { width: 100% }` растягивало поле цены, поле подписи сжималось до 0 px на всех ширинах | Строка уровня — grid. Широкая карточка (768, 1440): одна строка «инструмент · цена · подпись · удалить». Телефон и половинная карточка (1024–1279): «инструмент · цена», затем «подпись · удалить», тонкий разделитель между уровнями. Порядок DOM = визуальный порядок = порядок Tab | `trading-plan/PlanLevelsSection.tsx` |
| 2 | P2. Чек-лист: длинное слово выходит за карточку | `label` в строке без `min-w-0`, нет переноса | `min-w-0`, `overflow-wrap: anywhere` у метки (как в Today на Dashboard), кнопка удаления `shrink-0`. Общий `Checkbox` не менялся | `trading-plan/PlanChecklistSection.tsx` |
| 3 | P2. «Из стратегии: 1PERCENT» | Выводился внутренний код типа | `strategyRiskText`: «1%» / «2R» в тексте и в `title`; RU/EN шаблон из словаря не менялся. Unit-тест | `trading-plan/PlanLimitsSection.tsx`, `PlanLimitsSection.test.ts` |
| 4 | P3. Обрезан плейсхолдер «ИНСТРУМЕНТ» | Плейсхолдер наследовал верхний регистр и жирный шрифт поля `w-24` (нужно 110 px при 70 px места) | Поле шире (grid-колонка), плейсхолдер в обычном регистре и весе: «Инструмент» / «Instrument». Введённое значение по-прежнему в верхнем регистре | `trading-plan/PlanLevelsSection.tsx` |
| 5 | P3. Dashboard → Сегодня: «Чек-лист перед сессией» / «Pre-session checklist» | Отдельная строка `dashboard-messages` | «Чек-лист» / «Checklist» | `lib/journal/dashboard-messages.ts` |
| 6 | P3. Главная → Проп-счёт: моноширинный шрифт значения | `font-mono` | Тот же стиль, что у соседней карточки «План на сегодня» (`font-bold`) + `tabular-nums`. Значение и формат `toFixed(1)` не менялись | `app/page.tsx` |

### Другие вхождения «перед сессией» / «Pre-session» (не заголовки чек-листа; не менялись)

- `tradingPlan.notePlaceholder` (EN): «Pre-session thoughts, expectations...» — подсказка заметки плана.
- `notes.emptyDesc` (RU/EN): пустое состояние раздела «Заметки».
- Квест `q_bias`: «Дневной план перед сессией» и fallback «Daily Bias перед сессией» (`lib/quests.ts`, `lib/game.ts`) — названия
  квеста сохраняются в истории выполнения; переименование — отдельное решение.

## 2. Проверка качества

Реальный Chromium (Playwright), production mock-auth сборка, фиксированное время, синтетические данные с длинными текстами и
словами без пробелов. RU/EN × 360/390/768/1024/1440 px и окна 390×520, 1440×520. Скриншоты элементов «до» сняты с
неизменённого `main`, «после» — с ветки.

Автоматические утверждения «после» (28/28 PASS):

- все поля и кнопки «Ключевых уровней» и чек-листа внутри своей карточки и окна;
- Tab из инструмента: цена → подпись → удалить, каждый элемент видим;
- клик по «удалить» последнего уровня удаляет только эту строку;
- плейсхолдер инструмента помещается в поле;
- подсказка стратегии содержит «1%» и не содержит «PERCENT»;
- Dashboard не содержит «перед сессией» / «Pre-session»;
- значение проп-плитки не моноширинное;
- нет горизонтального overflow страницы (План, Dashboard, Главная).

Факты «до» (main): поле подписи уровня 0 px шириной, элементы уровней за краем на всех ширинах, длинный пункт чек-листа за
краем на 360/390, «1PERCENT», «ИНСТРУМЕНТ» требует 110 px при 70 px места, `ui-monospace` в проп-плитке.

Тема: в приложении одна тёмная тема (`themeColor` один, светлой темы нет) — проверка светлой темы неприменима.

## 3. Тесты

| Проверка | Результат |
|---|---|
| `npx tsc --noEmit`, ESLint изменённых файлов | PASS |
| Unit, весь набор | 273 файла, 2805 PASS / 1 SKIP (прежний) |
| E2E mock-auth: План (daily, integrity, UI, plan-actual, PlanZone), Dashboard (audit, finance, layout, polish, states, Today), Prop (rules, t6d1, day edges), Guest home, new user, quests preparation | **169/169 PASS** |
| Визуальная QA до/после | 28/28 PASS |
| fake-Supabase | в CI (изменения только представления) |

Локальные E2E перезаписывают `docs/screenshots/j3b/*` — возвращены, в PR не входят.

## 4. Скриншоты до / после

| Экран | До | После |
|---|---|---|
| Уровни RU 360 | ![](screenshots/plan2-uifix/before/ru-360-levels.png) | ![](screenshots/plan2-uifix/after/ru-360-levels.png) |
| Уровни RU 390 | ![](screenshots/plan2-uifix/before/ru-390-levels.png) | ![](screenshots/plan2-uifix/after/ru-390-levels.png) |
| Уровни EN 768 | ![](screenshots/plan2-uifix/before/en-768-levels.png) | ![](screenshots/plan2-uifix/after/en-768-levels.png) |
| Уровни EN 1024 (после) | — | ![](screenshots/plan2-uifix/after/en-1024-levels.png) |
| Уровни EN 1440 | ![](screenshots/plan2-uifix/before/en-1440-levels.png) | ![](screenshots/plan2-uifix/after/en-1440-levels.png) |
| Уровни RU 390×520 | ![](screenshots/plan2-uifix/before/ru-390x520-levels.png) | ![](screenshots/plan2-uifix/after/ru-390x520-levels.png) |
| Чек-лист RU 360 | ![](screenshots/plan2-uifix/before/ru-360-checklist.png) | ![](screenshots/plan2-uifix/after/ru-360-checklist.png) |
| Чек-лист EN 390 | ![](screenshots/plan2-uifix/before/en-390-checklist.png) | ![](screenshots/plan2-uifix/after/en-390-checklist.png) |
| Чек-лист RU 1440 | ![](screenshots/plan2-uifix/before/ru-1440-checklist.png) | ![](screenshots/plan2-uifix/after/ru-1440-checklist.png) |
| Лимиты RU 390 | ![](screenshots/plan2-uifix/before/ru-390-limits.png) | ![](screenshots/plan2-uifix/after/ru-390-limits.png) |
| Лимиты EN 1440 | ![](screenshots/plan2-uifix/before/en-1440-limits.png) | ![](screenshots/plan2-uifix/after/en-1440-limits.png) |
| Dashboard RU 390 | ![](screenshots/plan2-uifix/before/ru-390-dashboard-today.png) | ![](screenshots/plan2-uifix/after/ru-390-dashboard-today.png) |
| Dashboard EN 1440 | ![](screenshots/plan2-uifix/before/en-1440-dashboard-today.png) | ![](screenshots/plan2-uifix/after/en-1440-dashboard-today.png) |
| Проп-счёт RU 390 | ![](screenshots/plan2-uifix/before/ru-390-home-prop.png) | ![](screenshots/plan2-uifix/after/ru-390-home-prop.png) |
| Проп-счёт EN 1440 | ![](screenshots/plan2-uifix/before/en-1440-home-prop.png) | ![](screenshots/plan2-uifix/after/en-1440-home-prop.png) |

## 5. Оставшиеся замечания (вне объёма)

1. Кнопки удаления строк Плана (Bias, уровни, события, чек-лист, цели недели) — только иконка без доступного имени
   (`aria-label`). С клавиатуры доступны, но экранный диктор не называет действие. Нужен отдельный ключ словаря «Удалить» для Плана.
2. Главная → «План на сегодня»: направление выводится кодом в верхнем регистре («EURUSD BULLISH») и в RU-интерфейсе.
3. Проверен только Chromium; Safari/Firefox не проверялись.
