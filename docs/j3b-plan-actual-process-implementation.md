# J3-B — Plan vs Actual + Reports Process Integration

Base: `6df81c3d7e2f7be79b67421574b3d69eb6a31220`, main после #256. Ветка `codex/j3b-plan-actual-process`. Исходная база J3-A — `c1d449f2bc01b30f2efd682893af2f4c214af2a6`.

До переработки UI вся работа сохранена локальным checkpoint `73791f2`; актуальный main включён merge-коммитом `7cf858f`. Notifications из main не переписываются. Изначальный технический интерфейс заменён после замечаний владельца, вычисления Evidence 1.1 сохранены.

## Короткий аудит и минимальный diff

- `plan-facts.ts` уже содержит Evidence 1.1, recorded opens, preparation/checklist/Review, typed reasons, coverage, asOf и source versions. `executionEvidence` уже различает пустые оценки и сохранённый score=0. Эти вычисления не изменены и не дублируются.
- `ReportsTab.tsx` использовал финансовую выборку закрытий и показывал Process только при наличии закрытых сделок. Plan-only и open-only наблюдения туда не попадали.
- `JournalProvider.refresh` читает текущий owner repository синхронно, но массивы и sync flags ранее не имели acquisition owner/generation tag. Строка owner в FactContext сама не является авторизацией.
- `AuthProvider` уже предоставляет activeSpaceId, isSpaceReady, authGeneration и подтверждённый профиль. Cloud repository уже защищает свои поздние ответы и подписки; второй engine/запрос/очередь не нужны.
- В `reportTrades` выделен существующий предикат metadata filters в `reportTradeMatches`. Его использует и прежняя closed-trade проекция, и открытая выборка evidence. Формулы, closedAt/period semantics финансов и Process Score не менялись.

## Контракт источника и readiness

`JournalProvider` добавляет только read metadata: `evidenceSnapshot` (plans/trades из того же синхронного repository read, owner и authGeneration) и `evidenceSourceScope` (owner/generation существующего status read). Новая генерация того же владельца требует повторного чтения, а не присвоения новой метки старым массивам. Существующие refresh/storage/space/cloud subscriptions продолжают читать текущий repository, не payload сторонней вкладки.

`journalEvidence` не читает storage, не подписывается, не пишет и не вызывает награды. UI допускает snapshot только при совпадении acquisition owner/generation, текущего storage space, Auth space readiness и подтверждённого profile context. Статус источника тоже должен принадлежать этому owner/generation. При переключении A → B → Guest → A старые факты скрыты до нового чтения. Это consumer gate существующих границ, не замена Auth/RLS и не новая авторизация данных.

Состояния: loading, local, cloud_confirmed, pending, partial, conflict, invalid_context. До готовности нет фиктивного пустого нуля. Для offline/error, initial/pending/blocked sync и конфликтов доступные записанные факты помечены неполными, owner-wide итог и окончательное сравнение cap скрыты как Unknown. Local означает полноту доступной локальной копии, cloud_confirmed — успешный текущий обмен; ни одно не означает полноту broker history.

Нового persisted cache нет. Отображение пересчитывается из свежих revisions/tombstones/context; повторное чтение/reload/filters не мигрирует историю и не даёт XP/Coins. Demo trades не соединяются с реальными планами.

## Семантика Plan vs Actual

- Evidence использует строгие `openedAt <= asOf`, profile IANA timezone и календарный day key. Открытые/импортированные сделки включаются; deleted/future/invalid opens исключаются существующей методологией. Финансовая статистика Reports продолжает использовать закрытия.
- Период берётся из Reports; all-time — все валидные записанные дни, а не перебор пустых дат. Отсутствие записи/сделки не становится нарушением.
- Account multi-select и все metadata filters применяются к записанным открытиям через общий предикат. Планы общие для owner и остаются видимыми при фильтрации сделок.
- По дням раздельно показаны: открытия со всеми фильтрами; открытия выбранных счетов до прочих filters; все доступные записанные открытия owner до account/instrument/strategy/etc filters.
- Current maxTrades сравнивается отдельно с выбранными счетами и всеми счетами owner. Отфильтрованное within не является общим within. Current risk/loss параметры отображаются в сохранённых единицах R/% без расчёта фактического риска.
- Timing означает firstSavedAt до первого выбранного открытия, не доказательство содержания тогдашнего плана. Current planRevision не является историей версий. Historical limit/risk compliance остаётся Unknown без pre-entry snapshot/сопоставимого риска (либо N/A без открытий).
- Подготовка, checklist и ruleChecks — ручные сведения. Review Complete, полнота шести групп полей и явная самооценка — отдельные факты. Legacy default yes не превращается в ответ. Known0 остаётся известным нулём.
- Coverage показывается с единицей каждого факта: планы, сделки, пункты, правила, структура секций, группы полей, сравнения. Не объединяется в общий процент/Discipline Score. Confirmed не означает broker-verified; отсутствие нарушения не доказывает соблюдение.
- Первый экран — выбранный торговый день, четыре компактные карточки: сделки/текущий общий лимит, план до первого открытия, подготовка/чек-лист, завершённость/полнота разбора. День выбирается из записанных дней в локализованном selector, период — прежними Reports filters. Количество записей не увеличивает высоту первого экрана.
- Мини-индикаторы показывают только определённые отношения: открытия/текущий лимит, выполненные/существующие пункты checklist и заполненные группы Review. Это не общий процент дисциплины, не качество разбора и не финансовая формула. Нулевой/Unknown знаменатель не превращается в progress 0%.
- Цвет сопровождается текстом: зелёный — записанное соответствующее состояние, красный — только превышение текущего общего cap в полной доступной выборке, жёлтый — частичные сведения, серый — Unknown/N/A. Исторический риск не окрашивается как нарушение. Жёлтый локальный warning не переиспользует achievement gold token.
- «На что обратить внимание» содержит не более двух фактических наблюдений, например о числе открытий относительно текущего cap или пустом завершённом Review; нет финансовых рекомендаций, мотивационных фраз и вымышленных нарушений. No evidence → нейтральное отсутствие дополнительных выводов.
- Один закрытый «Подробности и источники» содержит смысловые группы (план/факт, подготовка, риск, разбор) и отдельное раскрытие исходных записей. Coverage, причины Unknown, методология 1.1/asOf, локализованные даты/timezone, source IDs/versions доступны только там. Сырые названия полей и reason codes заменены RU/EN пояснениями. Есть ссылки на Plan и Trades; ссылка Trades открывает существующее представление без обещания фильтрации по дню.
- Дизайн использует существующие tokens. В актуальном AYRA определена только тёмная тема (`color-scheme: dark`); предпочтение ОС light проверено без добавления новой темы.

