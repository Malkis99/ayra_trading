# J2.3 — реализация Plan, Discipline & Identity

## Область

Основа: main `9f8d7bedaa914f0e3a4f63c17f72f4630a3e2126` (#246). Это реализация безопасной локальной/клиентской части master specification. SQL, RLS, ставки XP/Coins, server producers, reward eligibility, Character Power/Level/Attributes и финансовые формулы #246 не меняются.

## Контракт

- Подтверждённые планы остаются в Journal v6 и существующих cloud day/week rows. Нового хранилища подтверждённых планов нет.
- `plan-persistence.ts`: общий Web Lock на пространство владельца; внутри только синхронный local read → трёхсторонний merge → подтверждённый write. Cloud network вне lock. Различные поля объединяются; одно поле/структурный список/удаление vs edit — конфликт, обе копии доступны. Массивы не сливаются по индексам.
- IndexedDB `ayra-plan-drafts`, version 1, store `drafts`: `{id,scope,kind,key,base,value}`. Это несохранённое намерение, не второй Journal. Draft сохраняется транзакцией до попытки Journal write. Очередь сериализована, ошибки не очищают intent. Recovery — явное действие владельца на той же дате; чужое пространство не читает его список. Очистка локального профиля охватывает drafts.
- Scope switch flush зарегистрирован в существующем AppStorage lifecycle. Завершившийся editor generation не может применить поздний write, даже при A→B→A. Закрытие страницы не может гарантировать выполнение незавершённой асинхронной транзакции; до её commit нет гарантии recovery. При уничтожении/полном запрете storage гарантий нет.
- Saved locally подтверждает Journal readback; cloud pending/synced/conflict берутся из существующего engine. Облачный статус относится ко всему Journal аккаунта, а не является отдельной квитанцией конкретного поля.
- Браузер без Web Locks не получает небезопасный unlocked fallback: draft остаётся восстанавливаемым, confirmed save отказывается. Современный Chromium — основной проверяемый путь. Старый клиент, не использующий lock, не может быть принудительно синхронизирован новым frontend-кодом: старые вкладки следует обновить перед совместной работой. Старые JSON-записи при этом совместимы.

## Единый слой фактов

`plan-facts.ts` — чистая версия методологии 1.0. Каждый Fact содержит value, evidence, reason, source IDs/versions, owner/account scope, calendar period, timezone и coverage. `confirmed` означает соответствие сохранённым записям AYRA, не брокерскую проверку. Финансовые метрики #246 не пересчитываются этим модулем.

- Открытия группируются через profile day-key с asOf; deleted/invalid/future исключены. Финансовый результат продолжает использовать close-date контракты #246.
- Общий дневной Plan не превращается в per-account cap. Фильтр счёта меняет actual trades, с явной подписью shared plan.
- `maxTrades=0` допустим. Сравнение с текущим cap подписано как текущая версия; исторический compliance без pre-entry версии unknown.
- Bias — только покрытие уникальных нормализованных instrument strings. Не прогноз рынка и не оценка long/short решения. Не добавлены неподтверждённые alias mappings.
- Риск остаётся unknown без сопоставимой historical базы/версии. SL сам по себе не доказательство. Ни drawdown, ни equity не заменяются net PnL.
- Review: saved fields, Complete timestamp, заполнение шести групп и explicit self-assessment раздельны. Добавлено optional `followedPlanConfirmedAt` только для явного выбора пользователя; legacy/default yes остаётся unknown. Критерии прежних наград не изменяются.
- Weekly использует те же дневные факты за неделю; goals/focus/summary остаются намерениями/саморефлексией, не автоматически достигнутыми целями.

## Матрица consumers

| Consumer | Факты | Authority / ограничения |
|---|---|---|
| Daily/Weekly overview | current saved Plan и actual opens | Source IDs и versions, intent vs saved |
| Add Trade | тот же profile-day count, shared Plan default | Не меняет сохранённую историю риска |
| Dashboard / Analytics | `PlanProgress` по account/period, день/неделя через раскрытие | Не заменяет PnL/PF; календарные открытия явно отличаются от финансовых закрытий |
| Today | ручной checklist, «без отмеченных нарушений» | Не утверждает objective compliance; запись через общий lock |
| Profile Stats | explicit assessed rules и saved scores; PlanProgress | Нет фиктивных100%; известный0 остаётся0, unknown — «—» |
| Profile / Character overview | та же read-only история планирования | Никаких новых баллов, attributes/level/power прежние |
| Achievements / Overview | общий `identity-evidence` view-model | Server statuses при cloud-active; local archive не promoted в server verified |
| Quests / XP / Coins | старые predicates/guard/ledger | Eligibility/ставки не меняются |
| Chronicle adapter proposal | стабильный owner/date/action ID + source version | Read-only evidence, `rewardEligible:false`; не producer и не новая запись награды |

## Реестр D-01…D-14

| ID | Реализовано | Остаётся отдельно |
|---|---|---|
| D-01 | Atomic merge актуальных клиентов, conflict/retained draft, cloud local merge lock | Не обещать lock старых вкладок; reload старого клиента |
| D-02 | Durable owner drafts, flush, восстановление, generation guards | Crash до IDB commit/полное уничтожение storage не гарантируются |
| D-03 | Убрана Trade-only фиктивная Plan Compliance, explicit rule coverage, saved zero | Новую формулу Discipline не вводить |
| D-04 | Подпись отсутствия tagged violations, manual evidence и coverage | Это не проверка брокером |
| D-05 | Единый read-only first-save/day факт | Старый local reward predicate не меняется: отдельное экономическое решение |
| D-06 | Общий profile-day selector/asOf, future exclusion | Не менять close-date финансовый контракт |
| D-07 | Explicit Review answer marker, separate completeness | Не изменять прежние firstReview/psychology eligibility |
| D-08 | Stable read-only action/version adapter, duplicate tests | Durable reward event ledger/новые producers не реализуются без спецификации |
| D-09 | Plan delete API подтверждает write или бросает ошибку | UI удаления целого Plan не добавлялся; старые записи не удаляются |
| D-10 | Недоказуемое historical risk/limit — unknown | Новые historical snapshots/методология отдельно |
| D-11 | Plan backup/preview/additive restore; profile export включает Plan/Week | Restore конфликтов намеренно не заменяет existing/tombstone |
| D-12 | Weekly/day relationship через единые факты; Builder не включён | Автоматическое выполнение goals/market events не выдумывается |
| D-13 | Numeric/domain validation, no parseInt truncation; new checklist UUID | Legacy IDs/unknown fields не переписываются массово |
| D-14 | Общий authority/status view-model | Server proof/достижения/SQL не меняются |

## Backup/restore

Формат `{app:'ayra',kind:'planBackup',version:1,exportedAt,plans,weekPlans}`. Включает tombstones и unknown fields. Не содержит game wealth/credentials. UI имеет file picker, preview по каждой записи, явное подтверждение. Максимальный размер входного файла 16 MiB — технический предел обработки локального JSON, не тарифный лимит.

Restore атомарно добавляет только новые live keys в текущий Journal; не заменяет conflicting/same keys, не воскрешает tombstones, не применяет импортированное удаление. Preview повторно проверяется под тем же owner lock. Restore не вызывает first-action, quest или achievement hooks; cloud wrapper только ставит изменения в существующую outbox. Старые firstSavedAt сохраняются как были, отсутствующие не фабрикуются. Для ручного разрешения конфликта исходная incoming версия остаётся в файле, текущая — в Journal.

## Изменение схемы и откат

Production migrations нет. Journal schema остаётся6; новые optional поля читает и сохраняет текущий клиент. Отдельный draft DB не требует Supabase/SQL. Откат к main не удаляет планы или unknown fields. Draft DB должен быть сохранён для последующего recovery в новом клиенте. Старый frontend не защищает от D-01 и не показывает новые факты; это ограничение rollback, а не безопасная долгосрочная стратегия.

Не переписывать старые GameState rewards, Process Score snapshots или trades при rollout/rollback. Любой будущий изменяющий reward consumer должен иметь отдельную approved policy, server/local authority, stable action receipt и проверенный ledger. Обычный render/useEffect не начисляет XP/Coins.

## Проверки

Результаты, CI URL/HEAD и реальные скриншоты дополняются после целевого Chromium/cloud прогона. Красные результаты не скрываются; полный CI запускается один раз на финальном HEAD, затем проверяется факт запуска без polling согласно AGENTS.md.
