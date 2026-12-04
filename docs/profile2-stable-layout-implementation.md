# Profile 2.0 — этап 1: стабильный layout

База: `e33202e4144a2e7f6516716a915ce55fece4b1ee` (актуальный origin/main при начале работы).

## Причина и изменение

Прежняя sticky-сцена находилась в общем прокручиваемом main. Высота grid зависела от содержимого вкладки. После Statistics → Coins допустимый scrollTop уменьшался, браузер сдвигал main, вместе с ним — сцену.

На desktop от 1024 px Profile занимает доступную высоту main. Исходный CharacterStage находится слева; справа — существующий общий компонент Tabs и самостоятельная область прокрутки. Сцена тоже допускает прокрутку, если фон и управление не помещаются по высоте. Footer остаётся доступным. CSS main применяется только на маршруте /profile.

На 360/390/768 px остаётся один вертикальный поток: большая исходная сцена, sticky-навигация, содержимое. Вложенной вертикальной прокрутки справа здесь нет. Шесть вкладок, URL/старые aliases, editor/unsaved flows и исходная семантика Tabs сохранены. Tabpanel доступен с клавиатуры; PageDown прокручивает соответствующую область.

CharacterStage, Character/Figure, SlotPicker, анимации, внешний вид, экипировка и управление не изменены. Overview, Statistics и остальные вкладки используют прежние компоненты без изменения их вычислений.

## Восстановление позиции

Позиции сохраняются только в sessionStorage текущей вкладки браузера, отдельно по пространству пользователя, вкладке Profile и desktop/mobile. Положение левой колонки общее для шести вкладок. Возврат на вкладку, Back/Forward и reload восстанавливают её последнюю позицию; разные вхождения одной вкладки в history используют общую последнюю позицию этой вкладки. Новая вкладка браузера имеет отдельную сессию. Это UI-настройки, не профильные/Journal/Cloud записи.

При смене ширины desktop и mobile не подменяют позиции друг друга. ResizeObserver учитывает позднее появление содержимого; ручной ввод отменяет ожидающее восстановление. Устаревшие scroll events при уже сменившемся URL или владельце игнорируются. Недоступность sessionStorage не блокирует прокрутку.

## Проверки

- TypeScript — PASS.
- ESLint — PASS, только существующие предупреждения в других файлах.
- 51 целевой unit/integration — PASS: scroll preferences/hook, Profile, game profile edits, Stats, JournalActivity, Evidence.
- 40 mock-auth E2E — PASS: 13 новых layout-сценариев, 17 существующих Profile и 10 J3-C RU/EN. RU/EN × 360/390/768/1024/1440; все шесть вкладок; один и тот же DOM сцены и стабильная геометрия; клавиатура; отсутствие горизонтального overflow; editor/unsaved/appearance/equipment/background controls; resize; Back/Forward/reload; отсутствие product-data writes при просмотре.
- 2 fake-Supabase E2E — PASS: два устройства, offline/reconnect, A → Guest → B → A; дополнительно проверены изолированные scroll positions и восстановление A. Только локальный fake server.
- Две production-сборки Next.js (mock-auth и fake-Supabase) — PASS.
- Старое ожидание вкладок над обеими колонками заменено проверкой нового desktop-положения и независимой прокрутки. Mobile sticky-проверка сохранена; assertions, retries и таймауты не ослаблялись.

## Скриншоты

Исходный main, синтетические данные, Statistics (из предыдущего визуального аудита той же базы):

- [RU desktop до](screenshots/profile2-layout/ru-1440-before.png)
- [EN mobile до](screenshots/profile2-layout/en-360-before.png)

Фактическая реализация этого этапа:

- [RU desktop после](screenshots/profile2-layout/ru-1440-after.png)
- [EN mobile после](screenshots/profile2-layout/en-360-after.png)

## Границы этапа

Overview 2.0, исправления P1 Statistics, Wardrobe 2.0 и переработка Achievements/Coins/Editor остаются отдельными этапами. Известные старые проблемы содержания Statistics этим layout-PR не исправляются. Новых пользовательских строк, зависимостей, наград, покупок, изменений данных или финансовых формул нет. Production, SQL, Auth, Cloud sync и экономика не изменены.

Полный GitHub CI и Vercel Preview проверяются на опубликованном HEAD. По AGENTS.md после подтверждения старта CI агент сообщает фактический статус и останавливается без polling; локальные проверки не заменяют CI 7/7. Merge выполняет владелец.
