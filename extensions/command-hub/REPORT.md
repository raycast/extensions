# Текущий release-candidate статус

Продукт: `0.3.0`. Формат конфигурации: `2` — независимые версии.

Текущая проверка: `npm run verify` — успешно; 93 теста в 13 файлах.

Конфигурация Open и Manage защищена от обнаруженных устаревших snapshot-записей. `LocalStorage` Raycast не предоставляет атомарный compare-and-swap, поэтому межпроцессная гонка между последним чтением и записью остаётся ограничением и раскрыта в README.

## Исторические результаты разработки

Ниже сохранены исторические заметки v2/v2.1. Их старые числа тестов и описания не являются текущим release evidence.

Дата: 2026-12-03. Статус: `npm run verify` полностью зелёный (lint → tsc → 87 тестов → `ray build`, оба entry point).

## Что сделано

### 1. Favorites как встроенное представление, а не секция
- Из `DEFAULT_SECTION_BLUEPRINTS` удалена секция Favorites. Вместо неё в выпадающем списке фильтров появился чип «Favorites» (`__favorites__`).
- `HubConfig.favorites: FavoriteRef[]` — стабильные ссылки на цели (`kind` + `key`), а не дубликаты элементов. `favoriteRefKey` дедуплицирует ссылки.
- `resolveFavorites` резолвит ссылки против элементов конфига и каталога на момент рендера. Если элемент удалён из секции, но приложение/команда всё ещё в каталоге — строка всё равно показывается в Favorites с действиями «Add to Section».
- `toggleFavoriteRef` добавляет/убирает ссылку; `itemIsFavorite` / `catalogEntryIsFavorite` проверяют наличие.
- ⌘ S звёздит/снимает звезду с элемента в секции; в Browse Catalog — с записи каталога.
- В строке элемента и в строке Favorites показывается `Icon.Star`.

### 2. Browse Catalog (каталог/отдельное представление)
- Новый компонент `src/ui/browse-catalog.tsx` + регистрация в `open-command-hub.tsx` (⌘⇧C и Configuration → Browse Catalog…).
- Четыре режима через `List.Dropdown`: All Applications / All Extension Commands / Script Commands / Uncategorized.
- `uncategorizedCatalogKeys` вычисляет разницу между каталогом и уже привязанными целями (секции + favorites).
- Действия на каждой записи: Open, Add to Section (подменю со всеми секциями), Already in Command Hub (если уже есть), Add/Remove from Favorites, Show in Finder, Copy Launch Link.
- Иконки записей: приложение → `{ fileIcon: path }`, команда → `{ fileIcon: iconPath }` или `Icon.CommandSymbol`, скрипт → emoji или `Icon.Terminal`.
- Заголовок «Search apps and commands…», подзаголовок команды = `extensionTitle` (без лишнего «Application»).

### 3. Manage Command Hub (отдельная команда)
- `package.json`: добавлена команда `manage-command-hub` (mode: view).
- `src/manage-command-hub.tsx` — тонкий entry point, `src/ui/manage-command-hub.tsx` — представление.
- Разделы Management (Manage Sections, Add Items from Catalog, Favorites count, Import/Export, Diagnostics), Sections (с счётчиками), Items (с иконками, звёздами, Open, Reveal, Copy Launch Link).
- `ray build` видит оба entry point: `["src/open-command-hub.tsx","src/manage-command-hub.tsx"]`.

### 4. Отказ от bulk-засева Applications
- `buildDefaultConfig` больше не заполняет Applications всеми найденными приложениями (проблема 116-элементного скролла). Только курируемые семена из `APP_SEEDS` / `COMMAND_SEEDS` + скрипты.
- Семена с `favorite: true` (ChatGPT, Claude, Open App Folder, My Pull Requests) создают favorite-ссылки в том же проходе — без дубликатов.
- Дедупликация приложений по `bundle:<id>` / `path:<path>`; команд — по `id`.
- Скрипты Zen попадают в Browser через `SCRIPT_SECTION_HINTS`.

