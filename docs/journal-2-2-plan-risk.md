# J2.2 — Trading Plan & Risk Management

Аудит и первый вертикальный срез J2.2-A. Основа: `6c6a4baeedbdc12f655ce22d5820640615a0ca44`, main после #236. PERF-01/PERF-02 и Q4.7 не изменяются.

## Карта возможностей

| Область | Уже реализовано | UX / достоверность | Чего нет / модель / решение |
|---|---|---|---|
| Daily Plan | Bias, levels, manual events, R/% limits, maxTrades, keyed/custom checklist, note, review | Длинная форма, громоздкие блоки; J2.2-A уплотняет существующее | Нет отдельного планируемого числа сделок: maxTrades — максимум, а не цель |
| Weekly Plan | goals, focus, summary, навигация по неделям | Сохраняется существующий экран; общий честный статус локальной записи | Не вводится второй недельный план |
| Копирование | Предыдущий существующий план, только limits и custom checklist; отметки сбрасываются | Название теперь честно описывает область; сброс имеющихся отметок/лимитов подтверждается | Bias/levels/events/review не копируются: старые новости и цены не выдаются за сегодняшнюю подготовку |
| Сохранение | LocalStorage journal v6, cloud wrapper, tombstones, firstSavedAt | Ранее план мог показывать Saved после отказа записи. J2.2-A применяет имеющийся strict-read/readback, состояния draft/saving/saved/error/retry | Saved означает устройство, не сервер. Межустройственный CAS планов не добавляется |
| План и факт | Счётчик сделок / maxTrades, существующие badges | UTC startsWith и createdAt черновика были недостаточны. J2.2-A использует общий profile day-key и только firstSavedAt для подписи времени первого сохранения | Это не доказательство полноты/качества подготовки и не новый Score |
| Quests / achievements | Focus links, day=tomorrow, prep confirmation, plan/review hooks | IDs блоков и аргументы существующих hooks сохранены; hooks вызываются после подтверждённой локальной записи | Условия наград, Q4.7, server producer/flags не меняются |
| Prop Accounts | Static и trailing **closed-balance** drawdown; daily loss с reset/timezone и base; target; consistency; min/max days; phase archive | Существующие PropRulesModal/Card/DaysList и predictPreTradeUsage переиспользуются в следующих PR | Нет live equity / broker exposure; trailingClosed не называется intraday equity trailing |
| Риск плана | maxRiskPerTrade/maxDailyLoss в R или %, maxTrades; Add Trade уже использует лимит как cap/default, имеет pre-trade prop prediction | J2.2-A показывает заданные лимиты без пересчёта единиц и рядом объясняет их независимость от prop rules | Точный used/remaining/open risk зависит от полноты данных и определения; не выводится фиктивный ноль |
| Счёт | Счета и primary prop уже есть в Journal | На Daily Plan явно указано, что он общий для всех счетов | TradingPlan keyed только date, accountId нет. Привязка требует решения/изменения модели, не фиктивного UI-selector |
| Серия убытков | Есть результаты сделок | Не имитируется неподдерживаемый лимит | PlanLimits не содержит consecutive-loss rule; отдельное одобрение модели и правил reset/BE |

Изучены `TradingPlanTab`, `TodayPanel`, journal types/repository/context/cloud wrapper, `overview`, `prop`, Prop UI и pre-trade вызовы AddTradeModal; существующие local-model/cloud/prop/quest tests. Новых поставщиков/интеграций не требуется.

## Последовательность небольших PR

1. **J2.2-A (этот PR):** компактный Daily Plan, сводка заданных лимитов/чек-листа, безопасные даты, копирование существующего шаблона и подтверждённая локальная запись. Без новых полей, финансовых формул и SQL.
2. **J2.2-B:** согласовать единицы и область риска (счёт/день/prop reset); read-only наблюдаемость used/remaining с UNKNOWN при пробелах, переиспользование имеющихся предикторов. Новые формулы только после отдельного одобрения.
3. **J2.2-C:** подробный Plan vs Actual по подтверждённым timestamp/критериям, раздельная полнота данных; без изменений исторического Process Score и наград.
4. **J2.2-D:** Prop UX и граничные сценарии существующей модели (фазы, DST, static/trailingClosed, consistency). Не добавлять правила конкретных фирм.
5. **Только при необходимости и одобрении:** additive модель account-scoped плана / consecutive-loss / целевого числа сделок; сначала контракт, старые клиенты, JSON/cloud/import/export и обратимость. Не обещается отсутствие SQL до этой проверки.

