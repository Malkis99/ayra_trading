# Программа улучшений UI/UX AYRA — состояние UI-00–UI-08

Дата: 12 декабря 2026. База UI-05: `646082c1b6974e9213e7f3247d26c07ec0ac9286`; исходный аудит и история этапов сохранены ниже.

- **UI-00:** зафиксирован [единый стандарт существующей дизайн-системы](docs/ui/ayra-ui-standard.md). Это документация, не массовая замена компонентов.
- **UI-00 и UI-01 / AYRA-UI-002:** закрыты владельцем; PR #291 объединён в main `06276f4`. [Изменения и доказательства](docs/ui/ui-01-tabs-resize.md).
- **UI-02 / AYRA-UI-001:** закрыт владельцем; PR #292 объединён в main `0934d2b`. [Отчёт и до/после](docs/ui/ui-02-awakening-mobile.md).
- **UI-03 / AYRA-UI-004 и AYRA-UI-007:** закрыт владельцем; PR #293 объединён в main `09f4789`. VN-007 / VN-020 выполнены. [Отчёт](docs/ui/ui-03-journal-reports.md), [история CI и исправлений](docs/ui/ui-03-ci-review.md).
- **VN-018 / AYRA-UI-008:** финансовые предупреждения и покрытие сохранены без изменения. Контекстное сокращение — UI-07, вместе с VN-019/021/023; не объявлено закрытым в UI-03.
- **Известное падение Profile Layout:** [REG-PROFILE-SCROLL-01](docs/ui/known-regressions.md), отдельный разбор вне UI-02.
- **Остальные исходные замечания, L10N-ADD-01 и решения минимализма:** статусы исходного аудита сохраняются. Этот этап не объявляет их закрытыми. KEEP — защищаемые требования, а не задачи на удаление.
- **BL-01 / AYRA-UI-003:** отдельный трек бизнес-логики стратегии; финансовые расчёты не затронуты.
- **UI-04 / AYRA-UI-005 и Plan-часть AYRA-UI-006:** реализованы навигатор, локализованные даты, меню backup/copy и VN-013–016; VN-017 сохранён. [Отчёт и доказательства](docs/ui/ui-04-plan.md). Закрыт владельцем после merge #294. Raw-даты вне Plan остаются в исходной очереди.
- **REG-TODAY-MIDNIGHT-01:** [отдельная задача](docs/ui/known-regressions.md), не исправляется и не скрывается UI-04.
- **UI-04:** закрыт владельцем; #294 merged в `646082c`.
- **UI-05 / AYRA-UI-010/016:** реализованы общие mobile controls, согласование Report actions/selects и Community Tabs; VN-047 сокращён. [Отчёт и before/after](docs/ui/ui-05-controls.md). Закрыт владельцем после объединения #295.
- **UI-06 / AYRA-UI-009, AYRA-UI-014, L10N-ADD-01, VN-011/012:** карточки счетов, формат начального баланса, локализованный тип и действия готовы к ревью. База `79e1200`. [Сравнение RU 390 и EN 1440](docs/screenshots/ui-06-accounts). Удалён повтор заголовка, справочных текстов для переноса в FAQ не выявлено.
- UI-06 закрыт владельцем после объединения #296.
- **UI-07 / AYRA-UI-008, VN-018/019/021/023/024.** База `1c933c5`. Финансовая причина и покрытие показаны в торговых разделах, сводка раскрывается по запросу. Пояснения к KPI и выборке доступны в методологии. Контролы формы бэктеста перенесены в мобильный полноэкранный диалог. На 320 px длинный R выходил за границу значения на графике; подтверждение удаления на исходной версии было доступно в RU/EN. Проверено на синтетических данных. [До и после](docs/screenshots/ui-07). На независимом ревью.
- **UI-07:** закрыт владельцем после объединения #297.
- **UI-08 / AYRA-UI-012/015, VN-025–030:** адаптивный показ длинных чисел R и Coins, иерархия действий, карточки показателей и достижений, подсказка предпросмотра на RU/EN. [До и после](docs/screenshots/ui-08). [Повторная проверка REG-PROFILE-SCROLL-01](docs/ui/known-regressions.md). На независимом ревью.
- **CONTENT-01:** краткие ответы RU/EN по 15 темам в существующем `/help`. Убраны повторные подписи Рынка и Академии, код T13, дубли на странице тарифов и многословные вводные к практике (VN-031, VN-042–044, часть VN-046, VN-052/053). Сохранены оговорка о ценах, финансовое предупреждение Рынка и локальность прогресса Академии. [Очередь FAQ](docs/ui/FAQ_MIGRATION_BACKLOG.md) · [До и после](docs/screenshots/content-01).
- **UI-09:** компактный Home и точная гостевая подпись (013, VN-002–005), сохранена маркировка демоданных (VN-006). Market: обновлены кнопки и фильтры, справка об источниках вынесена в Help, сокращено вступление Economy и пояснения вида (VN-034/035/037). VN-031 выполнен в CONTENT-01. VN-032/033/036 открыты. [До и после](docs/screenshots/ui-09).
- **UI-10 пропущен по решению владельца.** Изменения Quests и Academy сняты с очереди этого этапа.
- **UI-11:** краткие заголовки настроек (VN-048), гостевая локальность (VN-049), раскрываемая помощь со входом (VN-050), сохранены предупреждения регистрации и юридические уведомления (VN-051/054). Даты двух документов локализованы, глобальная 404 получила RU/EN и переход на главную (AYRA-UI-006/011). VN-052/053 выполнены в CONTENT-01. [До и после](docs/screenshots/ui-11).
- **UI-12** — финальный повторный глобальный аудит, включая ранее ограниченное покрытие. Не создавать множество зависимых PR одновременно.
- [FAQ draft](docs/ui/FAQ_MIGRATION_BACKLOG.md) опубликован как рабочая очередь; UI-02 убирает очевидные onboarding-пояснения, сохраняя ограничения, правила ввода и подсказки о времени/возрасте/множественном выборе.

Ниже сохранён исходный аудит: все 16 замечаний, L10N-ADD-01, 56 решений, матрица и ограничения. Его исторические формулировки относятся к базовой версии, а не к результату UI-01. Исходный архив скриншотов находится у владельца отдельно в `global-ui-ux-audit-2026-12-11`; тысячи снимков не добавляются в репозиторий. Ссылки на архивные снимки приведены как имена файлов, **они не являются доступными GitHub-вложениями**. Новые выбранные до/после доступны в `docs/screenshots/ui-01-tabs` и `docs/screenshots/ui-02-awakening`, `docs/screenshots/ui-03-journal-reports`. Полный глобальный UI PASS не заявлен.

---

# GLOBAL UI/UX AUDIT — AYRA Trading

Дата отчёта: 11 декабря 2026, Asia/Tbilisi. Режим: локальный независимый аудит, без исправлений приложения.

## 1. Результат и проверенная версия

Проверенный HEAD и фактический origin/main: **38d1ff022ccb1fa88b899c10a9906223cfc6f644**. В конце повторно проверен удалённый refs/heads/main через git ls-remote: тот же SHA. Изолированная detached-копия: C:/Users/malki/.codex/worktrees/global-ui-ux-audit/ayra_trading.

**UI quality gate требует исправлений:** подтверждены **16 замечаний — 4 MAJOR, 10 MINOR, 2 POLISH**. BLOCKER в проверенных сценариях не установлен. Это не заявление об отсутствии любых других дефектов. Непроверенные и условные сценарии перечислены в разделе 12.

Самые важные результаты:

- На мобильном шаге регистрации действительно пересекаются вторичные и основная кнопки.
- Общий Tabs теряет видимость выбранной вкладки после desktop→mobile resize; при первом открытии на телефоне selected корректен.
- Мини-статистика стратегии не соблюдает те же asOf/coverage, что Reports, и может показывать будущий результат вместе с нулём вместо неизвестного R.
- Шапка Journal на 320 px сжимает описание и пересекает его с действиями; на 390 px в RU слишком высокая.
- Account picker Reports в открытом состоянии работает, лишней видимой надписи «Счёт» нет, Escape/outside работают. Исторический дефект не объявлен повторно без воспроизведения.
- Сохранённый Backtest в текущих проверенных размерах не имеет ранее заявленного наложения header/actions; форма, validation и сохранение синтетического результата работают.
- Calendar Profile на 7 дней — полноценная сетка, а не 16 px полоска; состояния unknown/zero различаются.



Уточнение дополнения: исходные 16 замечаний не перенумерованы. Дополнительно зафиксировано MINOR L10N-ADD-01 (служебный PERSONAL в RU).56 решений минимализма не являются56 новыми дефектами;14 из них —KEEP. Детали и степень визуального подтверждения —раздел 14.

## 2. Подготовка, ограничения среды и сохранность

Прочитаны AGENTS.md, применимые продуктовые/design-спецификации, docs/redesign-v1.md, навигационная спецификация v1.3, реальные tokens/Tailwind/CSS и общие UI-компоненты. Исторические замечания из документов не принимались за актуальные автоматически.

Приложение собрано локально production-сборкой через существующий e2e/fake-supabase/run-app.mjs и открывалось по localhost:3017. Auth/DB заменены локальным fake-Supabase localhost:54339. Использованы существующие helpers seedJournalV2/seedStatistics, синтетические Game/Plan/Review/Trades/Accounts/Strategy/Note; тестовые Auth-аккаунты имеют example.test. Настоящие пользовательские данные не читались.

Синтетическое asOf основной матрицы: **2026-12-05T12:00:00Z**, timezone Asia/Tbilisi. Это специально замороженное время fixtures, а не дата аудита. Отдельные Auth-сценарии используют текущее время локального сервера. Дополнительные существующие E2E проверяют America/New_York DST.

Доступ к внешним ресурсам браузера ограничен; TradingView заменён существующим visual stub. Часть market API намеренно недоступна, чтобы проверить ограничения/ошибки. Пустая площадь внешнего chart/calendar в этих снимках **не зарегистрирована как дефект AYRA**. Актуальность котировок, upstream News и фактическая работа TradingView не подтверждены этим окружением. Локальный harness включает тестовые флаги; это не отражает включённость Production-функций и ничего не активирует в Production.

Все скрипты, снимки и отчёт находятся в этой внешней папке аудита, а не в основном репозитории. Существующие E2E автоматически перезаписали13 собственных tracked PNG в изолированном checkout: они перенесены в test-generated/, затем восстановлены из проверенного HEAD. Исходники не редактировались; итоговый git status аудит-копии чистый.

PR #290 не изменён: его worktree сохранил HEAD **8a6f68df62ab31025efdacdeec075565ad526ca7**. Claude worktree не использовался. Коммиты, PR, merge, SQL, миграции, реальные reset/deletion, feature flags и Production-операции не выполнялись.

## 3. Инвентаризация и матрица покрытия

Найдено **23 page-шаблона и122 конкретных пользовательских адреса**. Academy:6 направлений,78 тем,12 практик. Базовая матрица дополнительно охватывает60 комбинаций страниц/вложенных вкладок, включая8 Reports, day/week Plan и4 Community. В сумме — **4056 базовых наблюдений viewport×язык**.

Обозначения:

- A — реальная загрузка браузером, текст/DOM/контролы/геометрия и сохранённый результат. Это не автоматический визуальныйPASS.
- V — личный визуальный просмотр выбранного оригинала или контактного листа; не каждая из тысяч размерных вариаций прочитана вручную.
- I — выполнено взаимодействие, а не только проверка наличия кнопки.
- R — адрес привёл к штатному redirect/gating; целевое условное содержимое этим проходом не проверено.

| Набор | Языки | Размеры | Что реально проверено |
|---|---|---|---|
|60 основных состояний|RU/EN|320,360,375,390,414,430,768,1024,1280,1440,1920; плюс390×520 и1440×520|A; V мобильных/desktop контактных листов; I основных сценариев|
|96 вложенных Academy адресов|RU/EN|Те же13 размеров|A всех; PNG390/1440 и низких окон; V верхних390px состояний всех96адресов|
|WebKit, основные состояния|RU/EN|390×844,390×520|184 наблюдения; profile-select перенаправлен и его фактический selector не проверен|
|Открытые Trade/Date/Account/Backtest|RU/EN|Chromium13 размеров; WebKit390×844/520|Открытие, геометрия, снимки, дополнительные actions|
|Profile/Reports empty/stress|RU/EN|390×844,1440×900,390×520|Unknown, пустая выборка, большиеR/Coins и длинные имена; V выбранных состояний|
|Auth fake|RU/EN на основных авторизованных страницах|390×844/520,1440×900|Реальная локальная регистрация через fake-confirmation link и onboarding; account/settings/cloud/notifications/diagnostics|

В базовых снимках документного horizontal overflow не обнаружено. Это **не исключает** внутреннее пересечение кнопок, скрытый selected tab, преднамеренный горизонтальный scroll таблиц и вертикальное clipping. Они проверялись отдельно.

### 3.1 Все page-шаблоны