## Проверки

- Unit/integration: readiness/loading, stale owner/generation, A→B→Guest→A, новый вход того же owner, cloud pending/error/conflict/offline, saved revisions, storage notification второго устройства, DST gap/fold/profile-day, все filters, mixed broker accounts, known0/Unknown, frozen-input purity, финансовые golden regressions, Process Score.
- Browser: RU/EN × 360/390/768/1024/1440, выбранный account within / owner exceeded, open/import/future/deleted/imprecise records, Review complete без самооценки, score0, provenance, read-only Journal/Game/awards, reload/offline, восемь Reports sections и navigation.
- Fake-Supabase: два независимых контекста/устройства, confirmed cloud evidence, offline partial/Unknown owner total, сохранность исходных финансовых cloud rows и восстановление сессии. Это локальный stand-in, не production.
- TypeScript/lint/production builds и полный GitHub CI фиксируются на финальном HEAD в Draft PR. Старый CI J3-A не выдаётся за CI J3-B. Пороговые assertions, таймауты, retries и Auth checks не ослабляются.

## Ограничения и rollback

Ранее потерянные broker records/pre-entry plan/risk/timezone snapshots не реконструируются. Invalid opens исключены J3-A, а не выдаются за доказанное отсутствие торговли. Ручные сведения не становятся objective compliance. Snapshot не является публичным Auth boundary; его нельзя заполнять чужими массивами. Profile timezone для аккаунта берётся из подтверждённого Auth profile, Guest — из загруженного локального профиля. Исторического timezone snapshot нет.

Это не новый Profile/Identity UI и не RPG Discipline. J3-C требует отдельного задания. Notifications #256, экономика, Chronicle, SQL/RLS, cloud schema/engine, Auth contract и финансовые формулы не менялись. Новых зависимостей нет. Откат frontend-кода удаляет read model/UI; пользовательские данные и финансовая история не нуждаются в downgrade.

## Локальная приёмка финального dashboard

- 139 unit/integration PASS в 12 целевых файлах: adapter/readiness, реальные repository reads и ownership, RU/EN UI, J3-A regressions, Reports finance, сохранённый Process Score, PlanFactsCard и Auth owner regression.
- 46 уникальных mock-auth E2E PASS: 44 в общем прогоне и два расширенных сценария после исправления тестового baseline. Финальный повтор всех 10 J3-B RU/EN × пять ширин на свежей production-сборке — 10/10 PASS. Подтверждены keyboard/ARIA, progress only for known denominators, no page overflow, empty/plan-only/full Review/multiple days и неизменность записей/наград.
- Причина двух локальных падений была в самом тесте: после намеренной замены синтетического fixture на пустой журнал сравнивался старый baseline. Проверка перенесена до замены и дополнена неизменностью каждого нового fixture. Assertions не удалены, timeout/retries не менялись.
- Два fake-Supabase E2E PASS: восстановление аккаунта, два независимых устройства, cloud evidence, offline partial и Unknown для общего итога, сохранность финансовых cloud rows.
- TypeScript и ESLint PASS (только прежние warnings вне scope); свежие Next production builds mock-auth и fake-Supabase PASS. Production не использовался.
- Скриншоты в `docs/screenshots/j3b`: RU/EN × 390/1440, заполненный Review и пустое состояние; `before-*` — предыдущий отклонённый технический UI. Проверена фактически поддерживаемая тёмная тема и отсутствие регрессий при предпочтении ОС light.
- Полный GitHub CI — отдельный gate на опубликованном HEAD. Его окончательный результат фиксируется в Draft PR, локальные проверки за GitHub CI не выдаются. Согласно AGENTS.md после подтверждения старта run постоянного polling нет.