## Границы J2.2-A

- Все прежние поля и week plan остаются. Сводка не вычисляет PnL, проценты от неподтверждённого капитала, суммарный open risk или prop drawdown. Доли чек-листа — простые отметки, не рейтинг дисциплины.
- Нет account selector, который создавал бы ложную привязку. maxTrades называется максимумом; первое сохранение до первой сделки — только timestamp-факт, не «подготовка выполнена».
- Используются общие date-key helpers; календарная дата не преобразуется через полночь timezone устройства. При неизвестной timezone сохранён общий fallback проекта.
- Существующие операции записывают тот же JSON. У day/week save включены strict-read и подтверждение readback, уже используемые Trade save; повреждённая запись не заменяется пустым журналом. firstSavedAt, unknown fields и schemaVersion сохраняются.
- Debounce остаётся 500 ms; side effects вынесены из React state updater. Ошибка не даёт Saved, не запускает бесконечные retries, сохраняет текущий черновик в форме и блокирует смену дня/недели до успешного retry. Обычный переход/выход пытается синхронно flush локальной записи.
- Пространство аккаунта/Guest отдельно: форма remount при смене пространства, отложенная операция прежнего пространства не пишет в новое. Неподтверждённый черновик не переносится между аккаунтами. **Новой долговременной очереди черновиков нет:** при закрытии/смене аккаунта до подтверждения и отказе storage нельзя обещать восстановление несохранённых правок. UI не выдаёт их за Saved.
- Межустройственная синхронизация, конфликтная модель и правила Quests остаются существующими. Это не новая транзакционная/CAS модель cloud plans.

## Проверки и визуальное ревью

Unit: date keys/DST/месяц, timezone membership, unknown firstSavedAt, cap vs target, отсутствие финансовых вычислений; queue debounce/flush/error/retry/scope; strict day/week writes и сохранность ранее существующих записей/полей; существующие prop/cloud/local-model/quest regression tests.

Chromium с синтетическими локальными данными: daily fields/checklist, save/reload, date navigation и быстрый переход до debounce, week plan, copy/cancel, write failure/retry, RU/EN desktop/mobile, отсутствие page overflow; существующие preparation/focus-link сценарии Quests. Полный CI запускается автоматически; один раз проверяется HEAD и запуск, без polling.

Снимки реального интерфейса и точные результаты публикуются в Draft PR. Не используются реальные пользовательские записи.

## Открытые решения для следующих этапов

- План общий или отдельный на каждый счёт? Как сохранить совместимость существующих date-key записей?
- Daily risk: net loss после прибыли или сумма потреблённого исходного риска? Как учитывать позиции, открытые в предыдущие дни, и неполные riskAmount/R?
- Правило последовательных убытков: период/reset, BE/open trades, признак ручного override?
- Нужно ли отдельное целевое число сделок, отличное от максимума?

Production, Supabase/SQL/RLS, Auth, Q4.7, PERF, flags и финансовые формулы не изменяются. Merge/deploy остаются у владельца.

### Результаты локальной проверки

- Unit: **123/123 PASS** (7 файлов): plan-workspace, local-model, cloud-repository, prop, backtest, quest-catalog-v3, game.
- Chromium: **9/9 PASS** новых сценариев + **6/6 PASS** существующих Journal/Quests; retries=0.
- TypeScript, целевой ESLint и production mock build: PASS. Полный обязательный GitHub CI запускается на HEAD PR, без повторного локального полного E2E.
- Скриншоты реального Chromium с синтетическими локальными данными: [RU 1440](screens/journal-2-2-a/ru-1440-plan.png), [EN 1440](screens/journal-2-2-a/en-1440-plan.png), [RU 390](screens/journal-2-2-a/ru-390-plan.png), [EN 360](screens/journal-2-2-a/en-360-plan.png).