| Шаблон | Исходник |
|---|---|
|`/academy`|[app/academy/page.tsx:1](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/app/academy/page.tsx#L1)|
|`/academy/[direction]`|[app/academy/[direction]/page.tsx:1](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/app/academy/[direction]/page.tsx#L1)|
|`/academy/[direction]/[topic]`|[app/academy/[direction]/[topic]/page.tsx:1](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/app/academy/[direction]/[topic]/page.tsx#L1)|
|`/academy/[direction]/[topic]/practice`|[app/academy/[direction]/[topic]/practice/page.tsx:1](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/app/academy/[direction]/[topic]/practice/page.tsx#L1)|
|`/auth/continue`|[app/auth/continue/page.tsx:1](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/app/auth/continue/page.tsx#L1)|
|`/awakening`|[app/awakening/page.tsx:1](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/app/awakening/page.tsx#L1)|
|`/community`|[app/community/page.tsx:1](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/app/community/page.tsx#L1)|
|`/diagnostics`|[app/diagnostics/page.tsx:1](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/app/diagnostics/page.tsx#L1)|
|`/help`|[app/help/page.tsx:1](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/app/help/page.tsx#L1)|
|`/journal`|[app/journal/page.tsx:1](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/app/journal/page.tsx#L1)|
|`/legal/privacy`|[app/legal/privacy/page.tsx:1](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/app/legal/privacy/page.tsx#L1)|
|`/legal/terms`|[app/legal/terms/page.tsx:1](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/app/legal/terms/page.tsx#L1)|
|`/login`|[app/login/page.tsx:1](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/app/login/page.tsx#L1)|
|`/market`|[app/market/page.tsx:1](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/app/market/page.tsx#L1)|
|`/notifications`|[app/notifications/page.tsx:1](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/app/notifications/page.tsx#L1)|
|`/`|[app/page.tsx:1](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/app/page.tsx#L1)|
|`/plans`|[app/plans/page.tsx:1](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/app/plans/page.tsx#L1)|
|`/profile`|[app/profile/page.tsx:1](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/app/profile/page.tsx#L1)|
|`/profile-select`|[app/profile-select/page.tsx:1](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/app/profile-select/page.tsx#L1)|
|`/quests`|[app/quests/page.tsx:1](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/app/quests/page.tsx#L1)|
|`/settings`|[app/settings/page.tsx:1](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/app/settings/page.tsx#L1)|
|`/settings/[section]`|[app/settings/[section]/page.tsx:1](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/app/settings/[section]/page.tsx#L1)|
|`/verify-email`|[app/verify-email/page.tsx:1](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/app/verify-email/page.tsx#L1)|

### 3.2 Полный список конкретных адресов

Все перечисленные адреса посещены. Для /profile-select, /auth/continue и /awakening важно различать посещение URL и прохождение условий доступа: см. R/дополнительный Auth-проход. Фактическая форма выбора Guest→Account при конфликте профилей остаётся непроверенной.

| Адрес | Chromium RU/EN,13 размеров | Примечание |
|---|---|---|
|`/academy`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/auth/continue`|A|R в базовой матрице; дополнительные условия см. Auth и раздел12|
|`/awakening`|A|R в базовой матрице; дополнительные условия см. Auth и раздел12|
|`/community`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/diagnostics`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/help`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/journal`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/legal/privacy`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/legal/terms`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/login`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/market`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/notifications`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/plans`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/profile`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/profile-select`|A|R в базовой матрице; дополнительные условия см. Auth и раздел12|
|`/quests`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/settings`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/verify-email`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/settings/profile`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/settings/journal`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/settings/cloud`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/settings/account`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/settings/notifications`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/settings/interface`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/settings/privacy`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/basics`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/technical`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/fundamental`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/psychology`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/risk`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/discipline`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/basics/market-participants`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/basics/exchange-and-otc`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/basics/order-types`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/basics/spread-commission-slippage`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/basics/liquidity-and-sessions`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/basics/stocks-and-indices`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/basics/currency-pairs`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/basics/crypto-market`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/basics/futures-and-cfd`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/basics/pip-value`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/basics/margin-and-leverage`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/basics/swaps-and-rollover`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/basics/styles-and-timeframes`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/basics/demo-prop-live`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/technical/chart-types`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/technical/candles`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/technical/trend-and-range`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/technical/swings-and-structure-break`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/technical/multiple-timeframes`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/technical/support-and-resistance`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/technical/breakouts-and-false-breakouts`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/technical/atr-and-range`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/technical/volume`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/technical/moving-averages`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/technical/rsi-and-oscillators`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/technical/indicator-limits-and-overfitting`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/technical/liquidity-and-price-behavior`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/technical/price-action`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/technical/fibonacci-and-waves`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/technical/testing-a-method`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/fundamental/gdp-inflation-employment`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/fundamental/reading-a-release`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/fundamental/mom-yoy-seasonal`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/fundamental/leading-and-lagging`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/fundamental/policy-rate`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/fundamental/central-bank-meeting`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/fundamental/expectations-and-surprise`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/fundamental/yields-and-currencies`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/fundamental/risk-on-risk-off`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/fundamental/commodities-and-currencies`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/fundamental/event-calendar`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/fundamental/spreads-at-release`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/fundamental/company-earnings`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/psychology/probabilistic-thinking`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/psychology/streaks-and-randomness`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/psychology/outcome-and-decision-quality`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/psychology/confirmation-anchoring-survivorship`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/psychology/loss-aversion`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/psychology/overconfidence`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/psychology/fomo-and-impulse`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/psychology/tilt-after-losses`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/psychology/fatigue-and-decisions`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/psychology/reviewing-a-trade`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/psychology/recurring-mistakes`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/risk/risk-in-money-and-percent`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/risk/position-size`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/risk/stop-placement`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/risk/risk-reward`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/risk/expectancy`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/risk/drawdown-and-recovery`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/risk/daily-and-weekly-limits`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/risk/correlated-positions`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/risk/risk-of-ruin`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/risk/gaps-and-weekends`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/risk/prop-firm-limits`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/risk/leverage-as-risk`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/discipline/trading-plan`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/discipline/entry-and-exit-checklist`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/discipline/bad-day-rules`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/discipline/trade-journal`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/discipline/pre-session`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/discipline/post-session`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/discipline/weekly-review`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/discipline/plan-deviations`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/discipline/pause-after-a-limit`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/discipline/systematic-approach`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/discipline/changing-rules-without-overfitting`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/discipline/backtest-as-a-rule-check`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/basics/market-participants/practice`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/basics/order-types/practice`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/technical/trend-and-range/practice`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/technical/liquidity-and-price-behavior/practice`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/fundamental/gdp-inflation-employment/practice`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/fundamental/policy-rate/practice`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/psychology/confirmation-anchoring-survivorship/practice`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/psychology/fomo-and-impulse/practice`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/risk/risk-in-money-and-percent/practice`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/risk/drawdown-and-recovery/practice`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/discipline/trading-plan/practice`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|
|`/academy/discipline/trade-journal/practice`|A|Просмотр страницы/темы; не заявление о полном прохождении всех действий|

### 3.3 Вложенные состояния и размеры

| Состояние | RU | EN | Скриншоты390/1440 |
|---|---|---|---|
|home: `/`|A13|A13|ru: `screenshots/home-ru-390x844.png` (архив аудита) · en: `screenshots/home-en-390x844.png` (архив аудита)|
|journal-dashboard: `/journal?tab=dashboard`|A13|A13|ru: `screenshots/journal-dashboard-ru-390x844.png` (архив аудита) · en: `screenshots/journal-dashboard-en-390x844.png` (архив аудита)|
|journal-trades: `/journal?tab=trades`|A13|A13|ru: `screenshots/journal-trades-ru-390x844.png` (архив аудита) · en: `screenshots/journal-trades-en-390x844.png` (архив аудита)|
|journal-plan: `/journal?tab=plan`|A13|A13|ru: `screenshots/journal-plan-ru-390x844.png` (архив аудита) · en: `screenshots/journal-plan-en-390x844.png` (архив аудита)|
|journal-notes: `/journal?tab=notes`|A13|A13|ru: `screenshots/journal-notes-ru-390x844.png` (архив аудита) · en: `screenshots/journal-notes-en-390x844.png` (архив аудита)|
|journal-reports: `/journal?tab=reports`|A13|A13|ru: `screenshots/journal-reports-ru-390x844.png` (архив аудита) · en: `screenshots/journal-reports-en-390x844.png` (архив аудита)|
|journal-strategies: `/journal?tab=strategies`|A13|A13|ru: `screenshots/journal-strategies-ru-390x844.png` (архив аудита) · en: `screenshots/journal-strategies-en-390x844.png` (архив аудита)|
|journal-accounts: `/journal?tab=accounts`|A13|A13|ru: `screenshots/journal-accounts-ru-390x844.png` (архив аудита) · en: `screenshots/journal-accounts-en-390x844.png` (архив аудита)|
|profile-overview: `/profile?tab=overview`|A13|A13|ru: `screenshots/profile-overview-ru-390x844.png` (архив аудита) · en: `screenshots/profile-overview-en-390x844.png` (архив аудита)|
|profile-stats: `/profile?tab=stats`|A13|A13|ru: `screenshots/profile-stats-ru-390x844.png` (архив аудита) · en: `screenshots/profile-stats-en-390x844.png` (архив аудита)|
|profile-wardrobe: `/profile?tab=wardrobe`|A13|A13|ru: `screenshots/profile-wardrobe-ru-390x844.png` (архив аудита) · en: `screenshots/profile-wardrobe-en-390x844.png` (архив аудита)|
|profile-achievements: `/profile?tab=achievements`|A13|A13|ru: `screenshots/profile-achievements-ru-390x844.png` (архив аудита) · en: `screenshots/profile-achievements-en-390x844.png` (архив аудита)|
|profile-coins: `/profile?tab=coins`|A13|A13|ru: `screenshots/profile-coins-ru-390x844.png` (архив аудита) · en: `screenshots/profile-coins-en-390x844.png` (архив аудита)|
|profile-edit: `/profile?tab=edit`|A13|A13|ru: `screenshots/profile-edit-ru-390x844.png` (архив аудита) · en: `screenshots/profile-edit-en-390x844.png` (архив аудита)|
|market-overview: `/market?tab=overview`|A13|A13|ru: `screenshots/market-overview-ru-390x844.png` (архив аудита) · en: `screenshots/market-overview-en-390x844.png` (архив аудита)|
|market-chart: `/market?tab=chart`|A13|A13|ru: `screenshots/market-chart-ru-390x844.png` (архив аудита) · en: `screenshots/market-chart-en-390x844.png` (архив аудита)|
|market-calendar: `/market?tab=calendar`|A13|A13|ru: `screenshots/market-calendar-ru-390x844.png` (архив аудита) · en: `screenshots/market-calendar-en-390x844.png` (архив аудита)|
|market-news: `/market?tab=news`|A13|A13|ru: `screenshots/market-news-ru-390x844.png` (архив аудита) · en: `screenshots/market-news-en-390x844.png` (архив аудита)|
|market-economy: `/market?tab=economy`|A13|A13|ru: `screenshots/market-economy-ru-390x844.png` (архив аудита) · en: `screenshots/market-economy-en-390x844.png` (архив аудита)|
|market-watchlist: `/market?tab=watchlist`|A13|A13|ru: `screenshots/market-watchlist-ru-390x844.png` (архив аудита) · en: `screenshots/market-watchlist-en-390x844.png` (архив аудита)|
|quests-today: `/quests?tab=today`|A13|A13|ru: `screenshots/quests-today-ru-390x844.png` (архив аудита) · en: `screenshots/quests-today-en-390x844.png` (архив аудита)|
|quests-week: `/quests?tab=week`|A13|A13|ru: `screenshots/quests-week-ru-390x844.png` (архив аудита) · en: `screenshots/quests-week-en-390x844.png` (архив аудита)|
|quests-history: `/quests?tab=history`|A13|A13|ru: `screenshots/quests-history-ru-390x844.png` (архив аудита) · en: `screenshots/quests-history-en-390x844.png` (архив аудита)|
|quests-path: `/quests?tab=path`|A13|A13|ru: `screenshots/quests-path-ru-390x844.png` (архив аудита) · en: `screenshots/quests-path-en-390x844.png` (архив аудита)|
|academy-knowledge: `/academy?tab=knowledge`|A13|A13|ru: `screenshots/academy-knowledge-ru-390x844.png` (архив аудита) · en: `screenshots/academy-knowledge-en-390x844.png` (архив аудита)|
|academy-practice: `/academy?tab=practice`|A13|A13|ru: `screenshots/academy-practice-ru-390x844.png` (архив аудита) · en: `screenshots/academy-practice-en-390x844.png` (архив аудита)|
|academy-progress: `/academy?tab=progress`|A13|A13|ru: `screenshots/academy-progress-ru-390x844.png` (архив аудита) · en: `screenshots/academy-progress-en-390x844.png` (архив аудита)|
|academy-backtests: `/academy?tab=backtests`|A13|A13|ru: `screenshots/academy-backtests-ru-390x844.png` (архив аудита) · en: `screenshots/academy-backtests-en-390x844.png` (архив аудита)|
|settings-profile: `/settings/profile`|A13|A13|ru: `screenshots/settings-profile-ru-390x844.png` (архив аудита) · en: `screenshots/settings-profile-en-390x844.png` (архив аудита)|
|settings-journal: `/settings/journal`|A13|A13|ru: `screenshots/settings-journal-ru-390x844.png` (архив аудита) · en: `screenshots/settings-journal-en-390x844.png` (архив аудита)|
|settings-cloud: `/settings/cloud`|A13|A13|ru: `screenshots/settings-cloud-ru-390x844.png` (архив аудита) · en: `screenshots/settings-cloud-en-390x844.png` (архив аудита)|
|settings-account: `/settings/account`|A13|A13|ru: `screenshots/settings-account-ru-390x844.png` (архив аудита) · en: `screenshots/settings-account-en-390x844.png` (архив аудита)|
|settings-notifications: `/settings/notifications`|A13|A13|ru: `screenshots/settings-notifications-ru-390x844.png` (архив аудита) · en: `screenshots/settings-notifications-en-390x844.png` (архив аудита)|
|settings-interface: `/settings/interface`|A13|A13|ru: `screenshots/settings-interface-ru-390x844.png` (архив аудита) · en: `screenshots/settings-interface-en-390x844.png` (архив аудита)|
|settings-privacy: `/settings/privacy`|A13|A13|ru: `screenshots/settings-privacy-ru-390x844.png` (архив аудита) · en: `screenshots/settings-privacy-en-390x844.png` (архив аудита)|
|settings: `/settings`|A13|A13|ru: `screenshots/settings-ru-390x844.png` (архив аудита) · en: `screenshots/settings-en-390x844.png` (архив аудита)|
|community: `/community`|A13|A13|ru: `screenshots/community-ru-390x844.png` (архив аудита) · en: `screenshots/community-en-390x844.png` (архив аудита)|
|notifications: `/notifications`|A13|A13|ru: `screenshots/notifications-ru-390x844.png` (архив аудита) · en: `screenshots/notifications-en-390x844.png` (архив аудита)|
|plans: `/plans`|A13|A13|ru: `screenshots/plans-ru-390x844.png` (архив аудита) · en: `screenshots/plans-en-390x844.png` (архив аудита)|
|help: `/help`|A13|A13|ru: `screenshots/help-ru-390x844.png` (архив аудита) · en: `screenshots/help-en-390x844.png` (архив аудита)|
|legal-privacy: `/legal/privacy`|A13|A13|ru: `screenshots/legal-privacy-ru-390x844.png` (архив аудита) · en: `screenshots/legal-privacy-en-390x844.png` (архив аудита)|
|legal-terms: `/legal/terms`|A13|A13|ru: `screenshots/legal-terms-ru-390x844.png` (архив аудита) · en: `screenshots/legal-terms-en-390x844.png` (архив аудита)|
|login: `/login`|A13|A13|ru: `screenshots/login-ru-390x844.png` (архив аудита) · en: `screenshots/login-en-390x844.png` (архив аудита)|
|verify-email: `/verify-email`|A13|A13|ru: `screenshots/verify-email-ru-390x844.png` (архив аудита) · en: `screenshots/verify-email-en-390x844.png` (архив аудита)|
|profile-select: `/profile-select`|A13|A13|ru: `screenshots/profile-select-ru-390x844.png` (архив аудита) · en: `screenshots/profile-select-en-390x844.png` (архив аудита)|
|diagnostics: `/diagnostics`|A13|A13|ru: `screenshots/diagnostics-ru-390x844.png` (архив аудита) · en: `screenshots/diagnostics-en-390x844.png` (архив аудита)|
|auth-continue: `/auth/continue`|A13|A13|ru: `screenshots/auth-continue-ru-390x844.png` (архив аудита) · en: `screenshots/auth-continue-en-390x844.png` (архив аудита)|
|reports-time: `/journal?tab=reports`|A13|A13|ru: `screenshots/reports-time-ru-390x844.png` (архив аудита) · en: `screenshots/reports-time-en-390x844.png` (архив аудита)|
|reports-symbols: `/journal?tab=reports`|A13|A13|ru: `screenshots/reports-symbols-ru-390x844.png` (архив аудита) · en: `screenshots/reports-symbols-en-390x844.png` (архив аудита)|
|reports-risk: `/journal?tab=reports`|A13|A13|ru: `screenshots/reports-risk-ru-390x844.png` (архив аудита) · en: `screenshots/reports-risk-en-390x844.png` (архив аудита)|
|reports-strategies: `/journal?tab=reports`|A13|A13|ru: `screenshots/reports-strategies-ru-390x844.png` (архив аудита) · en: `screenshots/reports-strategies-en-390x844.png` (архив аудита)|
|reports-comparison: `/journal?tab=reports`|A13|A13|ru: `screenshots/reports-comparison-ru-390x844.png` (архив аудита) · en: `screenshots/reports-comparison-en-390x844.png` (архив аудита)|
|reports-backtests: `/journal?tab=reports`|A13|A13|ru: `screenshots/reports-backtests-ru-390x844.png` (архив аудита) · en: `screenshots/reports-backtests-en-390x844.png` (архив аудита)|
|reports-process: `/journal?tab=reports`|A13|A13|ru: `screenshots/reports-process-ru-390x844.png` (архив аудита) · en: `screenshots/reports-process-en-390x844.png` (архив аудита)|
|community-guilds: `/community`|A13|A13|ru: `screenshots/community-guilds-ru-390x844.png` (архив аудита) · en: `screenshots/community-guilds-en-390x844.png` (архив аудита)|
|community-arena: `/community`|A13|A13|ru: `screenshots/community-arena-ru-390x844.png` (архив аудита) · en: `screenshots/community-arena-en-390x844.png` (архив аудита)|
|community-myProfile: `/community`|A13|A13|ru: `screenshots/community-myProfile-ru-390x844.png` (архив аудита) · en: `screenshots/community-myProfile-en-390x844.png` (архив аудита)|
|awakening: `/awakening`|A13|A13|ru: `screenshots/awakening-ru-390x844.png` (архив аудита) · en: `screenshots/awakening-en-390x844.png` (архив аудита)|
|not-found: `/audit-nonexistent`|A13|A13|ru: `screenshots/not-found-ru-390x844.png` (архив аудита) · en: `screenshots/not-found-en-390x844.png` (архив аудита)|
|plan-week: `/journal?tab=plan`|A13|A13|ru: `screenshots/plan-week-ru-390x844.png` (архив аудита) · en: `screenshots/plan-week-en-390x844.png` (архив аудита)|

Полная машинная матрица с конкретными размерами, контролами, текстами и путями снимков: coverage.csv: `data/coverage.csv` (архив аудита). Базовые данные: inventory: `data/inventory.json` (архив аудита), core: `data/core-measurements.jsonl` (архив аудита), week: `data/week-measurements.jsonl` (архив аудита), Academy: `data/academy-measurements.jsonl` (архив аудита). Сводка/счётчики: audit-summary: `data/audit-summary.json` (архив аудита).

Служебные адреса /logout, /auth/callback, API, manifest и service worker не являются самостоятельными UI-страницами. Они не добавлены как фиктивные страницы в число122. Системная404 проверена отдельно. Реестр компонентов с dialog/Modal/Drawer включает43 файла, в том числе общие обёртки; это не43 независимых пользовательских окна. Реестр: `data/dialog-inventory.json` (архив аудита).

## 4. Реестр подтверждённых дефектов

|ID|Приоритет|Проблема|
|---|---|---|
|[AYRA-UI-001](#ayra-ui-001)|MAJOR|Кнопки нижней панели регистрации перекрываются|
|[AYRA-UI-002](#ayra-ui-002)|MAJOR|После сужения окна выбранная вкладка исчезает из видимой части навигации|
|[AYRA-UI-003](#ayra-ui-003)|MAJOR|Мини-статистика стратегии противоречит Reports при будущей сделке и неизвестном R|
|[AYRA-UI-004](#ayra-ui-004)|MAJOR|Шапка Journal сжимает описание до узкой колонки и пересекает текст с действиями|
|[AYRA-UI-005](#ayra-ui-005)|MINOR|Неровная композиция навигатора даты Plan|
|[AYRA-UI-006](#ayra-ui-006)|MINOR|Технические даты и терминология остаются в основном пользовательском слое|
|[AYRA-UI-007](#ayra-ui-007)|MINOR|Мобильная верхняя зона Reports вытесняет аналитику за первый экран|
|[AYRA-UI-008](#ayra-ui-008)|MINOR|Предупреждение live-финансов повторяется и в независимых секциях|
|[AYRA-UI-009](#ayra-ui-009)|MINOR|Дублирован заголовок управления счетами|
|[AYRA-UI-010](#ayra-ui-010)|MINOR|Часть мобильных действий существенно меньше стандарта44px|
|[AYRA-UI-011](#ayra-ui-011)|MINOR|Глобальная404 не локализована и не даёт понятного пути восстановления|
|[AYRA-UI-012](#ayra-ui-012)|MINOR|Инструкция гардероба описывает desktop-композицию на телефоне|
|[AYRA-UI-013](#ayra-ui-013)|MINOR|Гостевой баннер использует устаревшее общее обещание облака скоро|
|[AYRA-UI-014](#ayra-ui-014)|POLISH|Начальный баланс счёта выводится без единого числового форматирования|
|[AYRA-UI-015](#ayra-ui-015)|POLISH|Экстремальные числа не переполняют карточку, но разрываются посреди записи|
|[AYRA-UI-016](#ayra-ui-016)|MINOR|Community использует другой паттерн вкладок без программного active state|

<a id="ayra-ui-001"></a>
### AYRA-UI-001 — MAJOR: Кнопки нижней панели регистрации перекрываются

- **Маршрут:** /awakening.
- **Файл/строка:** [app/awakening/page.tsx:1092](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/app/awakening/page.tsx#L1092).
- **Размер, язык и состояние:** 390×844, RU; шаг 4, первый необязательный вопрос о целях.
- **Воспроизведение:** Создать только локальную тестовую регистрацию, перейти к шагу целей без ответа. Внизу одновременно доступны «Назад», пропуск шага, «Пропустить» и «Продолжить».
- **Подтверждённый дефект:** Пропустить: x=163,81…269,23; Продолжить: x=223,53…374,00. Прямоугольники перекрываются на 45,70 px при общей высоте 48 px. Часть текста и области нажатия закрыта соседней кнопкой. Это подтверждено изображением и DOM-геометрией, а не только предположением по CSS.
- **Ожидание:** Все доступные действия полностью видимы, их области нажатия не пересекаются.
- **Рекомендуемое исправление:** Перестроить только footer: на телефоне выделить основное действие в отдельную строку либо собрать вторичные действия без пересечения. Сохранить обработчики, обязательность вопросов и Auth.
- **Проверка исправления:** Проверка bounding boxes всех footer-кнопок на каждом шаге, 320/390/430 и 520 px высоты; RU/EN; клик по пропуску и keyboard.
- **Доказательства:** auth-onboarding-goal-390x844.png: `screenshots/auth-onboarding-goal-390x844.png` (архив аудита).


<a id="ayra-ui-002"></a>
### AYRA-UI-002 — MAJOR: После сужения окна выбранная вкладка исчезает из видимой части навигации

- **Маршрут:** /journal?tab=accounts; /market?tab=watchlist; /profile?tab=coins.
- **Файл/строка:** [components/ui/Tabs.tsx:54](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/components/ui/Tabs.tsx#L54).
- **Размер, язык и состояние:** 1440 → 390 px, RU/EN.
- **Воспроизведение:** Открыть одну из указанных вкладок на 1440 px, затем изменить ширину на 390 px без смены вкладки. Для сравнения открыть ту же страницу сразу на 390 px.
- **Подтверждённый дефект:** При первом мобильном открытии selected tab виден. После изменения ширины scrollLeft сбрасывается в 0, activeIndex не меняется, эффект показа активной вкладки повторно не выполняется. В EN: Accounts x=507,77…599,66 при контейнере16…374; Watchlist x=425,08…516,86; Coins x=420,55…487,13. Контент переключается правильно, дефект относится к видимости навигации.
- **Ожидание:** Активная вкладка полностью видна после resize/смены ориентации; сохраняются keyboard, scroll и единственное aria-selected.
- **Рекомендуемое исправление:** В общем Tabs согласовать перерасчёт видимой активной вкладки с ResizeObserver и появлением overflow. Не удалять горизонтальную навигацию и не возвращать glow.
- **Проверка исправления:** Regression 1440→390→1440 и 1024→390, прямой URL, Back/Forward и keyboard; проверять положение выбранной кнопки внутри tablist.
- **Доказательства:** extra-initial-journal-tab-accounts-en-390x844.png: `screenshots/extra-initial-journal-tab-accounts-en-390x844.png` (архив аудита) · extra-resized-journal-tab-accounts-en-390x844.png: `screenshots/extra-resized-journal-tab-accounts-en-390x844.png` (архив аудита) · extra-initial-profile-tab-coins-ru-390x844.png: `screenshots/extra-initial-profile-tab-coins-ru-390x844.png` (архив аудита) · extra-resized-profile-tab-coins-ru-390x844.png: `screenshots/extra-resized-profile-tab-coins-ru-390x844.png` (архив аудита).


<a id="ayra-ui-003"></a>
### AYRA-UI-003 — MAJOR: Мини-статистика стратегии противоречит Reports при будущей сделке и неизвестном R

- **Маршрут:** /journal?tab=strategies.
- **Файл/строка:** [components/journal/StrategiesTab.tsx:120](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/components/journal/StrategiesTab.tsx#L120).
- **Размер, язык и состояние:** 390 и 1440 px, RU/EN, синтетические сохранённые сделки.
- **Воспроизведение:** Использовать seedStatistics: стратегия связана с закрытыми сделками +2R, +10R (2001), отсутствующим R и +99R с датой2027-01-01. asOf браузера2026-12-05. Открыть карточку стратегии и Reports → Стратегии за всё время.
- **Подтверждённый дефект:** Карточка показывает 4 сделки и средний +27,75R: (2+10+99+0)/4. В getStrategyStats нет ограничения asOf, отсутствующий R суммируется как0, а знаменатель включает его. Reports исключает будущее наблюдение и показывает группе +12R с покрытием2/3. Независимо проверенное среднее по двум известным R —6R, а не27,75R. Win Rate сам по себе не объявлен ошибочным: outcome может быть известен при неизвестном R.
- **Ожидание:** Одинаковые методология/asOf и честное покрытие. Отсутствующий R не превращается в нулевой результат. UI не обещает полную финансовую статистику при частичной.
- **Рекомендуемое исправление:** Отдельный узкий PR с переиспользованием канонической проекции и coverage; не менять утверждённые формулы Reports. Потребуется независимое финансовое ревью.
- **Проверка исправления:** Future/open/deleted/unknown-R, несколько счетов, одинаковые периоды и timezone; независимые assertions ожидаемых значений.
- **Доказательства:** journal-strategies-ru-390x844.png: `screenshots/journal-strategies-ru-390x844.png` (архив аудита) · detail-reports-strategies-filled-ru-390x844.png: `screenshots/detail-reports-strategies-filled-ru-390x844.png` (архив аудита).


<a id="ayra-ui-004"></a>
### AYRA-UI-004 — MAJOR: Шапка Journal сжимает описание до узкой колонки и пересекает текст с действиями

- **Маршрут:** /journal?tab=plan и остальные вкладки кроме Dashboard.
- **Файл/строка:** [app/journal/page.tsx:507](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/app/journal/page.tsx#L507).
- **Размер, язык и состояние:** 320×844; также заметно на360/390, RU/EN.
- **Воспроизведение:** Открыть Journal → Plan на 320 px со стандартными Import/Export/Add Trade.
- **Подтверждённый дефект:** Три действия shrink-0 находятся справа в той же flex-строке. Описание слева распадается на8 строк; длинное слово рисковой аналитики уходит под область кнопок. На390RU шапка остаётся непропорционально высокой; Dashboard уже использует другой мобильный вариант.
- **Ожидание:** Понятная компактная шапка без пересечений, все действия доступны, описание читается нормально.
- **Рекомендуемое исправление:** Единая адаптивная композиция заголовка: отдельная строка действий на узком контейнере либо согласованное краткое описание; сохранить смысл и все операции.
- **Проверка исправления:** Общие Journal tabs на320/360/390, длинные RU/EN подписи, непересечение геометрии header actions и subtitle.
- **Доказательства:** journal-plan-ru-320x844.png: `screenshots/journal-plan-ru-320x844.png` (архив аудита) · journal-plan-ru-390x844.png: `screenshots/journal-plan-ru-390x844.png` (архив аудита) · journal-plan-en-390x844.png: `screenshots/journal-plan-en-390x844.png` (архив аудита).


<a id="ayra-ui-005"></a>
### AYRA-UI-005 — MINOR: Неровная композиция навигатора даты Plan

- **Маршрут:** /journal?tab=plan.
- **Файл/строка:** [components/journal/trading-plan/PlanToolbar.tsx:40](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/components/journal/trading-plan/PlanToolbar.tsx#L40).
- **Размер, язык и состояние:** 320/390 px, RU/EN, день и неделя.
- **Воспроизведение:** Открыть день; сравнить положение стрелок, Today и DateTimePicker с подписью. Переключиться на неделю.
- **Подтверждённый дефект:** Поле с верхней подписью имеет другую вертикальную геометрию, чем соседние стрелки и Today; смешаны локальные btn-ghost/btn-secondary и общий DateTimePicker. В неделе дата показана сырой строкой2026-11-30. Открытый календарь работает, Escape закрывает и возвращает фокус — это не сломанная логика выбора даты.
- **Ожидание:** Общий навигатор периода с едиными размерами и линией выравнивания; локализованная неделя.
- **Рекомендуемое исправление:** Переиспользуемая presentation-обёртка period navigation; единый Button и локализованный диапазон. Не менять day-key/timezone/Plan persistence.
- **Проверка исправления:** Default/open/focus, предыдущий/следующий/сегодня/неделя, RU/EN и короткое окно.
- **Доказательства:** extra-plan-calendar-ru-390x844.png: `screenshots/extra-plan-calendar-ru-390x844.png` (архив аудита) · extra-plan-week-ru-390x844.png: `screenshots/extra-plan-week-ru-390x844.png` (архив аудита).


<a id="ayra-ui-006"></a>
### AYRA-UI-006 — MINOR: Технические даты и терминология остаются в основном пользовательском слое

- **Маршрут:** /journal?tab=plan; /legal/privacy; /legal/terms.
- **Файл/строка:** [components/journal/PlanFactsCard.tsx:17](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/components/journal/PlanFactsCard.tsx#L17); [app/legal/privacy/page.tsx:23](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/app/legal/privacy/page.tsx#L23); [app/legal/terms/page.tsx:23](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/app/legal/terms/page.tsx#L23).
- **Размер, язык и состояние:** 390/1440 px, RU/EN.
- **Воспроизведение:** Открыть Plan в день/неделю и юридические страницы.
- **Подтверждённый дефект:** Plan показывает raw YYYY-MM-DD диапазон до основного редактора, плюс тяжёлые названия подтверждений и исторических версий. Legal выводит YYYY-MM-DD напрямую. В источниках и машинном экспорте ISO допустим; здесь это обычный текст интерфейса.
- **Ожидание:** В основном слое — короткие понятные названия и локализованные даты. Подробная Evidence-методология сохраняется в disclosure.
- **Рекомендуемое исправление:** Отделить короткую сводку Plan от подробностей; применять существующие локализованные date formatters без изменения timestamp/day-key и доказательной методологии.
- **Проверка исправления:** RU/EN, даты на границах года/DST, доступность подробностей с клавиатуры.
- **Доказательства:** extra-plan-week-ru-390x844.png: `screenshots/extra-plan-week-ru-390x844.png` (архив аудита) · legal-privacy-ru-390x844.png: `screenshots/legal-privacy-ru-390x844.png` (архив аудита).


<a id="ayra-ui-007"></a>
### AYRA-UI-007 — MINOR: Мобильная верхняя зона Reports вытесняет аналитику за первый экран

- **Маршрут:** /journal?tab=reports.
- **Файл/строка:** [components/journal/ReportsTab.tsx:521](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/components/journal/ReportsTab.tsx#L521); [components/journal/Reports.module.css:351](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/components/journal/Reports.module.css#L351).
- **Размер, язык и состояние:** 390×844, RU/EN; все8 секций.
- **Воспроизведение:** Открыть Reports на 390 px в RU без ручного скролла.
- **Подтверждённый дефект:** Шапка, Journal tabs,6 фильтров, дополнительная строка действий,8 внутренних вкладок и предупреждение занимают почти весь экран. Первый KPI начинается ниже видимой зоны; RU добавляет ещё одну строку по сравнению сEN. Данные доступны при прокрутке, расчёт не блокируется.
- **Ожидание:** На первом экране видны контекст, активные ограничения и начало полезной аналитики.
- **Рекомендуемое исправление:** Сначала исправить общую шапку; затем компактный мобильный toolbar с видимыми периодом/счётом и понятным количеством остальных активных фильтров. Все фильтры сохранить.
- **Проверка исправления:** Проверять вертикальный бюджет первого экрана, активные chips, сброс и сохранение фильтра при смене секции.
- **Доказательства:** journal-reports-ru-390x844.png: `screenshots/journal-reports-ru-390x844.png` (архив аудита) · journal-reports-en-390x844.png: `screenshots/journal-reports-en-390x844.png` (архив аудита).


<a id="ayra-ui-008"></a>
### AYRA-UI-008 — MINOR: Предупреждение live-финансов повторяется и в независимых секциях

- **Маршрут:** /journal?tab=reports → Backtests / Process / остальные.
- **Файл/строка:** [components/journal/ReportsTab.tsx:786](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/components/journal/ReportsTab.tsx#L786).
- **Размер, язык и состояние:** 390/1440 px, RU/EN, live finance coverage5/6.
- **Воспроизведение:** Иметь одну live-сделку безR, затем открыть Backtests с отдельной сохранённой Note и Process.
- **Подтверждённый дефект:** Общее сообщение о несопоставимых единицах/валютах показывается до Backtests и Process, хотя сохранённое исследование и evidence не зависят от отсутствующего liveR. ВR текст также советует использоватьR. Это не доказательство неправильных расчётов; проблема в контексте сообщения.
- **Ожидание:** Короткая конкретная причина рядом с недоступной метрикой. Независимые данные не выглядят заблокированными.
- **Рекомендуемое исправление:** Привязать сообщение к реально затронутому показателю/таблице, использовать имеющийся reason, сохранять coverage и методологию в деталях.
- **Проверка исправления:** НеполныйR, mixedcurrency, неизвестная percentbase; отдельные Notes и Process продолжают отображаться.
- **Доказательства:** detail-reports-backtests-filled-ru-390x844.png: `screenshots/detail-reports-backtests-filled-ru-390x844.png` (архив аудита) · detail-reports-process-filled-ru-390x844.png: `screenshots/detail-reports-process-filled-ru-390x844.png` (архив аудита).


<a id="ayra-ui-009"></a>
### AYRA-UI-009 — MINOR: Дублирован заголовок управления счетами

- **Маршрут:** /journal?tab=accounts.
- **Файл/строка:** [app/journal/page.tsx:664](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/app/journal/page.tsx#L664); [app/journal/page.tsx:719](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/app/journal/page.tsx#L719).
- **Размер, язык и состояние:** 390/1440 px, RU/EN; заполненная и пустая выборка.
- **Воспроизведение:** Открыть Accounts.
- **Подтверждённый дефект:** Одинаковый заголовок повторяется над одной и той же сеткой дважды; заметен даже при отсутствии счетов.
- **Ожидание:** Один заголовок секции и один clear empty state.
- **Рекомендуемое исправление:** Устранить presentation-дублирование, сохранить add/edit/archive/delete и данные.
- **Проверка исправления:** 0/1/много счетов, RU/EN, личный/проп/архив.
- **Доказательства:** journal-accounts-ru-390x844.png: `screenshots/journal-accounts-ru-390x844.png` (архив аудита) · auth-ru--journal-tab-accounts-390x844.png: `screenshots/auth-ru--journal-tab-accounts-390x844.png` (архив аудита).


<a id="ayra-ui-010"></a>
### AYRA-UI-010 — MINOR: Часть мобильных действий существенно меньше стандарта44px

- **Маршрут:** /journal?tab=plan; /journal?tab=accounts; Reports → Comparison.
- **Файл/строка:** [components/journal/trading-plan/PlanReviewSection.tsx:56](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/components/journal/trading-plan/PlanReviewSection.tsx#L56); [app/journal/page.tsx:762](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/app/journal/page.tsx#L762); [components/journal/ReportsTab.tsx:987](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/components/journal/ReportsTab.tsx#L987).
- **Размер, язык и состояние:** 390px, RU/EN.
- **Воспроизведение:** Открыть Review, карточку счёта и выбор сравниваемых групп.
- **Подтверждённый дефект:** Сохранённые размеры Review: звёзды36×36, Yes/Partly/No около28px высоты, emotion chips26px; Account actions около26px. В Comparison checkbox и подпись образуют плотную однострочную группу. Это нарушение принятого мобильного44px стандарта AYRA; само по себе не объявляется автоматическим нарушением WCAG2.2, где есть исключения и другой минимум.
- **Ожидание:** Удобные непересекающиеся touch targets без уменьшения шрифтов.
- **Рекомендуемое исправление:** Общие mobile target tokens, padding или самостоятельные44px строки; dense36px оставить desktop. Не менять результаты Review и финансовые фильтры.
- **Проверка исправления:** Измерять область label/button, а не размер SVG; focus-visible, keyboard и screen-reader names.
- **Доказательства:** detail-plan-review-filled-ru-390x844.png: `screenshots/detail-plan-review-filled-ru-390x844.png` (архив аудита) · journal-accounts-ru-390x844.png: `screenshots/journal-accounts-ru-390x844.png` (архив аудита) · detail-reports-comparison-filled-ru-390x844.png: `screenshots/detail-reports-comparison-filled-ru-390x844.png` (архив аудита).


<a id="ayra-ui-011"></a>
### AYRA-UI-011 — MINOR: Глобальная404 не локализована и не даёт понятного пути восстановления

- **Маршрут:** /audit-nonexistent (системный404).
- **Файл/строка:** [app/layout.tsx:1](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/app/layout.tsx#L1); app/not-found.tsx отсутствует на проверенном HEAD.
- **Размер, язык и состояние:** 390/1440px, RU/EN.
- **Воспроизведение:** Открыть неизвестный адрес вRU.
- **Подтверждённый дефект:** В оболочке AYRA виден стандартный Next.js текст This page could not be found; отдельной кнопки Назад/На главную в содержимом нет. Локализованные unknown-topic состояния Academy существуют и не равны этому дефекту.
- **Ожидание:** Локализованное объяснение с понятным возвратом и общей типографикой AYRA.
- **Рекомендуемое исправление:** Отдельный небольшой presentation-only not-found UI, сохранение HTTP404 и навигационной оболочки.
- **Проверка исправления:** RU/EN, directURL, Back, keyboard, status404.
- **Доказательства:** not-found-ru-390x844.png: `screenshots/not-found-ru-390x844.png` (архив аудита) · not-found-en-390x844.png: `screenshots/not-found-en-390x844.png` (архив аудита).


<a id="ayra-ui-012"></a>
### AYRA-UI-012 — MINOR: Инструкция гардероба описывает desktop-композицию на телефоне

- **Маршрут:** /profile?tab=wardrobe.
- **Файл/строка:** [lib/i18n/dictionaries/en.ts:4028](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/lib/i18n/dictionaries/en.ts#L4028); [components/profile/AppearanceSection.tsx:49](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/components/profile/AppearanceSection.tsx#L49).
- **Размер, язык и состояние:** 390px, RU/EN.
- **Воспроизведение:** На телефоне прокрутить к содержимому Wardrobe.
- **Подтверждённый дефект:** Текст говорит о персонаже слева; в мобильной композиции большая сцена расположена выше. Функциональность предпросмотра сохранена.
- **Ожидание:** Инструкция верна при любой адаптивной композиции.
- **Рекомендуемое исправление:** Нейтральная формулировка На персонаже/На сцене, качественные RU/EN; сцену не перемещать и не уменьшать.
- **Проверка исправления:** Мобильная и двухколоночная раскладки, сохранение preview/save/reset.
- **Доказательства:** detail-profile-wardrobe-filled-ru-390x844.png: `screenshots/detail-profile-wardrobe-filled-ru-390x844.png` (архив аудита).


<a id="ayra-ui-013"></a>
### AYRA-UI-013 — MINOR: Гостевой баннер использует устаревшее общее обещание облака скоро

- **Маршрут:** /.
- **Файл/строка:** [lib/i18n/dictionaries/ru.ts:5017](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/lib/i18n/dictionaries/ru.ts#L5017); [components/GuestBanner.tsx:1](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/components/GuestBanner.tsx#L1).
- **Размер, язык и состояние:** 390/1440px, RU/EN, Guest.
- **Воспроизведение:** Открыть Home вGuest.
- **Подтверждённый дефект:** Баннер предлагает войти, чтобы сохранять данные в облаке скоро. Settings и диагностика уже различают доступность Journal Cloud и локальный GameState. Одна общая фраза не объясняет готовые и ещё неподдерживаемые домены. Наличие полной GameState-синхронизации не утверждается.
- **Ожидание:** Точное короткое объяснение текущих возможностей без обещания, что весь прогресс уже синхронизируется.
- **Рекомендуемое исправление:** Согласовать RU/EN текст о готовности функций с существующими доменными контрактами; не включать flags и не реализовывать sync вUI PR.
- **Проверка исправления:** Guest/Auth, Journal sync on/off/error; текст не обещает синхронизацию GameState.
- **Доказательства:** home-ru-390x844.png: `screenshots/home-ru-390x844.png` (архив аудита) · settings-cloud-ru-390x844.png: `screenshots/settings-cloud-ru-390x844.png` (архив аудита).


<a id="ayra-ui-014"></a>
### AYRA-UI-014 — POLISH: Начальный баланс счёта выводится без единого числового форматирования

- **Маршрут:** /journal?tab=accounts.
- **Файл/строка:** [app/journal/page.tsx:754](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/app/journal/page.tsx#L754).
- **Размер, язык и состояние:** 390/1440px, RU/EN.
- **Воспроизведение:** Открыть карточку счёта с балансом10000 или большим числом.
- **Подтверждённый дефект:** Прямой JSX выводит10000 USD; группировка и локализованный формат не применены, в отличие от Profile Coins и других карточек.
- **Ожидание:** Единообразный читаемый формат суммы и валюты без изменения самого числа.
- **Рекомендуемое исправление:** Использовать канонический presentation formatter и ограничение ширины; не рассчитывать баланс заново.
- **Проверка исправления:** 0, дроби, большие значения, RU/EN, несколько валют.
- **Доказательства:** journal-accounts-ru-390x844.png: `screenshots/journal-accounts-ru-390x844.png` (архив аудита).


<a id="ayra-ui-015"></a>
### AYRA-UI-015 — POLISH: Экстремальные числа не переполняют карточку, но разрываются посреди записи

- **Маршрут:** /profile?tab=stats; /profile.
- **Файл/строка:** [components/profile/ProfilePresentation.module.css:9](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/components/profile/ProfilePresentation.module.css#L9); [components/profile/ProfilePresentation.module.css:16](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/components/profile/ProfilePresentation.module.css#L16).
- **Размер, язык и состояние:** 390px, stressfixture, RU/EN.
- **Воспроизведение:** Только в тестовом браузере задатьR/Coins порядка10^12.
- **Подтверждённый дефект:** За счёт overflow-wrap:anywhere R и сгруппированный Coins переносятся внутри числовой записи. Горизонтального overflow нет, но точное число трудно читать. Это крайний случай, не заявление о существующих пользовательских балансах.
- **Ожидание:** Устойчивое форматирование, не создающее впечатление двух разных значений.
- **Рекомендуемое исправление:** Продумать формат экстремального значения с доступным полным значением; не скрывать точность без явного пояснения и не менять финансовые значения.
- **Проверка исправления:** Экстремальные positive/negativeR, Coins; известный0 и Unknown; узкая реальная правая колонка.
- **Доказательства:** detail-profile-stats-stress-ru-390x844.png: `screenshots/detail-profile-stats-stress-ru-390x844.png` (архив аудита) · detail-profile-overview-stress-ru-390x844.png: `screenshots/detail-profile-overview-stress-ru-390x844.png` (архив аудита).


<a id="ayra-ui-016"></a>
### AYRA-UI-016 — MINOR: Community использует другой паттерн вкладок без программного active state

- **Маршрут:** /community.
- **Файл/строка:** [components/TabHeader.tsx:16](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/components/TabHeader.tsx#L16); [app/community/page.tsx:26](https://github.com/Malkis99/ayra_trading/blob/38d1ff022ccb1fa88b899c10a9906223cfc6f644/app/community/page.tsx#L26).
- **Размер, язык и состояние:** 390/1440px, RU/EN,4 вкладки.
- **Воспроизведение:** Сравнить вкладки Community с Journal/Academy/Profile и переключить их клавиатурой.
- **Подтверждённый дефект:** TabHeader переключает классы tab/on, но не сообщает aria-selected/aria-pressed/current. Выбранность доступна только визуально; стиль и keyboard-паттерн отличаются от общего Tabs. Неразработанная лента не считается дефектом сама по себе.
- **Ожидание:** Согласованная визуальная и доступная навигация; один понятный паттерн.
- **Рекомендуемое исправление:** Переиспользовать Tabs с корректными tabpanel либо единый button navigation pattern с состоянием; не создавать социальный backend.
- **Проверка исправления:** Одна выбранная вкладка, keyboard и accessible state,4 разных placeholder-содержимых.
- **Доказательства:** community-ru-390x844.png: `screenshots/community-ru-390x844.png` (архив аудита) · community-en-390x844.png: `screenshots/community-en-390x844.png` (архив аудита).

## 5. Подтверждение известных проблем владельца

| Проблема | Актуальный результат |
|---|---|
|Plan — дата/стрелки/выравнивание|Подтверждены AYRA-UI-005/006; календарь открывается, Escape/focus работают|
|Разные фильтры/Export|В Reports есть единый ReportsUI: chevron/padding/focus согласованы. Между Reports, native Backtest dates, legacy кнопками и Settings остаётся системная неоднородность. Унификация ниже|
|Навигационные стрелки|Смысл prev/next сохранён; Plan локальные кнопки отличаются по размерам от общего UI. Неверное направление действия не установлено|
|Hover/active/glow|Reports спокойный без сильного glow; sharedTabs activepaint подтверждён тестами. Community legacy отличается. Auth/Character имеют отдельный более яркий визуальный язык — не весь он является ошибкой|
|Счёт / Account picker|Одинаковый chevron, реальные синтетические счета, All, multi-select, Escape/outside. Двойная видимая надпись «Счёт» не воспроизведена. Accounts-page имеет дублированный заголовок и мелкие действия|
|Backtests наложение|В просмотренной форме, validation и таблице сохранённых Notes наложение не подтверждено. На мобильном таблица имеет намеренный горизонтальный scroll; это не документный overflow|
|Загруженность/компактность|Journal header и Reports mobile требуют уплотнения; не за счёт уменьшения шрифтов/targets|
|Activity7d как полоска|На проверенном main не воспроизводится:7дней — читаемая отдельная сетка;36 профильных E2E прошли|

## 6. Проверка разделов и функциональных сценариев

| Раздел | Проверка | Результат/граница |
|---|---|---|
|Home|Guest и fakeAuth; карточки, длинный ник, quick actions, global search/add|Основная композиция доступна. Market demo-карточки явно помечены DEMO; их нельзя принимать за котировки пользователя. Stale cloud-copy —013|
|Plan|Day/week, calendar, disclosure/backup picker, Review, пустой/сохранённый день|Layout/copy —005/006; target sizes —010. План/Review не пересчитывались|
|Journal Trades|Список/дни, реальные синтетические записи, AddTrade drawer, lowheight|Header —004; поля формы доступны через прокрутку. Полный жизненный цикл сохранения всех видов сделок не проходился этим аудитом|
|Reports|Все8 секций; selected, keyboardEnd; empty/filled; Account multi-select; More filters;R/$/%;CSV|Переключение контента/paint работает, E2E10 размеров-языков PASS. Общая warning-copy —008, mobileверх —007|
|Стратегии|Список, новая форма, Reports grouping|Форма открытаRU/EN Chromium/WebKit. Подтверждён data-integrity003, не исправлен|
|Счета/Prop|Список, AddAccount, создание только синтетического prop и wizard|Duplicate009, targets010, format014. Полный prop-rule engine не переаудирован|
|Backtest|Notes-form, validation, сохранение валидного synthetic study; Reports-table; Academy-link|Форма и сохранение с обоими языками/двумя engines работают. Редактирование/удаление backtest отдельным подтверждённым E2E в matchingmock окружении остаётся непроверенным — см. тесты|
|Profile|Overview/Statistics/Wardrobe/Achievements/Coins/editor; CharacterStage; независимый scroll; Back/Forward/reload|13 layout E2E PASS;36 Stats/Activity E2E PASS. Не удалялся персонаж/функции.015 — только extreme format|
|Profile activity|7/30/90/all; XP/quests; day-selection; empty/zero/full; DST; owner space|Сохранённые наблюдения, а не искусственный график. E2E фиксируют Guest→A→B→Guest в локальном тестовом scope; не доказательство Production cloud isolation|
|Market|6 вкладок; symbol picker; view settings; Sessions settings; Watchlist add|Собственная UI-оболочка проверена. External TradingView/stub и upstream не считаются протестированными; fallback/error состояния отделены|
|Quests|Today/week/history/path; personal quest wizard; day labels|Формы/empty/history видны;30-дневный lifecycle, reward claiming и экономика не переаудированы|
|Academy|6direction/78topic/12practice, search/filter, keyboardnavigation, answer feedback|A всех маршрутов, V верхнихmobile состояний; материалы в подготовке честно отмечены. Это не повторный редакционный фактчекинг всех уроков|
|Community|4 переключаемых placeholder-состояния|Неразработанная функция не названа регрессией; legacy navigation016|
|Settings|7 секций, языковой switch/reload, Guest/Auth, error notifications|Читаемые отдельные состояния. Journal/profile source labels просмотрены; destructive действия не выполнялись|
|Auth|Login/signup/forgot-password; draft/verifyinvalid; fakeconfirmation; onboarding|001 вfooter. Production email/password deliverability и реальные аккаунты не использовались|
|Diagnostics|Guest и подтверждённый fakeAuth; EN через UI/cookie|Язык при штатном переключении корректен. Первоначальный seededEN/localStorage безcookie — особенность фикстуры, не дефект|
|Plans/Help/Legal/404|RU/EN layouts, links, fixed-shell|Plans цены явно демонстрационные; оплат не было. Legal draft явно обозначен.404 —011|

## 7. RU/EN и форматы

Проверка реальных dictionary-модулей: **RU5414 / EN5414 ключей; missingRU0, missingEN0, расхождений {placeholder}0**. Результат: `data/dictionary-audit.json` (архив аудита). Это структурная проверка, а не гарантия естественности каждой строки.

Штатный Settings→English/Russian проверен в браузере с дальнейшей навигацией и reload. Help и Diagnostics получают нужный язык; соответствующие наблюдения: `data/language.jsonl` (архив аудита). Auth-EN переснят после исправления самой тестовой инициализации, которая раньше принудительно возвращалаRU при каждом переходе; это не регрессия приложения.

Подтверждённые локализационные замечания: raw даты Plan/Legal006; mobile wardrobe «слева»012; неоднозначное cloud скоро013; глобальная404 наанглийском011. В контролируемых основных RU/EN состояниях пропущенный ключ i18n вместо текста не обнаружен. Допустимые доменные обозначенияR/XP/Coins/Forex/SMC не помечались автоматически как непереведённые ошибки. Имена инструментов/синтетические пользовательские названия не обязаны переводиться.

Неравенство высоты RU иEN особенно заметно в Journal/Reports; это отражено004/007. Native date placeholders могут зависеть от языка/движка браузера: они не объявлены неправильным переводом приложения без отдельной проверки OS.

### 7.1 Терминология

Сейчас встречаются «Винрейт», «Доля прибыльных сделок», Win Rate и «Результат вR/Чистый результат». Не установлено, что различие в этих местах меняет формулу; для общего glossary предпочтительно «Доля прибыльных сделок / Win Rate» в обычном UI и единая короткая форма в таблицах. Process Score, ручной Review, подготовка и RPG Discipline должны остаться разными сущностями. Не заменять их одним процентом дисциплины ради краткости.

## 8. Единый дизайн-стандарт без редизайна

Визуальная идентичность уже существует: graphite surfaces, violet primary/focus, serif в имени и крупных смысловых заголовках, gold для редкого/достижений. CharacterStage сохранять оригинальным. Большие пустые области в deliberate empty/placeholder состояниях не равны ошибке геометрии; улучшать прежде всего действие и объяснение.

| Элемент | Каноническая основа | Что унифицировать |
|---|---|---|
|Кнопки|components/ui/Button.tsx:primary/secondary/ghost/danger; md44px, sm36px дляdesktop|Не создавать новые btn-* исключения для каждой страницы; mobile44px область, общий focus-visible и disabled|
|Вкладки|components/ui/Tabs.tsx|Сначала исправить resize002; затем Community на единый semantic pattern. Отдельные data filters не маскировать под tabs|
|Одно/множественный выбор|components/ui/forms/choice.tsx Segmented/ChipMultiSelect|Общие aria-checked/pressed, arrowkeys, focus и mobiletargets; Plan Review убрать локальные26px исключения|
|Input/Select/Autocomplete|components/ui/forms; field.tsx|Единые высоты, hint/error, отступ под chevron, долгие значения и labels|
|Reports toolbar|ReportsUI.tsx / ReportsUI.module.css|Сохранять уже исправленный единый chevron и спокойный outline; не возвращать native-white arrows и двойные rings|
|Дата/время|DateTimePicker + popover.tsx|Общие navigator composition и CivilDate formatting; локализовать только presentation, не timestamp/day-key|
|Export|Button + общий menu/disclosure pattern, существующие обработчики|Краткое Export/Экспорт, формат/состав в меню. Header и toolbar — разные плотности, но одинаковый focus/state|
|Cards/заголовки|ui/Card, SectionHeader; существующие tokens s1/s2/line|Одна иерархия heading/subtitle/action. Не вкладывать одинаковые заголовки и лишние рамки009|
|Modal/Drawer/Popover|ui/Modal, Drawer, forms/Popover|Одна Escape/outside/focus policy, scroll-area и safearea. Не привязывать положение к высоте длинной страницы|
|Empty/Error/Loading|ui/EmptyState, role=status/alert и существующие domain statuses|Unknown, knownzero, error, loading не сливать. Добавлять понятное действие, а не технический текст|
|Графики/календарь|Реальные существующие Reports charts и StatisticsActivity|Только реальные точки/наблюдения, честная единица/период, доступная подпись. Не делать случайные колебания|

Различия в высоте кнопок должны быть осмысленными вариантами общего компонента. Сам факт наличия36px desktopкнопки, goldachievement или glowсцены не является дефектом. Непоследовательность подтверждается сравнением **одинаковой роли и контекста**, а не требованием сделать весь интерфейс визуально одинаковым.

## 9. Accessibility и адаптивность

Подтверждены доступные selected-state/keyboardnavigation в основных Tabs и Reports; календарь закрывается Escape с возвратом фокуса; у профиля settingsgear44px. Стандарт44px не везде соблюдён010, Community active-state не программный016. Profile social unknown выводит тире и пояснение, а не выдуманные0.

На11 ширинах проверены размеры документа/контролов, snapshot, наличие/состояния. На390×520 и1440×520 проверены низкие окна. WebKit390×844/520 проходил отдельно; ключевые формы просмотрены лично. Это WebKit engine в локальном Playwright, **не реальный iPhone/Safari с системной клавиатурой и адресной строкой**. Уменьшение viewport — проверка низкой доступной области, а не доказательство корректной работы iOS VisualViewport.

Полная инструментальная WCAG/VoiceOver/NVDA сертификация, каждый foreground/background contrast во всех composite/glow состояниях и OS-level клавиатура не выполнены. Цветовая согласованность оценивалась визуально и поcomputed tokens; результаты не выданы за полное WCAG соответствие.

## 10. Тесты, сбои аудиторских сценариев и что они означают

Локальная production-сборка для fake-Supabase успешно завершена. Изменений исходников не было; новая GitHub CI не создавалась и не подменяется локальными тестами.

1. Существующие Academy Foundation6, Plan UI11, Reports Account2, Reports Navigation10, Profile Layout13: **42PASS**.
2. В том же запуске4 journal-backtest теста не прошли: fixtures seedGame рассчитаны на mock-auth, а используемый локальный production harness — fake-Supabase с обычным auth-gating. Error-context/trace показывают Login вместо целевой Notes-page; fixture не задаёт явный Guestchoice. Наблюдаемая причина невозможности целевого клика — перенаправление на Login; тест не дошёл до формы. Это **не классифицировано как доказанная регрессия Backtest**. Assertions/timeout/retry не менялись. Полный JSON: `data/targeted-playwright.json` (архив аудита), traces в test-results/.
3. Дополнительные существующие Profile Statistics/Activity: **36/36PASS**, включая настройки отображения, JSON export, owner-space, unknown/zero/full, extreme numbers,7/30/90/all и DST. JSON: `data/statistics-playwright.json` (архив аудита).
4. Собственные браузерные действия в изолированной синтетической среде: реальные сохранения valid backtest, validation, открытие form, CSV иJSON downloads, account All/multi-select/Escape/outside,8 Reports panels, Practice answer feedback, offline и восстановление сети. Действия: `data/final-actions.jsonl` (архив аудита), downloads: `data/downloads.jsonl` (архив аудита), backtest saves: `data/backtest-result.jsonl` (архив аудита).
5. В исходных auditter scripts были неудачные локаторы: Day/Week имеетrole=radio, а неtab; EN export называется Export filtered trades CSV; первый stage-slot вDOM наmobile скрыт, нужен visible; повторный fakeAuth nickname уже занят. Сценарии уточнены, результаты повторены. Такие timeout **не названы дефектами AYRA**. Исходные журналы сохранены.
6. В offlineWebKit наблюдались отклонённые RSC prefetch-запросы access-control/network при отключённой сети. Они сохранены вraw errors; это не доказательство renderercrash. На основных online маршрутах Chromium pageerrors не обнаружены.

Итого по существующим E2E: **78PASS,4 неуспешных запуска в неподходящем auth-harness**, без retries и ослабления assertions. Весь набор не называется GREEN. Для полного Backtest lifecycle нужен отдельный запуск4 исходных тестов в их штатном matchingmock окружении.

## 11. Обновлённая последовательность небольших PR — только после согласования

AYRA-UI-003 выделен в отдельный **бизнес-трек BL-01**. Его нельзя маскировать под визуальную полировку или исправлять изменением формул Reports. Все остальные UI PR сохраняют финансовые/экономические/Auth-контракты.

| Порядок | PR / направление | Scope | Приёмка |
|---|---|---|---|
|1 P1|UI-01 Shared Tabs resize|002: видимость выбранной вкладки при изменении ширины|Прямой mobileURL и1440→390→1440; один selected; клавиатура и Back/Forward|
|2 P1|UI-02 Onboarding footer|001: только геометрия действий на шагах опроса|Все footer-actions без пересечения320–430 и низкая высота; Auth/обязательность вопросов прежние|
|Отдельно P1|BL-01 Strategy statistics consistency|003: общий asOf/coverage, исключение future и корректная неизвестностьR через канонические проекции|Независимые ожидаемые значения, future/open/deleted/unknownR, счета/timezone; отдельное финансовое ревью|
|3 P1|UI-03 Journal header и Reports mobile toolbar|004/007, VN-007/020 (VN-018 — UI-07): убрать дублирующий subtitle, компактно разместить controls|Первый экран показывает начало результата; все фильтры и active-state доступны; не уменьшать touch targets|
|4 P2|UI-04 Plan presentation|005/006, VN-013–017: дата, backup/copy menu, понятная краткая сводка|Сохранить current/historical, общий лимит, Unknown, revisions и Plan persistence|
|5 P2|UI-05 Mobile control standard|010/016: Button/choice/focus и Community navigation|44px мобильная область нажатия, единый спокойный focus, доступный active-state; не ослаблять проверки|
|6 P2|UI-06 Accounts presentation|009/014, VN-012: один заголовок, локализованный тип, числовой formatter|0/1/many, несколько валют; исходные числа и accountmodel прежние|
|7 P2|UI-07 Reports context и Backtest copy|008, VN-018/019/021/023/024: контекстные оговорки, расширенная сводка по запросу|Независимые секции не выглядят заблокированными; неполнота и validation видны|
|8 P2/P3|UI-08 Profile polish|012/015, VN-025–030: краткие переходы/подсказки, экстремальные числа|CharacterStage, настройки, неизвестность, XP/Coins/источники не меняются|
|9 P2|CONTENT-01 FAQ/Help draft|15 тем из FAQ_MIGRATION_BACKLOG.md; редакционная структура и RU/EN|Утвердить определения и границы. Не вводить новые формулы, лимиты и обещания готовности|
|10 P2|UI-09 Home / Market minimalism|Повторы вступлений/disclaimer, пустой Watchlist/Focus, недействующие teasers;013|Сохранять demo/риски/source errors/timezone; без featureflags и внешних backend-изменений|
|11 P2|UI-10 Quests / Academy minimalism|Вступления/дублирующая справка и внутренние T11/T13|Критерии задания и награда до действия, локальность/ошибки видимы; уроки не сокращать до FAQ|
|12 P2|UI-11 Settings / Auth help / Legal /404|011, VN-048–054: очевидные descriptions, помощь входа, локализованные даты и404|Read-only редактура/навигация; юридические и необратимые предупреждения сохранены|

UI-09/10/11 при реальном diff дополнительно делить по модулю; это не разрешение объединить десятки экранов в один PR. В каждом UI PR нужны новые реальные до/после, RU/EN, keyboard, Chromium/WebKit и проверка конкретных размеров/состояний. Во всех PR сохраняются обязательные CI и независимое ревью. Никакие PR сейчас не создавались.

## 12. Неполное покрытие и оставшиеся проверки

Посещение всех адресов не означает прохождение каждого возможного состояния. Не проверены или проверены ограниченно:

- Фактическая conflict-choice страница /profile-select, копирование гостя с attachments, InitialSyncDialog, cloud SyncConflict и stale-writes. Базовый адрес перенаправлял наHome; это не визуальныйPASS самой формы. Не включался hostedpilot/доменная sync.
- Каждый шаг/подшаг onboarding во всех 11 размерах и2 языках; полностью сохранён RUfakeflow, показательные шаги/ENAuth и footer.001 доказан на конкретном RUшаге.
- FactoryReset/account deletion выполнение, подтверждение паролей/серверных удалений и destructive подтверждения. Ничего не удалялось.
- Productionemailдоставка, external OAuth, два настоящих UID, фактическая crossdevice consistency. Локальный owner-scope E2E не заменяет эти контракты.
- Реальный TradingView iframe/chart drawing, его menus и доступность; живые official news/economy/calendar upstream, rate-limit и stale-data во всех возможных формах.
- Все screenshot/lightbox/gallery states с большим количеством изображений, каждый ImportWizard шаг/ошибка файла, каждый tooltip всех domainконтролов. Реестр43файлов сохранён; просмотр общих компонентов не заменяет каждый их экземпляр.
- Полный30-дневный PersonalQuest completion/history, все state-dependent reward/Chronicle animations, весьинвентарь/редкие предметы. Награды/экономика не проверялись путём начислений.
- Каждый абзац12 Academy материалов на всех ширинах, каждый SVG/table/source popup в глубине статьи, полный rerun editorial math/проверка источников. Проверены маршруты/верхние layouts, Foundationkeyboard и Practicefeedback, а не повторена редакционная экспертиза.
- ФизическийiPhone, nativeSafari keyboard, safearea с реальнымbrowserchrome, Androidkeyboard, VoiceOver/NVDA и полная contrast/WCAGматрица.
- Всеcombinations account×period×currency×locale×dialog×network×viewport. Матрица baselineполная помаршрутам и заданным ширинам; состояния покрыты репрезентативно.
- Альтернативной светлой темы в доступном интерфейсе нет; доступный themeNote прямо описываетdarkgraphite. Полная комбинацияfocus/game modes не заявляется.
- Независимый CI/ProductionREADY не проверялись и не заявляются: Production не открывался. Не создавалась новая веткафичи/PR.

Следовательно, отчёт **не является разрешением объявить весь сайт UI PASS**. Следующий контрольный проход должен закрыть указанные рисковые модальные/условные состояния; уже проверенные baselineстраницы повторять без причины не нужно.

## 13. Доказательства и продолжение без повторного аудита

- Реестр дефектов JSON: `data/defects.json` (архив аудита).
- Инвентаризация: `data/inventory.json` (архив аудита), все размеры/языки CSV: `data/coverage.csv` (архив аудита), сводка: `data/audit-summary.json` (архив аудита).
- Просмотр доказательств: `EVIDENCE_INDEX.html` (архив аудита): поиск по разделу/языку/размеру и ссылки наоригиналы.
- Журнал ручного просмотра: `data/manual-review.json` (архив аудита); контактные листы: `data/review-manifest.json` (архив аудита).
- Результаты взаимодействий: `data/actions.jsonl` (архив аудита), дополнительные: `data/extra-actions.jsonl` (архив аудита), диалоги: `data/dialog-actions.jsonl` (архив аудита), уточнённые stage/strategy: `data/late-actions.jsonl` (архив аудита).
- Последний checkpoint: `data/checkpoint.json` (архив аудита), ядро: `data/checkpoint-core.json` (архив аудита), Academy: `data/checkpoint-academy.json` (архив аудита), неделя: `data/checkpoint-week.json` (архив аудита).

При продолжении брать этотHEAD и папку evidence; сначала проверять, не изменилсялиmain. Следующая непроверенная область — условные диалоги и глубокие state-dependent сценарии из раздела 12. Ошибки локаторов/окружения изсырых логов нельзя механически превращать в продуктовые дефекты.

## 14. Дополнение — Visual Noise & Minimalism

Дополнение подготовлено повторным визуальным анализом сохранённых реальных Playwright-снимков и проверкой соответствующих текстов/компонентов на HEAD **38d1ff022ccb1fa88b899c10a9906223cfc6f644**. Удалённый main при дополнении повторно проверен: тот же SHA. Новый полный runtime-проход/CI не запускался. Исходники, PR#290 и Production не изменялись.

### 14.1 Как читать выводы

Базовые16 замечаний остаются отдельным реестром. Ниже **56 редакционных решений, а не56 новых технических дефектов**:9 DELETE,17 SHORTEN,12 MERGE,4 MOVE TO FAQ и14 KEEP.47 элементов опираются на лично просмотренные снимки (V);9 — на исходник и сохранённый текст, без полного визуального просмотра этого элемента (T). T не является визуально подтверждённым дефектом: рекомендацию нужно проверить в интерфейсе перед реализацией.

DELETE удаляет дублирующий текст/пустую рекламную оболочку, но не данные/возможность. SHORTEN сохраняет смысл. MERGE объединяет подачу, а не разные показатели/дни/счета. MOVE TO FAQ касается общей справки; важная для текущего решения часть остаётся рядом с действием. KEEP защищает информацию от механического минимализма.

**Отсутствие overflow не означает визуальногоPASS.** Отдельно оцениваются число конкурирующих блоков, повторения, читаемость, основные действия, контекст данных и доступность. Не предлагается уменьшать всё до мелкого шрифта или скрывать активные ограничения.

### 14.2 Реестр элементов

| ID / проверка | Страница / компонент | Текущий текст или элемент | Почему пересмотреть | Решение | Что изменится | Доказательство |
|---|---|---|---|---|---|---|
|VN-001 · V|Global · components/brand/SiteFooter.tsx|Trade · Train · Evolve рядом с повторным логотипом внизу рабочих страниц|Слоган не помогает следующему действию и повторяет бренд верхней навигации.|SHORTEN|Компактный footer на мобильном; юридические ссылки остаются.|снимок: `screenshots/sheet-13.png` (архив аудита)|
|VN-002 · V|Home · app/page.tsx:260|Добрый день · {ник}, твой путь начинается|Длинная приветственная фраза конкурирует с именем и рабочими карточками.|SHORTEN|Короткое приветствие и ник; стартовое объяснение только при первом входе.|снимок: `screenshots/sheet-01.png` (архив аудита)|
|VN-003 · V|Home / Guest · components/GuestBanner.tsx|Сохраните свои данные / Войти, чтобы сохранить данные в облаке (скоро)|Заголовок и пояснение повторяют CTA, а слово скоро не различает готовность доменов.|SHORTEN|Одна точная строка о Guest и вход; без обещания полной синхронизации.|снимок: `screenshots/sheet-01.png` (архив аудита)|
|VN-004 · T|Home · components/home/SharedBlocks.tsx|Сообщество / Скоро здесь появятся посты трейдеров / Перейти в сообщество|Отдельный teaser ведёт к пока неработающей социальной функции.|DELETE|Убрать рекламную карточку с Home до готовности; навигация Community сохраняется.|Текст + исходник; визуально не подтверждено|
|VN-005 · T|Home · components/home/SharedBlocks.tsx|ИИ-бриф дня / Доступно в Pro и Elite: разбор событий дня и сценарии если/то|Длинный upsell занимает место среди рабочих действий.|SHORTEN|Короткая ссылка на возможности тарифа; никакой имитации готового анализа.|Текст + исходник; визуально не подтверждено|
|VN-006 · V|Home / market demo · components/home/SharedBlocks.tsx|ДЕМО-ДАННЫЕ, ДЕМО и финальная оговорка о нереальных котировках|Обозначение демонстрационных данных необходимо для правильного понимания.|KEEP|У каждой демонстрационной визуализации сохраняется очевидная маркировка; это не FAQ.|снимок: `screenshots/review-desktop-01.png` (архив аудита)|
|VN-007 · V|Journal · app/journal/page.tsx:507|Торговый журнал, риск-аналитика и структура процесса|Раздел уже назван Журнал, назначения перечислены во вкладках; текст ухудшает мобильную шапку.|DELETE|Название и действия помещаются без узкой текстовой колонки; AYRA-UI-004.|снимок: `screenshots/journal-plan-ru-320x844.png` (архив аудита)|
|VN-008 · V|Journal / Notes · components/journal/NotesTab.tsx|Заметки трейдера / Свободные приватные заметки, наблюдения и анализ|Описание пересказывает название.|DELETE|Один заголовок и кнопки создания, фильтры ближе к списку.|снимок: `screenshots/sheet-02.png` (архив аудита)|
|VN-009 · V|Journal / Strategies · components/journal/StrategiesTab.tsx|Управление торговыми системами и чек-листами правил (1/10)|Общее объяснение избыточно; использованный лимит имеет отдельный практический смысл.|SHORTEN|Оставить короткий счётчик лимита, без длинного определения функции.|снимок: `screenshots/sheet-03.png` (архив аудита)|
|VN-010 · V|Journal / Strategies · components/journal/StrategiesTab.tsx|Мало данных: 4 сделок|Оценочная фраза визуально обесценивает доступную статистику; число уже показано.|MERGE|Один нейтральный счётчик сделок и честное покрытие. Числовую логику исправлять отдельно в BL-01.|снимок: `screenshots/journal-strategies-ru-390x844.png` (архив аудита)|
|VN-011 · V|Accounts · app/journal/page.tsx:664,719|Управление счетами — два одинаковых заголовка|Прямое дублирование над одной сеткой.|DELETE|Один заголовок; AYRA-UI-009.|снимок: `screenshots/journal-accounts-ru-390x844.png` (архив аудита)|
|VN-012 · V|Accounts · app/journal/page.tsx|Отдельные PERSONAL и USD в карточке, валюта у суммы|Тип и валюта нужны, но раздельные декоративные метки избыточны; PERSONAL является служебным enum.|MERGE|Одна спокойная строка типа/валюты; тип локализован как Личный / Personal, валюта суммы однозначна. Имя счёта не изменяется.|снимок: `screenshots/journal-accounts-ru-390x844.png` (архив аудита)|
|VN-013 · V|Plan · components/journal/trading-plan/PlanDayActions.tsx|Резервная копия планов; Копировать из предыдущего дня отдельными крупными рядами|Вспомогательные операции занимают верхний экран до самого планирования.|MERGE|Меню действий рядом с датой; backup/copy остаются доступными, ничего не удаляется.|снимок: `screenshots/sheet-02.png` (архив аудита)|
|VN-014 · V|Plan · components/journal/PlanFactsCard.tsx|План, процесс и самоанализ; Подтверждения актуальности вручную; Нажатия Завершить обзор; Дни без исторической версии лимита|Техническая терминология и событийные счётчики занимают главный слой редактора.|SHORTEN|Краткие понятные статусы; определения и детальные факты остаются в Подробностях, общая методология — в FAQ. Evidence и provenance сохраняются.|снимок: `screenshots/sheet-02.png` (архив аудита)|
|VN-015 · T|Plan · components/journal/DailyPlanOverview.tsx|Сводка риска/чек-листа над теми же редактируемыми полями|Повторная крупная карточка может дублировать уже видимые значения. Исторические и текущие показатели не равнозначны.|MERGE|Одна компактная текущая сводка. Историческое подтверждение остаётся отдельным и не смешивается с текущим лимитом.|Текст + исходник; визуально не подтверждено|
|VN-016 · T|Plan · components/journal/trading-plan/PlanBiasSection.tsx; PlanLevelsSection.tsx; PlanEventsSection.tsx|Направление рынка не задано…; Уровни не добавлены…; События календаря не добавлены…|Три объясняющих empty state рядом с одинаковыми Добавить повторяют действие.|SHORTEN|Короткий empty state и одна явная кнопка; примеры доступны при первом заполнении или в Help.|Текст + исходник; визуально не подтверждено|
|VN-017 · T|Plan / risk · components/journal/DailyPlanOverview.tsx|Лимиты плана не заменяют правила проп-счёта; остаток риска и риск позиций здесь не рассчитываются|Это ограничение области расчёта; удаление создаст ложное понимание риска.|KEEP|Короткая, но видимая оговорка рядом с лимитами; подробное определение можно продублировать в FAQ.|Текст + исходник; визуально не подтверждено|
|VN-018 · V|Reports / all sections · components/journal/ReportsTab.tsx:786|Единицы или база несопоставимы либо данные неполны… Используйте R…|Одна общая длинная фраза повторяется независимо от причины, даже в Backtests/Process.|SHORTEN|Конкретная причина у затронутой метрики; покрытие сохранить; общая методология — FAQ/подробности. AYRA-UI-008.|снимок: `screenshots/review-deep-04.png` (архив аудита)|
|VN-019 · V|Reports / Overview · components/journal/ReportsTab.tsx|Чистый результат/Суммарный R, Средний R/Средний результат и повторная расширенная сводка|Часть одних и тех же результатов повторяется на нескольких уровнях карточки.|MERGE|Основные KPI один раз; расширенная статистика раскрывается по запросу. Уникальные метрики не удаляются.|снимок: `screenshots/review-deep-02.png` (архив аудита)|
|VN-020 · V|Reports / toolbar · components/journal/ReportsTab.tsx|Шесть постоянно раскрытых фильтров и отдельные строки дополнительных действий на телефоне|Редко меняемые параметры занимают место первичного результата.|MERGE|Видимые период/счёт и активные ограничения; остальные фильтры доступны в единой панели. Не скрывать факт активного фильтра.|снимок: `screenshots/sheet-02.png` (архив аудита)|
|VN-021 · V|Reports / Process · components/journal/ReportsTab.tsx|Ручные сохранённые оценки и правила, не объективная проверка брокером. Прибыль не равна дисциплине. Анализ не начисляет награды.|В одном постоянном баннере смешаны происхождение данных, методология и экономика.|SHORTEN|Оставить короткую подпись По записям AYRA и явную природу самооценки; общие объяснения — FAQ.|снимок: `screenshots/review-deep-04.png` (архив аудита)|
|VN-022 · V|Reports / Process · components/journal/ReportsTab.tsx|Сравнение с текущим планом. Лимит общий для всех счетов. В выборке… По всем счетам…|Без этого выбранная часть сделок может выглядеть как доказательство соблюдения общего лимита.|KEEP|Компактная строка остаётся рядом с результатом; не переносить её целиком в FAQ.|снимок: `screenshots/review-deep-04.png` (архив аудита)|
|VN-023 · V|Backtest / form · components/journal/BacktestModal.tsx:153|Сохраните итог ручной проверки сетапа на истории. Это запись в Журнале, а не финансовая рекомендация.|Первая часть пересказывает название формы. Природа исследования и оговорка важны.|SHORTEN|Кратко: Ручное исследование. Не является финансовой рекомендацией. Поля начинаются выше.|снимок: `screenshots/review-deep-04.png` (архив аудита)|
|VN-024 · V|Backtest / validation · components/journal/BacktestModal.tsx|Проверьте поля и конкретные ошибки периода/количества/вывода|Ошибки непосредственно помогают исправить запись; это не декоративные предупреждения.|KEEP|Сохранить summary ошибок и привязку к полям, фокус и единицы. Не прятать в FAQ.|снимок: `screenshots/review-deep-04.png` (архив аудита)|
|VN-025 · V|Profile / Overview · components/profile/JournalActivity.tsx|Открыть отчёты; Подробнее в статистике в одной небольшой карточке|Два соседних пути конкурируют, хотя оба полезны.|SHORTEN|Один основной переход, второй вторичный; период30дней/все счета и неполнота остаются видимыми.|снимок: `screenshots/review-deep-01.png` (архив аудита)|
|VN-026 · V|Profile / identity · components/profile/OverviewTab.tsx; SocialStats.tsx|Ник, настройки, статус, звание, уровень, XP, Coins; социальные тире и Нет подтверждённых данных|Это утверждённая сводка профиля и честное состояние источника, а не случайный шум.|KEEP|Сохраняются данные и действия; допускается только аккуратная иерархия. Unknown не превращается в0.|снимок: `screenshots/review-deep-01.png` (архив аудита)|
|VN-027 · V|Profile / Statistics · components/profile/StatisticsActivity.tsx|Период, Дней с данными, Нет данных/Записанный ноль, легенда интенсивности|Без подписи неизвестный день можно ошибочно принять за отсутствие активности.|KEEP|Сохранить различие состояний, период и выбранный день. Метод расчёта — в уже существующих Подробностях/FAQ.|снимок: `screenshots/review-deep-01.png` (архив аудита)|
|VN-028 · V|Profile / Wardrobe · components/profile/AppearanceSection.tsx:49|Изменения сразу видны на персонаже слева. Нажми Сохранить, чтобы применить их везде.|Указание слева неверно на mobile; инструкция длиннее нужного.|SHORTEN|Предпросмотр на персонаже. Сохраните изменения. / Preview on your character. Save your changes.|снимок: `screenshots/review-deep-02.png` (архив аудита)|
|VN-029 · V|Profile / CharacterStage · components/CharacterStage.tsx|Большая сцена, вращение, экипировка, backgrounds, анимации|Ключевая идентичность и функциональность AYRA, явно сохранённая владельцем.|KEEP|Сцена не удаляется ради минимализма. Декоративное свечение не переносится на обычные controls.|снимок: `screenshots/review-desktop-04.png` (архив аудита)|
|VN-030 · V|Profile / Achievements / Coins · components/profile/AchievementsTab.tsx; CoinsTab.tsx|Причина блокировки, условия достижения, история начислений и дата начала истории|Условия объясняют доступность предмета/награды и границу данных.|KEEP|Сохранить фактические условия и ограничение истории; не заменять баланс на заработок и не выдумывать события.|снимок: `screenshots/review-deep-02.png` (архив аудита)|
|VN-031 · V|Market · app/market/page.tsx:77|Анализ рынков: сессии, графики, календарь, новости и экономика|Подзаголовок перечисляет соседние вкладки.|DELETE|Название Рынок и вкладки без повторного каталога функций.|снимок: `screenshots/sheet-07.png` (архив аудита)|
|VN-032 · V|Market / disclaimers · app/market/page.tsx:81; components/market/OfficialNews.tsx|Не является финансовой рекомендацией в общей шапке и повторно в карточках|Одинаковая оговорка повторяется на одном экране. Само предупреждение необходимо.|MERGE|Один постоянно доступный видимый disclaimer на экран; самостоятельный modal сохраняет собственное предупреждение.|снимок: `screenshots/sheet-06.png` (архив аудита)|
|VN-033 · V|Market / time · components/market/MarketCalendarNews.tsx|Время — в вашем поясе: Грузия, стандартное время · UTC+4 и аналогичные длинные подписи|Полное название пояса повторяется и занимает строки. Источник времени важен.|SHORTEN|Кратко указать источник времени иUTC offset; полное название пояса в tooltip. Не смешивать время устройства, профиля и биржи.|снимок: `screenshots/sheet-06.png` (архив аудита)|
|VN-034 · V|Market / News · components/market/OfficialNews.tsx|Только официальные источники, повторы склеены, шум (праздники, пиар, надзор) отсеян…|Подробности редакционной фильтрации не нужны для открытия новости.|MOVE TO FAQ|Коротко Официальные источники; активная важность остаётся в filters. Метод отбора — Help.|снимок: `screenshots/sheet-06.png` (архив аудита)|
|VN-035 · V|Market / Economy · components/market/MarketEconomy.tsx|Подтверждённые макроэкономические данные и контекст рынка|Общее обещание не добавляет действий к заголовку Экономика США.|DELETE|Выше сами показатели; реальные статусы источника, единица, период и ревизия сохраняются.|снимок: `screenshots/sheet-07.png` (архив аудита)|
|VN-036 · V|Market / Watchlist · components/market/MarketWatchlist.tsx|Список пуст: добавьте…; отдельная карточка Рыночный фокус: добавьте инструмент…|Два блока требуют одно и то же первоначальное действие.|MERGE|Один empty state с Добавить инструмент; после выбора появляется полноценный Market Focus.|снимок: `screenshots/sheet-07.png` (архив аудита)|
|VN-037 · V|Market / view settings · components/market/ChartViewSettings.tsx|Вид хранится на этом устройстве; на телефоне карточка стоит под графиком; панель TradingView всегда слева|Часть описывает техническую реализацию и повторяет подписи вариантов. Локальность настроек полезна.|SHORTEN|Одна короткая подпись о локальном сохранении, остальные пояснения — tooltip/FAQ, доступные варианты сохраняются.|снимок: `screenshots/review-deep-05.png` (архив аудита)|
|VN-038 · V|Quests / core tasks · components/quests/QuestItem.tsx|Готово, когда…; Самоотчёт/Журнал; конкретное условие выполнения|Пользователь должен знать, что будет засчитано, и откуда подтверждение.|KEEP|Короткое проверяемое условие перед действием, награда и природа подтверждения. Не переносить всю проверку в FAQ.|снимок: `screenshots/sheet-07.png` (архив аудита)|
|VN-039 · V|Quests / My path · components/quests/PersonalPath.tsx:52|Мой путь + длинное вступление + Ваш путь ещё не начат + ещё одно объяснение начала|Три вступления ведут к одному действию.|MERGE|Один заголовок, коротко30 дней и Создать квест; счётчик слотов сохраняется.|снимок: `screenshots/sheet-08.png` (архив аудита)|
|VN-040 · T|Quests / path rules · components/quests/PersonalPath.tsx:428|ПРАВИЛА ПУТИ, категории достижений, таблица наград, Квесты авторов скоро|Большой постоянно раскрытый справочник отвлекает от сегодняшнего действия.|MOVE TO FAQ|Общая справка — Help. Условия и награда выбранного квеста показываются до подтверждения создания. Coming soon teaser убрать.|Текст + исходник; визуально не подтверждено|
|VN-041 · T|Quests / local data · components/quests/PersonalPath.tsx:453|До серверной синхронизации… только в этом браузере… очистка данных сайта удалит|Предупреждает о возможной потере и отсутствии межустройственных данных.|SHORTEN|Одна заметная строка Только на этом устройстве; точная оговорка о потере данных у очистки и в деталях. Не скрывать ограничение.|Текст + исходник; визуально не подтверждено|
|VN-042 · V|Academy / navigation · app/academy/page.tsx:42|Знания, практика и развитие трейдера|Название Академия и вкладки уже задают назначение.|DELETE|Контент и поиск поднимаются выше без потери образовательного материала.|снимок: `screenshots/sheet-09.png` (архив аудита)|
|VN-043 · V|Academy / Practice intro · components/academy/PracticeCatalog.tsx:25; components/academy/PracticeView.tsx:38|Отвечайте, нажимайте Проверить и читайте разбор…; описания расчётов/ситуаций/поиска ошибок|Объясняет очевидную последовательность кнопок на каждой практике.|MOVE TO FAQ|Основной экран: тема, прогресс и задание. Короткий статус локального сохранения остаётся.|снимок: `screenshots/review-academy-15.png` (архив аудита)|
|VN-044 · V|Academy / Progress · components/academy/ProgressOverview.tsx|В empty state и ниже повторяется информация о хранении на устройстве|Одна и та же ограниченность сообщается дважды.|MERGE|Один empty state с CTA и одна короткая подпись о локальности/изоляции; детали — Help.|снимок: `screenshots/sheet-09.png` (архив аудита)|
|VN-045 · V|Academy / lessons · components/academy/MaterialView.tsx|Объяснения, примеры, схемы, типичные ошибки, источники|Это основной продукт страницы урока, не лишняя инструкция к кнопке.|KEEP|Не переносить учебные материалы в FAQ и не сокращать смысл ради количества экранов.|снимок: `screenshots/review-academy-11.png` (архив аудита)|
|VN-046 · V|Academy / unpublished / Backtest · components/academy/TopicView.tsx; app/academy/page.tsx:53|Тема уже есть на карте… объяснения и практика появятся…; Раздел находится в разработке (T13)|Длинное обещание и внутренний taskID не помогают действию.|SHORTEN|Материал готовится / Coming soon; ясный переход к доступным материалам. TaskID убрать.|снимок: `screenshots/review-academy-02.png` (архив аудита)|
|VN-047 · V|Community · app/community/page.tsx:26|Сообщество трейдеров…; Вкладка: Лента; (T11); Сообщество и публикации Лента в dashed-блоке|Один placeholder окружён повторным названием и техническим кодом этапа.|MERGE|Один короткий честный empty state; убрать внутренний код и дублирующий декоративный блок, вкладки сохраняются.|снимок: `screenshots/sheet-13.png` (архив аудита)|
|VN-048 · V|Settings / section headers · app/settings/[section]/page.tsx|Профиль — Знакомство, ник и о себе; Интерфейс — Язык; Приватность — AI-анализ, условия и политика|Подзаголовки пересказывают поля следующей карточки.|DELETE|Один заголовок и сами настройки; опасные/неочевидные последствия остаются около controls.|снимок: `screenshots/sheet-10.png` (архив аудита)|
|VN-049 · V|Settings / Cloud · components/DeviceDataCard.tsx:259|Длинный абзац, где после входа искать перенос/удаление гостя и что не переносится само|Пошаговая навигационная справка занимает много места, но граница переноса важна.|SHORTEN|Коротко о локальном Guest и отдельном аккаунте; подробный маршрут — Help. Перед переносом/удалением все последствия показываются.|снимок: `screenshots/sheet-11.png` (архив аудита)|
|VN-050 · V|Auth / Login · app/login/page.tsx|Раньше входил по коду и пароля нет?… нажми Забыли пароль…|Постоянная инструкция относится к отдельной группе пользователей.|MOVE TO FAQ|Сохранить заметный Забыли пароль и Помощь со входом; миграционная инструкция — Help, Auth-поведение не меняется.|снимок: `screenshots/sheet-15.png` (архив аудита)|
|VN-051 · V|Auth / registration and verification · app/login/page.tsx; app/verify-email/page.tsx|Согласие, возрастное ограничение, статус кода и ошибка Неверный или просроченный код|Нужно для безопасного решения и восстановления после ошибки.|KEEP|Не прятать согласие/ошибку и не делать кнопку без объяснения disabled-состояния.|снимок: `screenshots/review-deep-16.png` (архив аудита)|
|VN-052 · T|Plans · app/plans/page.tsx:64,143|Подписка расширяет… цены демонстрационные повторено вверху и внизу|Дублируется один длинный текст. Ограничение демонстрационных цен важно.|MERGE|Один короткий видимый блок рядом с тарифами: цены демонстрационные, преимуществ в наградах нет.|Текст + исходник; визуально не подтверждено|
|VN-053 · V|Plans · app/plans/page.tsx:115|Текущий план как badge и как большая disabled-кнопка|Вторая метка не выполняет действия.|DELETE|Один badge Текущий план; аккуратная высота карточек без фиктивного CTA.|снимок: `screenshots/sheet-13.png` (архив аудита)|
|VN-054 · V|Help / Legal · app/help/page.tsx; app/legal/privacy/page.tsx; app/legal/terms/page.tsx|Вопросы FAQ, юридические тексты и ЧЕРНОВИК ДОКУМЕНТА|Это назначение справочной/юридической страницы; draft важен для достоверности.|KEEP|Улучшать навигацию и локализацию дат; не удалять документы, обязательные предупреждения и юридические ссылки.|снимок: `screenshots/sheet-14.png` (архив аудита)|
|VN-055 · V|Diagnostics · components/diagnostics/DiagnosticsPanel.tsx|Fingerprint, build, источники, подтверждённость, read-only пояснение|Техническая информация здесь является целью страницы.|KEEP|Оставить диагностические данные на diagnostics; не переносить их на Home/Profile.|снимок: `screenshots/sheet-16.png` (архив аудита)|
|VN-056 · T|All forms / destructive actions · components/settings/DeleteAccountDialog.tsx; components/ConfirmDialog.tsx; components/journal/SyncConflictDialog.tsx|Последствия удаления, замены версии, несохранённых изменений, ошибки чтения/сохранения|Это защита от потери данных, а не устранимый информационный шум.|KEEP|Текст последствий остаётся непосредственно перед подтверждением. Не подтверждать визуальный PASS непросмотренным диалогам.|Текст + исходник; визуально не подтверждено|

### 14.3 Отдельное наблюдение RU/EN, обнаруженное в дополнении

**L10N-ADD-01 · MINOR · Accounts:** app/journal/page.tsx:733 выводит a.type напрямую под CSS uppercase. На RU карточке виден служебный PERSONAL. Доказательство: Accounts RU: `screenshots/journal-accounts-ru-390x844.png` (архив аудита). Это не часть первоначальных16. Предлагается отображать существующий переведённый тип «Личный / Personal», сохранив enum/data. Связано с VN-012 и UI-06. Этот факт дополнительно исключает заявление о полном визуальном RU/EN соответствии.

### 14.4 FAQ / Help Center

[Полный редакционный backlog](docs/ui/FAQ_MIGRATION_BACKLOG.md):15 тем с перечислением переносимого и обязательного остатка вUI. FAQ не реализован, мёртвые ссылки не добавлены.

| ID | Тема | Источник | Что перенести | Что оставить в рабочем UI |
|---|---|---|---|---|
|FAQ-01|Guest, аккаунт и облако|VN-003, VN-049|Что хранится на устройстве, что связано с UID, какие домены реально синхронизируются, чем экспорт отличается от переноса.|В UI оставить фактический статус источника, ограничение локальности и предупреждение о потере данных. Не обещать полную синхронизацию.|
|FAQ-02|План, подготовка и Review|VN-014, VN-015|Разница между сохранением плана, отметкой подготовки, нажатием завершения и заполненным Review.|Текущий статус/неподтверждённость остаются рядом с действием.|
|FAQ-03|План на момент сделки и текущий план|VN-014, VN-022|Почему текущее сравнение не доказывает историческое соблюдение; зачем нужны revisions и asOf.|В UI сохранить прямую подпись Сравнение с текущим планом и Unknown при неизвестной истории.|
|FAQ-04|Общий лимит и фильтр счетов|VN-017, VN-022|Почему выбор части счетов не меняет общий лимит; отличие Plan limits и Prop Rules.|Общий характер лимита и выбранная/общая выборка остаются видимыми.|
|FAQ-05|Заполнение плана|VN-016|Примеры направления, уровней, событий и чек-листа.|Названия полей, единицы и необходимый краткий пример/validation сохраняются.|
|FAQ-06|R, деньги, проценты и полнота|VN-018, VN-019|Сопоставимость валют, база процентов, неизвестные данные и интерпретация частичного покрытия.|У каждой недоступной метрики остаётся конкретная причина; известное значение с неполнотой не выдаётся за полное.|
|FAQ-07|Process Score и самооценка|VN-021|Источники, сохранённые оценки, отличие процесса от прибыли и RPG Discipline; просмотр не начисляет награды.|В UI остаётся маркировка источника/самоотчёта, без нового Discipline Score.|
|FAQ-08|Ручные бэктесты|VN-023|Что означает ручная Note, её отличие от live-трейдов и брокерской верификации; как читать результаты.|Природа исследования, disclaimer и ошибки формы остаются на месте.|
|FAQ-09|История активности|VN-027|Что учитывается в заданиях/XP; различие неизвестного дня и записанного нуля; timezone и срок хранения.|Легенда, период, источник времени и неполнота остаются у календаря.|
|FAQ-10|Предпросмотр персонажа|VN-028|Предпросмотр, сохранение, сброс и владение предметом.|Кнопки Save/Reset, состояние несохранённых изменений, locked/owned остаются видимыми.|
|FAQ-11|Market: источники и время|VN-033, VN-034, VN-037|Отбор официальных новостей, importance, источник времени и настройки вида/их локальность.|Текущий timezone, важность фильтра, фактическая свежесть/ошибка источника и финансовый disclaimer сохраняются.|
|FAQ-12|Личные квесты|VN-039, VN-040, VN-041|Правила30 дней, ранги, самоотчёт, ограничения, прекращение без наказаний и таблица наград.|Условия конкретного выбора, ожидаемая награда и способ подтверждения показываются до создания/завершения. Условия нельзя менять редактурой.|
|FAQ-13|Как работать с Академией|VN-043, VN-044|Запуск практики, Проверить, разбор, продолжение черновика, хранение результатов и отсутствие награды за просмотр.|Статус сохранения/ошибки, версия несовместимого черновика и локальность остаются в UI. Сами уроки остаются в Academy.|
|FAQ-14|Помощь со входом|VN-050|Переход от старого входа по коду к паролю, восстановление доступа.|Forgot password, доступная помощь, validation и безопасные сообщения Auth сохраняются. Не менять Auth-контракты.|
|FAQ-15|Тарифы и ограничения|VN-052|Что расширяет тариф, что не влияет на XP/рейтинги, демонстрационный характер показанных цен.|Существенные условия и демонстрационный статус цены остаются рядом с выбором тарифа.|

Обязательный KEEP: реальные ошибки/состояние сохранения, validation и доступное объяснение disabled; irreversible/delete/overwrite/unsaved предупреждения; источник времени/период/единица; фактическая неполнота; различие Unknown и0; общий лимит и выбранная часть счетов; current-plan против исторического события; local-only/draft/demo; условия засчитывания действия и награда до подтверждения; юридические согласия,16+, финансовая оговорка.

Учебная страница Academy существует для объяснения темы: её материал, схемы, примеры и источники не являются лишним текстом. Diagnostics существует для технических сведений: fingerprint/build/source там уместны. Original CharacterStage — часть утверждённой идентичности, а не случайная декорация.

### 14.5 Предлагаемая иерархия экранов

| Семейство | Основная функция / действие | Оставить в главном слое | Вторичный слой |
|---|---|---|---|
|Home|Продолжить сегодняшнюю работу|Ближайшие реальные действия и состояние|Teasers и общее обучение не конкурируют с задачами|
|Plan|Заполнить/проверить план выбранного дня|Дата, поля, общий лимит, подготовка, Review|Backup/copy, методология и подробные источники|
|Trades / Notes / Accounts / Strategies|Найти/создать/изменить запись|Список, активный фильтр и основное действие|Редко используемые controls и справка|
|Reports|Понять доступный результат выборки|Период,счёт,единица,активные ограничения,KPI,неполнота|Дополнительные метрики и определения|
|Profile|Сводка реального прогресса и управление персонажем|Оригинальная сцена, идентичность, реальные выбранные блоки|Подробности источников/расширенная статистика|
|Market|Найти инструмент/событие|Поиск, фильтр, время/источник, результат|Общая методология и настройки вида|
|Quests|Понять и выполнить следующее действие|Критерий, источник подтверждения, награда, статус|Общая система рангов/история правил|
|Academy|Изучить материал/решить задание|Содержательный урок или вопрос|Общие инструкции пользования платформой|
|Community / Academy pending|Понять доступность|Один честный empty state и рабочий путь дальше|Внутренние taskIDs и повторная декоративная рамка удаляются|
|Settings / Auth|Изменить настройку/войти безопасно|Control, последствия, сохранение/ошибка|Пошаговая справка и миграционная история|
|Plans / Legal / Help / Diagnostics|Выбрать/понять условия/получить помощь|Существенные условия либо сам справочный/диагностический материал|Повторная реклама и декоративные дубли не нужны|

### 14.6 Что действительно проверено визуально

«V» означает анализ изображения моделью, не независимое ручное ревью владельца или физический тест iPhone. Контактные листы помогают сравнить композицию; мелкая копия сверялась с сохранённым текстом/исходником. Ни122адреса, ни5117наблюдений не равны5117лично просмотренным снимкам.

| Семейство | Визуальный анализ изображений | Только автоматическое/ограничение |
|---|---|---|
|Home|RU/EN390 и1440, верх страницы|Все остальные размеры baseline; отдельные нижние teasers только T|
|Journal|Dashboard/Trades/Plan/Notes/Reports/Strategies/Accounts RU/EN390/1440; Plan320 оригинал|Не каждый размер/состояние каждой карточки просмотрен лично|
|Reports|Все8 секций RU/EN в базовых390/1440; глубокийRU-контент,Account/More/units/export|Глубокие EN/empty/stress просмотрены выборочно; автоматическая матрица шире|
|Profile|Все5 вкладок иeditor RU/EN390/1440; deepRU; выбранные empty/stress; Overview1024|Не каждый предмет/достижение/owner case — визуальныйPASS|
|Market|Все6 вкладок RU/EN390/1440; picker/view settings|Внешний TradingView stub, не настоящий iframe; все menu/state permutations не проверены|
|Quests|Today/week/history/path RU/EN390/1440, RUwizard|Нижний полный справочник и30-дневные state-dependent окна — T/неполно|
|Academy|Все4 вкладки390/1440; верх всех96вложенных адресов RU/EN390|Вложенные адреса на других размерах — A; все абзацы/SVG/источники/вопросы глубоко не просматривались|
|Community / Settings / Plans / Help / Legal|RU/EN390/1440 на контактных листах|Не все нестандартные ошибки/изменения настроек|
|Auth|Login иVerify missing RU/EN; Signup, onboarding-goal, Verify error —RU; выбранные fakeAuthSettings RU/EN|Не весь onboarding/registration/password lifecycle во всехязыках/размерах|
|Diagnostics|Guest RU иEN через штатный switch; отдельный fakeAuth|Base seededEN снимок былRU из-за cookie и не принят как ENPASS; данные настоящего аккаунта не читались|
|System404|RU/EN390/1440|Другие системные500/chunk-failure/loading states полностью не покрыты|
|WebKit|Лично просмотрены показательные Trade390×520 иDate390×520|184основных наблюдения иостальные formshots — преимущественно A, не личныйPASS каждого снимка|

На320/360/375/414/430/768/1024/1280/1920 и высоте520 основной объём — автоматическая геометрия/сохранённые снимки; отдельные оригиналы просмотрены, как отмечено выше. Страниц, вообще не затронутых визуальным анализом по семейству, среди обычных основных разделов нет. Но условные /profile-select, InitialSync/Conflict и другие окна нельзя считать просмотренными из-за визуального анализа их redirect/общей обёртки. Подробный журнал: data/manual-review.json.

### 14.7 Уточнение специальных проверок

**Дата Plan:** логика открытия/закрытия работает, неровная геометрия и rawweek-date остаются005/006. **Controls/Export:** единый ReportsUI есть; глобальное единообразие не достигнуто из-за legacybtn/nativecontrols/Community. **Arrows/navigation:** неверного направления действия не установлено; resize002 и семантика016 подтверждены. **States/glow:** Reports спокойный, активныйpaint работает; весь hover/focus/disabled набор всех controls не покрыт; сцена/Auth имеют осмысленный более яркий язык. **Compactness:** Journal/Reports/Plan/Questssправка требуют удаления повторов, а не меньшего шрифта. **Accounts:** picker без прежней лишней надписи, но009/010/014 и L10N-ADD-01. **Backtest:** наложение в проверенных формах не воспроизведено;4 lifecycle E2E не завершены в matchingmock окружении, поэтому полногоPASS нет. **RU/EN:** структурная parity5414/5414 —PASS, полное визуальное/редакционное соответствие —неPASS. **Design system:** идентичность общая, единое использование компонентов неполное.

Принятие будущего UI PR: реально сравнить до/после на одинаковом состоянии; найти главное действие без чтения длинного вступления; сохранить важные ограничения и все существующие возможности; проверить keyboard/touch/focus, RU/EN и выбранные viewport. Не подменять визуальное ревью отсутствием overflow или зелёнымCI.

### 14.8 Границы дополнения

Полный список непроверенного в разделе 12 остаётся действующим. Это дополнение не добавляет визуальныйPASS9 элементамT,43 компонентамdialog целиком, physicalSafari, realUID crossdevice, liveupstream, всемсостояниям loading/error и всемшагам onboarding. Оно не является разрешением на удаление источников/предупреждений или реализацию уже предложенныхPR.

### 14.9 Проекты кратких RU/EN формулировок

Это предложения для согласования, не внесённые в словари строки. Удаляемые дубли удаляются одинаково вRU/EN; не нужно заменять их новым описанием той же функции.

| Контекст | RU | EN | Сохранить рядом |
|---|---|---|---|
|Guest|Данные гостя — только на этом устройстве.|Guest data stays on this device.|Действие входа, реальные ограничения источника|
|Пустое направление Plan|Направление не задано.|No market bias set.|Добавить инструмент|
|CurrentPlan|Сравнение с текущим планом.|Compared with the current plan.|Общий лимит и полнота всехсчетов|
|НеполныйR|R: данные по5 из6 сделок.|R: data for5 of6 trades.|Самрезультат/точная причинаUnknown|
|Wardrobe|Предпросмотр на персонаже. Сохраните изменения.|Preview on your character. Save your changes.|Save/Reset, unsaved-state|
|Pendingраздел|Раздел готовится.|Coming soon.|Рабочий путь к доступной функции|
|Academyсохранение|Прогресс сохраняется на этом устройстве.|Progress is saved on this device.|Фактический статус сохранения/ошибка|
|Backtest|Ручное исследование. Не является финансовой рекомендацией.|Manual study. Not financial advice.|Реальная форма и validation|
|Accounttype|Личный|Personal|Неизменный enum вданных|

Числа впримере5/6 иллюстрируют существующее coverage, а не новую норму/порог. РеальныйUI обязан использовать фактические значения. Временные/финансовые/наградазначимые фразы проходят доменное ревью; сокращение не должно менять правило.
