# Известные регрессии и несоответствия тестов вне текущего UI-этапа

## REG-PROFILE-SCROLL-01 — Profile Layout resize

Статус: отдельный разбор; не исправлен UI-01 или UI-02. Источник — [отчёт UI-01](ui-01-tabs-resize.md), Draft PR #291 (впоследствии merged).

- Проверка: `e2e/profile-layout.spec.ts:119`, «Profile resize: desktop panes and mobile flow keep separate positions; stage controls remain reachable».
- Результат локального прогона: после desktop → mobile → desktop ожидается `aside.scrollTop=30`, фактически `37`. Остальные 12/13 тестов Profile layout проходят.
- Сравнение: тот же FAIL воспроизведён в UI-01 ветке и на неизменённом main `38d1ff022ccb1fa88b899c10a9906223cfc6f644` в одинаковом локальном fake-Supabase окружении. Это не доказательство новой регрессии Tabs.
- В UI-02 Profile не изменялся; это падение заново не воспроизводилось и не объявляется текущим результатом CI нового HEAD.
- Доказательства: архив `ui-00-01-2026-12-11/adjacent-results` и отчёт #291. Перед следующим запуском сохранять trace отдельно для base и candidate, чтобы не перезаписывать друг друга.

Следующая независимая задача: сопоставить геометрию aside, font-ready, breakpoint и порядок восстановления scroll; определить, нарушен ли контракт приложения либо точное пиксельное ожидание теста. Сохранить независимую прокрутку, CharacterStage, Back/Forward/reload и изоляцию пространства. Не увеличивать tolerance/timeout и не менять сохранённые значения до установления причины. Не смешивать с BL-01, Auth, экономикой или SYNC-02.
