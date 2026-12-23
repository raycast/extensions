# AGENTS.md

## Про проект

Это кастомный Raycast extension для создания задач в Yandex Tracker через HTTP API.

- Основной command: `todo` (`Create Issue`)
- UI построен на `@raycast/api` и `@raycast/utils`
- Язык: TypeScript (`strict`)
- Цель: быстро создать задачу в заданной очереди, при необходимости выбрать компоненты и спринт, показать preview и открыть созданный тикет в Tracker

Актуальные внешние ссылки:

- Raycast API: https://developers.raycast.com/api-reference
- Yandex Tracker API: https://yandex.ru/support/tracker/en/about-api

## Структура проекта

- `src/todo.tsx` — основной Raycast command, форма, загрузка метаданных, preview, submit
- `src/tracker.ts` — клиент Tracker API, сборка URL и payload, парсинг API-ошибок, утилиты для компонентов и спринтов
- `src/task-form.ts` — нормализация значений формы и reusable defaults
- `src/preferences.ts` — нормализация и валидация Raycast preferences
- `src/recent-issues.ts` — хранение и отображение последних созданных тикетов
- `src/*.test.ts` — unit-тесты для хелперов и нормализации данных
- `help.md` — setup-инструкции рядом с формой required preferences
- `package.json` — манифест Raycast extension, команды и preferences
- `Taskfile.yml` — короткие alias-команды поверх `npm`
- `devenv.nix` / `devenv.yaml` — локальное dev-окружение

## Как работать в этом репозитории

Предпочтительный workflow:

1. Войти в окружение через `devenv shell`, если нужны локальные команды с зависимостями.
2. Для типовых действий использовать `task`, а не вспоминать raw-команды.
3. После изменений прогонять релевантные проверки.

Актуальные команды:

- `task dev` — запуск Raycast development mode
- `task build` — production build extension
- `task lint` — Raycast lint
- `task test` — unit-тесты через `tsx --test`
- `task fix-lint` — автоисправления линтера
- `task publish` — публикация расширения в Raycast Store

Если `task` не нужен, допустимы прямые аналоги:

- `npm run dev`
- `npm run build`
- `npm run lint`
- `npm run test`
- `npm run fix-lint`
- `npm run publish`

## Практические правила для изменений

- Сначала читай существующий код и расширяй текущие модули, а не дублируй логику.
- Держи бизнес-логику и нормализацию данных в отдельных helper-файлах (`tracker.ts`, `task-form.ts`, `preferences.ts`), а не в JSX-компоненте.
- В `src/todo.tsx` оставляй orchestration/UI, а чистые функции выноси в тестируемые модули.
- Для новых полей формы обычно нужно обновить сразу:
  - `TaskFormValues` и связанные helpers в `src/task-form.ts`
  - preview/create flow в `src/todo.tsx`
  - payload в `src/tracker.ts`
  - тесты на нормализацию и сериализацию
- Не хардкодь секреты, org id, queue key или board id в коде. Всё должно идти из Raycast preferences.
- Новые URL всегда нормализуй так же, как существующие preferences: без хвостовых `/`, с проверкой на `http(s)`.
- Ошибки Tracker API нужно показывать пользователю явно. Не глотай неуспешные ответы `fetch`.
- Если меняется контракт запроса в Tracker, обновляй `buildCreateIssueBody` и тесты на него.

## Особенности текущей реализации

- Queue metadata, components и sprints загружаются отдельно через `useFetch`.
- Sprint selection показывается только если задан `yandexBoardId`.
- Отсутствие board/sprint metadata не должно ломать создание задачи: это optional-path.
- После успешного создания форма сбрасывается: summary, description, components и sprint не переносятся в следующую задачу.
- Спринты с `status` = `archived` или `completed` не должны попадать в выбор.
- Компоненты и sprint перед submit нужно санитизировать относительно реально загруженных значений.

## Тесты и качество

- Для чистых функций обязательно добавляй или обновляй unit-тесты в `src/*.test.ts`.
- Предпочитай небольшие тесты на нормализацию, сериализацию payload, обработку ошибок и edge cases.
- Не добавляй сетевые тесты против реального Tracker API.
- Перед завершением задачи минимум проверь то, что относится к изменению:
  - `npm run test`
  - `npm run lint`
  - `npm run build`

## Чего избегать

- Не переноси бизнес-логику в React hooks без необходимости, если её можно протестировать как чистую функцию.
- Не завязывай код на конкретный queue/component/sprint name, если используется стабильный id/key.
- Не ломай degraded mode: если metadata не загрузилась, пользователь всё равно должен иметь шанс создать задачу там, где это уже поддержано текущим UX.
- Не меняй существующее поведение preferences без обновления `README.md`, `package.json` и тестов.

## Что полезно проверять при ревью

- Все ли новые поля реально проходят путь: preferences/form -> normalize -> preview -> API payload.
- Сохраняется ли совместимость с optional `yandexBoardId`.
- Нет ли дублирования trim/dedupe/sanitize логики.
- Появились ли тесты на регрессии и пустые/битые входные данные.
- Не сломано ли открытие итогового Tracker issue URL.
