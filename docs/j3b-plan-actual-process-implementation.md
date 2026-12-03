# J3-B — Plan vs Actual + Reports Process Integration

Base: `c1d449f2bc01b30f2efd682893af2f4c214af2a6`, merge #255. Ветка `codex/j3b-plan-actual-process`.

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
- Дни раскрываются компактно; первоначально 14, далее «Показать ещё», без скрытого ограничения исходной выборки. Есть ссылки на Plan и Trades, Evidence 1.1/asOf, локализованная timezone, source IDs/versions/reason codes в раскрываемых технических деталях. Ссылка Trades открывает существующее представление без обещания фильтрации по дню.

## Проверки

- Unit/integration: readiness/loading, stale owner/generation, A→B→Guest→A, новый вход того же owner, cloud pending/error/conflict/offline, saved revisions, storage notification второго устройства, DST gap/fold/profile-day, все filters, mixed broker accounts, known0/Unknown, frozen-input purity, финансовые golden regressions, Process Score.
- Browser: RU/EN × 360/390/768/1024/1440, выбранный account within / owner exceeded, open/import/future/deleted/imprecise records, Review complete без самооценки, score0, provenance, read-only Journal/Game/awards, reload/offline, восемь Reports sections и navigation.
- Fake-Supabase: два независимых контекста/устройства, confirmed cloud evidence, offline partial/Unknown owner total, сохранность исходных финансовых cloud rows и восстановление сессии. Это локальный stand-in, не production.
- TypeScript/lint/production builds и полный GitHub CI фиксируются на финальном HEAD в Draft PR. Старый CI J3-A не выдаётся за CI J3-B. Пороговые assertions, таймауты, retries и Auth checks не ослабляются.

## Ограничения и rollback

Ранее потерянные broker records/pre-entry plan/risk/timezone snapshots не реконструируются. Invalid opens исключены J3-A, а не выдаются за доказанное отсутствие торговли. Ручные сведения не становятся objective compliance. Snapshot не является публичным Auth boundary; его нельзя заполнять чужими массивами. Profile timezone для аккаунта берётся из подтверждённого Auth profile, Guest — из загруженного локального профиля. Исторического timezone snapshot нет.

Это не новый Profile/Identity UI и не RPG Discipline. J3-C требует отдельного задания. Notifications #256, экономика, Chronicle, SQL/RLS, cloud schema/engine, Auth contract и финансовые формулы не менялись. Новых зависимостей нет. Откат frontend-кода удаляет read model/UI; пользовательские данные и финансовая история не нуждаются в downgrade.
