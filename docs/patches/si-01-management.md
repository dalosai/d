# SI-01: модуль управления и pull конфигурации

План правки для **КриптоАРМ Server** (`git.digtlab.ru/trusted/cryptoarm/server`, актуальный релиз или `main`). Патч **не применяется** из репозитория консоли `dalosai/d`; его переносят вручную в GitLab сервера и собирают образ там же.

Скоуп SI-01: включение модуля по окружению, первичный pull снимка с консоли, фоновый long-poll, хранение последнего `EffectiveConfig`, запасной источник — env процесса. HTTP API сертификатов на стороне сервера, `ConfigService` с геттерами и ingest событий — отдельные планы SI-02 … SI-04.

Контракт консоли (уже на `main` в `dalosai/d`): типы `AdminManagement` / `EffectiveConfig` в `packages/contracts/src/management.ts`, эндпоинты `GET /api/management/config`, long-poll `?since=<revision>`, заголовок `Authorization: Bearer <MANAGEMENT_TOKEN>`.

## Включение

| Переменная         | Назначение                                                                |
| ------------------ | ------------------------------------------------------------------------- |
| `MANAGEMENT_URL`   | Базовый URL консоли **без** суффикса `/api` (например `http://api:3000`). |
| `MANAGEMENT_TOKEN` | Общий секрет с API консоли, не короче 16 символов.                        |

- Модуль **выключен**, если **обе** переменные пусты: поведение как у сборки без модуля управления, без HTTP к консоли.
- Модуль **включён**, если заданы **обе**. Задана только одна — процесс **не стартует** (явная ошибка конфигурации, код выхода ≠ 0), чтобы не оставить полуподключённое состояние.

В общем compose консоли (`docker-compose.yml` + `docker-compose.server.yml` в `dalosai/d`):

| Сервис             | Переменная             | Значение                       |
| ------------------ | ---------------------- | ------------------------------ |
| `api`              | `CRYPTOARM_SERVER_URL` | `http://cryptoarm.server:3037` |
| `cryptoarm.server` | `MANAGEMENT_URL`       | `http://api:3000`              |
| оба                | `MANAGEMENT_TOKEN`     | один и тот же секрет           |

## Файлы сервера

### `src/config.ts`

- После `dotenv` добавить разбор `MANAGEMENT_URL` / `MANAGEMENT_TOKEN` (trim, без логирования значения токена).
- Экспортировать `managementEnabled: boolean` и нормализованный `managementUrl` (без завершающего `/`).
- Экспортировать функции доступа к снимку консоли (делегирование в сервис синхронизации), например:
  - `getManagementRevision(): number | null`
  - `getManagementValue(key: string): string | undefined` — значение из последнего pull, если ключ есть в `values`; иначе `undefined` (вызывающий код берёт `process.env`, см. приоритет ниже).
- Не менять остальные константы глубже, чем нужно для SI-01; полная замена на `ConfigService` — SI-02.

### `src/main.ts`

- После `NestFactory.create` / до `listen`, если `managementEnabled`:
  1. Получить из DI `ManagementConfigSyncService`.
  2. `await sync.initialPull()` — блокирующий первый запрос к консоли (см. ниже).
  3. Запустить `sync.startLongPollLoop()` без ожидания (фоновая задача, не блокирует `listen`).
- При фатальной ошибке синхронизации (неверный токен) — лог одной строкой без токена, `process.exit(1)` до открытия порта API.
- Существующий код (TSL auto-update и т.д.) не трогать, кроме регистрации модуля в `AppModule`.

### `src/app.module.ts`

- Импортировать `ManagementModule` **только** при `managementEnabled` (динамический imports или условный массив `imports`), чтобы выключенный режим не тянул лишние провайдеры.

### Новый каталог `src/management/`

| Файл                                | Роль                                                                                                                                                            |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `management.module.ts`              | Nest-модуль: `AdminConsoleClient`, `ManagementConfigSyncService`, экспорт сервиса для `main.ts`.                                                                |
| `admin-console.client.ts`           | HTTP-клиент к консоли: `fetchEffectiveConfig(since?: number)`, заголовок `Authorization: Bearer …`, таймаут long-poll чуть выше 30 с (консоль держит до ~30 с). |
| `management-config-sync.service.ts` | Хранит последний `EffectiveConfig` в памяти (mutex/async lock на обновление), `initialPull`, цикл long-poll.                                                    |
| `management.errors.ts`              | `ManagementAuthError` (401), `ManagementConfigError` (прочие 4xx/5xx после включения).                                                                          |
| `management.types.ts`               | Локальные типы, зеркалящие `EffectiveConfig` (без зависимости от npm-пакета консоли).                                                                           |