### 5. Миграция v1 → v2
- `schema.ts` принимает `CONFIG_VERSIONS = [1, 2]`.
- `migrateFavoritesSection` (в `favorites.ts`) находит секцию «Favorites», конвертирует её элементы в `FavoriteRef`, удаляет дубликаты (если цель уже есть в другой секции — элемент дропается, ссылка остаётся), переносит уникальные элементы в Applications/первую секцию, удаляет Favorites-секцию.
- После миграции порядок секций перенормируется; если секций не осталось — создаётся «Imported».
- Тест: v1-конфиг с Favorites-секцией → на выходе 0 Favorites-секций, 1 favorite-ref, 1 элемент.

### 6. Надёжность
- `openCatalogEntry` / `catalogEntryLaunchTarget` / `catalogEntryRevealTarget` для catalog-строк (приложения, команды, скрипты).
- Версионированные deeplink для script-command (Raycast 1 vs 2) через `environment.raycastVersion`.
- `refresh` каталога не перезаписывает пользовательские секции (seeding только при первом запуске).
- `raycast-env.d.ts` исключён из ESLint/Prettier.

## Тесты

- 71 тест, 10 файлов — все зелёные.
- Новые/обновлённые регрессии:
  - `schema.test.ts`: v1→v2 миграция (Favorites → refs, удаление секции, re-home), cross-section dedup, orphan re-home, Imported section.
  - `defaults.test.ts`: 8 курируемых элементов (не 9, без bulk), 4 favorite-refs, пустой каталог → 9 секций / 0 элементов / 0 favorites.
  - `favorites.test.ts` (через operations): `toggleFavoriteRef`, `resolveFavorites`, `uncategorizedCatalogKeys`, `addCatalogEntryToSection` с дедупом по секции.

## Ограничения API (без изменений)

- Нет публичного API для списка установленных extension-команд — читаются только манифесты `~/.config/raycast/extensions/*/package.json` (доказывает installed, не enabled).
- Нет публичного API для custom script directories — сканируется только `~/.config/raycast/scripts`.
- `List.Section` не имеет icon prop — иконки секций видны в фильтре и управлении, не в заголовке.
- Нет нативного save/open dialog — экспорт/импорт через clipboard.

## Ручная проверка (чеклист)

1. `npm ci && npm run dev` → в Raycast запустить **Open Command Hub** и **Manage Command Hub**.
2. Убедиться, что секций 9 (нет Favorites), в AI Agents есть ChatGPT/Claude, в Browser — Zen Personal.
3. ⌘ S на элементе → элемент появляется под чипом Favorites, но остаётся в своей секции.
4. ⌘⇧C → Browse Catalog: переключить All Applications / All Extension Commands / Script Commands / Uncategorized; добавить запись в секцию; звёздить запись.
5. Export → Reset → Import из clipboard: проверить подтверждение и warning о миграции для v1 JSON.
6. Отключить extension-команду в Raycast → запустить из Hub: команда в списке, но Raycast покажет ошибку запуска.
7. Переименовать файл скрипта → Refresh: предупреждение «missing», launch не выполняется.
8. `npm run verify` — зелёный.

## Файлы