Опционально в том же PR сервера: заглушка `GET /api/management/applied-revision` → `{ "revision": null }` для будущей сверки с консолью (контракт `ServerManagement.pullAppliedRevision` в консоли). В SI-01 достаточно упомянуть; реализация может прийти с SI-02.

## Поведение клиента консоли

Базовый URL запросов: `` `${managementUrl}/api/management/config` ``.

| Запрос                              | Когда                                                       |
| ----------------------------------- | ----------------------------------------------------------- |
| `GET …/config`                      | Первый pull при старте (`since` не передаётся).             |
| `GET …/config?since=<lastRevision>` | Long-poll после успешного снимка с ревизией `lastRevision`. |

Ожидаемое тело (JSON): `revision`, `values`, `restartRequired`, `entrypointRequired` — как `EffectiveConfig` в консоли.

Обработка ответов:

| Условие                                                | Действие                                                                                                                                                                                                |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HTTP **401** (нет или неверный `Bearer`)               | **Отказ в работе:** лог «management: unauthorized», выход процесса с кодом 1. Повторные попытки с тем же токеном не делаются.                                                                           |
| HTTP **400** на `since`                                | Сброс локальной ревизии, немедленный pull без `since`, затем продолжение long-poll.                                                                                                                     |
| Сеть недоступна на **первом** pull                     | Старт с одним env: локальная ревизия `null`, в лог предупреждение; long-poll переподключается с backoff (например 1 с → 30 с). Значения берутся только из `process.env` / текущих констант `config.ts`. |
| Сеть недоступна во время long-poll                     | Не падать; backoff и повтор с тем же `since`.                                                                                                                                                           |
| HTTP 2xx, `revision` не изменилась (таймаут long-poll) | Сразу следующий запрос с тем же `since`.                                                                                                                                                                |
| HTTP 2xx, `revision` выросла                           | Заменить in-memory снимок; для ключей из `restartRequired` / `entrypointRequired` — только лог «требуется перезапуск/entrypoint» (горячее применение — SI-02).                                          |

Секреты в `values` приходят в открытом виде (как задумано для модуля); не писать их в лог и не включать в сообщения об ошибках.

## Приоритет значения (после SI-01)

Пока константы в `config.ts` не заменены на геттеры (SI-02), сервис синхронизации только держит снимок. Правило для будущих геттеров и для точечных чтений в SI-01:

1. Default продукта (как сейчас в `config.ts`).
2. `process.env` при загрузке — **запас**, если консоль недоступна или ключа нет в `values`.
3. `values[key]` из последнего успешного pull перекрывает env для этого ключа.

Ключи с `apply: restart` / `entrypoint` из каталога консоли в снимок попадают, но смена не меняет порт, лицензии CMD и т.д. до рестарта; модуль лишь фиксирует расхождение в логе.

## Long-poll цикл (псевдокод)

```text
initialPull()
loop while managementEnabled:
  cfg = GET config?since=localRevision   // localRevision null → без since
  if 401 → exit(1)
  if ok and cfg.revision > localRevision → store(cfg); localRevision = cfg.revision
  // если revision не изменилась (таймаут) — сразу следующая итерация
  on network error → sleep(backoff)
```

Цикл должен завершаться при `onModuleDestroy` / SIGTERM (abort in-flight `fetch`).

## Проверка после переноса в GitLab

1. Обе переменные пусты — сервер стартует без модуля управления, запросов к консоли нет.
2. Включён модуль, токен совпадает — в логе успешный pull, ревизия 0; PATCH настройки в консоли → long-poll поднимает ревизию без рестарта сервера.
3. Неверный токен — процесс завершается до `listen`, консоль в логах не светит секрет.
4. Консоль выключена при старте — сервер поднимается на env; после поднятия консоли long-poll подхватывает снимок.

## Вне скоупа (следующие задачи)

- **SI-02:** `ConfigService`, геттеры вместо констант, чтение `getManagementValue` на каждом hot-ключе.
- **SI-03:** `GET/POST/DELETE /api/management/certificates…` на сервере.
- **SI-04:** `POST` событий на `{MANAGEMENT_URL}/api/management/events`.