- `src/domain/types.ts` — `CONFIG_VERSION = 2`, `CONFIG_VERSIONS`, `FavoriteRef`, `HubConfig.favorites`.
- `src/domain/catalog.ts` — target-key helpers, `catalogEntriesForKind`, `referencedTargetKeys`, `uncategorizedCatalogKeys`.
- `src/domain/favorites.ts` — новый модуль: refs, resolution, toggle, migration.
- `src/domain/defaults.ts` — без bulk, 9 секций, курируемые семена + favorite flags.
- `src/domain/schema.ts` — accept v1+v2, миграция, post-migration normalize + Imported fallback.
- `src/domain/operations.ts` — `toggleItemFavorite(kind,key)`, `favoriteCatalogEntry`, `addCatalogItemToSection`.
- `src/ui/browse-catalog.tsx` — новый компонент.
- `src/ui/manage-command-hub.tsx` — новый компонент.
- `src/open-command-hub.tsx` — Favorites filter chip, star actions, Browse Catalog push, placeholder/subtitle polish.
- `src/manage-command-hub.tsx` — новый entry point.
- `src/launch/open-item.ts` — `catalogEntryLaunchTarget`, `openCatalogEntry`, `catalogEntryRevealTarget`, `itemLaunchTarget`.
- `src/ui/icons.ts` — `catalogEntryIcon`.
- `package.json` — вторая команда `manage-command-hub`.
- `tests/schema.test.ts`, `tests/defaults.test.ts` — обновлены под v2.
- `README.md`, `CHANGELOG.md` — обновлены.

## Отчёт по исправлениям v2.1 (2026-12-03)

Исправлены пять подтверждённых регрессий v2 + регрессионные тесты. Без переписывания и без новых фич. `npm run verify` зелёный: 87 тестов (12 файлов), ESLint/Prettier/tsc чисто, `ray build` собирает оба entry point.

### 1. P0 — Manage Command Hub: Import/Export и др. строки Management не работали
- Причина: у строк Management (Favorites, Import/Export, Diagnostics, Add Items from Catalog) не было `ActionPanel` — клик ничего не делал; «Add Items from Catalog» толкал пустой `<List />`.
- Фикс (`src/ui/manage-command-hub.tsx`): у каждой строки свои действия/пуши — Favorites → `FavoritesList`, Import/Export → ActionPanel (Import from JSON… / Clipboard, Export, Refresh Catalog, Reset to Defaults…), Diagnostics → пуш, Catalog → пуш `BrowseCatalog` с настоящими `onAddEntry/onToggleFavorite/onOpenEntry/onRevealEntry` (обёртки над `addCatalogEntryToSection`/`toggleFavoriteRef`/`openCatalogEntry`/`showInFinder`).
- Удалён плоский список Items и неиспользуемые `handleLaunch`/`handleReveal`; строки секций толкают новый `SectionItems` (edit / move / reorder / delete / launch / reveal / copy link / star).

### 2. P0 — Разделяемая конфигурация между Open и Manage
- Оба entry point читают/пишут один ключ `command-hub.config`. `useConfig` грузит один раз на маунте, сид — один раз (`seededRef`); `replaceConfig`/`resetToDefaults` делают save+set в одном месте. Пути, где устаревшее состояние другой команды перезаписывало бы живой конфиг, нет.

### 3. P1 — Иконки расширений падали в CommandSymbol
- Воспроизведённая причина на диске: иконки установленных расширений лежат в `<uuid>/assets/*.png`, а манифесты ссылаются на голое `"icon.png"`; `resolveManifestIcon` пробовал только `<uuid>/icon.png` → `iconPath = undefined` у всех 17 команд.
- Фикс (`src/discovery/extensions.ts`): `resolveManifestIcon` пробует `<uuid>/<icon>`, затем `<uuid>/assets/<icon>`; командный `entry["icon"]` резолвится с фолбэком на иконку манифеста; пути, выходящие из каталога расширения (`../outside.png`), отвергаются (проверено тестом).
- Фикс рендера (`src/ui/icons.ts`): командные PNG-иконки рендерятся как `{ source: iconPath }` (картинка), а не `{ fileIcon: iconPath }` (системный файл-иконка); `fileIcon` остаётся для `.app`-бандлов и файлов.

### 4. P1 — Иконки секций — пустые пунктирные квадраты
- Причина: локальная `sectionIcon` в `open-command-hub.tsx` возвращала невалидную строку `"icon:app"` и использовалась в дропдауне и подменю перемещения.
- Фикс: локальная функция удалена, оба места вызова импортируют существующий `sectionIcon` из `src/ui/icons.ts` (словарь + фолбэк на `Icon.Folder` — тот же резолвер, что уже корректно использовался в `manage-sections.tsx`).

### 5. P1 — Favorites не была виртуальной секцией под All Sections
- При фильтре `all` и `__favorites__` Favorites рендерится первой виртуальной `List.Section` перед непустыми секциями; `visibleItemCount` включает фаворитов; звёздочка не убирает элемент из его секции (`resolveFavorites` резолвит ссылки против `config.items` + каталога на момент рендера — фавориты для записей только из каталога показывают «Add to Section»).

### 6. P1 — Плоский список элементов в Manage
- Заменён на строки секций со счётчиками элементов; выбор секции открывает `SectionItems`.

### 7. P2 — Пустые секции видны в Open All Sections
- Чистый фильтр `nonEmptySections` в `domain/order.ts`: при `all` пустые секции не рендерятся, но остаются в конфиге, в дропдауне фильтров и в Manage. Автоудаления из конфига нет.

### Тесты
- Новые `tests/icons.test.ts` (7): словарь sectionIcon + фолбэк на folder; `resolveItemIcon` даёт `{ source }` (не `{ fileIcon }`) для иконок расширений, `{ fileIcon }` для приложений, фолбэки CommandSymbol/AppWindow; форма иконок catalogEntryIcon (команда → source, приложение → fileIcon). Потребовался стаб `tests/stubs/raycast-api.ts` + `vitest.config.ts` alias для `@raycast/api` (UI-модули теперь тестируемы).
- `tests/favorites.test.ts` (4): дедуп стабильных ссылок, резолв из каталога при отсутствии элемента в `config.items`, `referencedTargetKeys`, только reference-образные фавориты в дефолтах.
- `tests/extensions.test.ts` (+3): assets/ фолбэк, приоритет командной иконки с фолбэком на манифест, отбрасывание путей вне каталога.
- `tests/order.test.ts` (+1): `nonEmptySections` оставляет только секции с элементами.

### Ручная проверка (GUI из этой среды невыполним — остаётся чеклистом)
1. `npm ci && npm run dev` → в Raycast обе команды регистрируются (Open Command Hub, Manage Command Hub).
2. Реальные иконки расширений на строках команд; иконки секций в дропдауне/move-меню без пустых квадратов.
3. All Sections: Favorites первой виртуальной секцией, пустые секции скрыты (в фильтре и Manage видны).
4. Manage: кликабельны Favorites / Import-Export / Diagnostics / Catalog; Import from Clipboard / Export / Reset / Refresh работают из обеих команд, изменения видны в другой.
5. Выбор секции в Manage открывает список элементов секции (не плоский список).
6. ⌘ S — элемент остаётся в секции и появляется в Favorites.
7. `npm run verify` — зелёный.

### Файлы
- `src/ui/manage-command-hub.tsx` — переписан: кликабельные Management-строки, `SectionItems` вместо плоского списка.
- `src/ui/favorites-list.tsx`, `src/ui/section-items.tsx` — новые компоненты.
- `src/open-command-hub.tsx` — импорт `sectionIcon`, виртуальная Favorites-секция первой, скрытие пустых секций, счётчик с фаворитами.
- `src/discovery/extensions.ts` — assets/ фолбэк, командная иконка, отбрасывание `..`-путей.
- `src/ui/icons.ts` — `{ source }` для PNG командных иконок.
- `src/domain/order.ts` — экспорт `nonEmptySections`.
- `tests/icons.test.ts`, `tests/favorites.test.ts` (+правки `extensions.test.ts`, `order.test.ts`), `tests/stubs/raycast-api.ts`, `vitest.config.ts`.
- `README.md`, `CHANGELOG.md`, `REPORT.md` — обновлены под v2.1.
