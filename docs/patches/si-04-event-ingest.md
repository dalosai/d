# SI-04: отправка событий в журнал консоли

План правки для **КриптоАРМ Server v1.5.1** (`git.digtlab.ru/trusted/cryptoarm/server`, тег `v1.5.1`). Патч **не применяется** из репозитория консоли `dalosai/d`; его переносят вручную в GitLab сервера и собирают образ там же.

**Зависимость:** [SI-01](si-01-management.md) (модуль `src/management/`, `AdminConsoleClient`, `MANAGEMENT_URL` + `MANAGEMENT_TOKEN`). Точки «конфиг применён» и hot-reload согласованы с хуком снимка в [SI-02](si-02-config-service.md).

**Скоуп SI-04:** после успешной или неуспешной подписи/проверки, существенной ошибки API и применения hot-конфига процесс сервера **асинхронно** шлёт операционные события на консоль. Сбой доставки или журнала консоли **не влияет** на HTTP-ответ клиенту подписи/проверки. Импорт сертификатов через модуль management описан в [SI-03](si-03-certificate-store.md) и **не** дублируется событиями на этот эндпоинт.

## Контракт с консолью (сверено по `apps/api`)

Глобальный префикс Nest — `/api`. Контроллер `ManagementController` (`apps/api/src/management/management.controller.ts`), на всех маршрутах — `ManagementTokenGuard`.

| Метод  | Путь                     | Назначение       |
| ------ | ------------------------ | ---------------- |
| `POST` | `/api/management/events` | Ingest с сервера |

Базовый URL запроса: `` `${managementUrl}/api/management/events` ``, где `managementUrl` — значение `MANAGEMENT_URL` **без** суффикса `/api` (как в SI-01).

Заголовок: `Authorization: Bearer <MANAGEMENT_TOKEN>` — тот же секрет, что в env консоли `MANAGEMENT_TOKEN`. Пустой или неверный токен — **401**. Секрет не логировать.

Тело запроса (JSON), схема `ingestServerEventsRequestSchema` в `packages/contracts/src/management.ts`:

```json
{
  "events": [
    {
      "id": "<строка 1..256>",
      "occurredAt": "<ISO 8601 с offset>",
      "kind": "sign" | "verify" | "error" | "config.applied" | "config.restart-required",
      "message": "<строка 1..8192>",
      "metadata": { "<ключ>": "<string|number|boolean|null>" }
    }
  ]
}
```

- Не больше **500** событий в одном запросе.
- Невалидное тело — **400** (`BadRequestException` с flatten Zod).

Ответ **201**, JSON:

```json
{ "accepted": <целое ≥ 0> }
```

`accepted` — число **новых** строк журнала. Повторная доставка с тем же `id` не дублирует запись: консоль дедуплицирует по паре `objectType = server.event` и `objectId = event.id` (`ServerEventIngestService` → `AuditRecorder.recordIfAbsent`, уникальный индекс `audit_events_server_event_id` в миграции `20261210190000-server-event-dedup`).

Маппинг в журнал (`mapServerEvent` в `apps/api/src/management/server-event-ingest.service.ts`):

| Поле события | Колонка / метаданные журнала                              |
| ------------ | --------------------------------------------------------- |
| `id`         | `object_id`                                               |
| `kind`       | `action` = `server.<kind>` (`serverEventAction`)          |
| `message`    | `metadata.message` (оригинал в `metadata`, не в action)   |
| `occurredAt` | `metadata.serverOccurredAt`                               |
| —            | `metadata.source` = `server`, `metadata.kind`             |
| `metadata`   | мержится в `metadata` журнала (без перезаписи полей выше) |

Допустимые значения `metadata` на консоли — только JSON-скаляры (строка, число, boolean, `null`); вложенных объектов и массивов схема не принимает.

## Поведение на сервере v1.5.1

### Включение

Тот же флаг, что в SI-01: модуль management **выключен** без пары `MANAGEMENT_URL` + `MANAGEMENT_TOKEN` — HTTP к `/api/management/events` **не выполняется**, продуктовый API подписи без изменений.

### Новые и изменённые файлы

| Файл / место                                                                                                | Роль                                                                                                                                                                                |
| ----------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/management/admin-console.client.ts`                                                                    | Метод `postEvents(events[])` — `POST …/events`, таймаут запроса (например 15 с), без логирования тела и токена.                                                                     |
| `src/management/management-event.types.ts`                                                                  | Локальные типы, зеркалящие `ServerEvent` и тело запроса (без npm-пакета консоли).                                                                                                   |
| `src/management/management-event-reporter.service.ts`                                                       | In-memory очередь, фоновый flush, retry, валидация payload перед постановкой.                                                                                                       |
| `src/management/management.module.ts`                                                                       | Регистрация репортера, экспорт для сервисов подписи и `ManagementConfigSyncService`.                                                                                                |
| `src/pades.service.ts`, `cms.service.ts`, `xml-gost.service.ts` (и при необходимости общий слой ошибок API) | Вызов `reportEvent` **после** формирования ответа клиенту (успех/ошибка подписи или проверки).                                                                                      |
| `src/management/management-config-sync.service.ts`                                                          | После pull с ростом ревизии и применимыми **hot**-ключами — `config.applied`; при несовпадении по `restartRequired` / `entrypointRequired` — `config.restart-required` (см. SI-02). |

Не блокировать event loop: `reportEvent` только кладёт в очередь (O(1)); сеть — в отдельной async-задаче или `setImmediate` / микрозадача, без `await` на пути HTTP-обработчика подписи.

### Идемпотентный `id`

1. **Один раз** при создании события (до первой отправки) сгенерировать `id` и сохранить в элементе очереди.
2. На **каждом** retry отправлять тот же объект с тем же `id` — консоль вернёт `accepted: 0` для уже принятых id.
3. Рекомендуемый формат: `randomUUID()` (Node `crypto.randomUUID`) или детерминированный ключ операции, если она уже имеет стабильный correlation id (не использовать отпечаток документа или base64 как id).
4. `occurredAt` — момент факта на сервере (ISO с offset), **не** менять при retry.

### Retry при сетевой ошибке

Фоновый цикл flush (пока `managementEnabled`):

1. Снять с очереди до 500 событий (FIFO), сохранить копию «в полёте» до подтверждения.
2. `POST` с `Authorization: Bearer …`.
3. Успех **2xx** с телом `{ accepted }` — снять batch с «в полёте»; если в batch были дубликаты на стороне консоли, это нормально (`accepted` может быть меньше размера batch).
4. **Сеть недоступна**, таймаут, **5xx** — вернуть batch в хвост очереди (порядок сохранить), `sleep(backoff)` (например 1 с → 30 с, как long-poll SI-01).
5. **401** — одна строка лога без токена (`management: events unauthorized`), **сбросить** очередь событий (дальнейшие POST бессмысленны до смены токена и рестарта). Подпись/проверка продолжают работать.
6. **400** — лог кратко (код, без тела запроса); **снять** проблемный batch с очереди, чтобы не заблокировать остальные (исправление только в коде сервера).

Опционально: верхняя граница очереди (например 10 000 событий) — при переполнении отбрасывать **старейшие** с одной строкой лога `management: event queue dropped`; не падать и не блокировать подпись.

При `onModuleDestroy` / SIGTERM — один короткий flush (таймаут 2–5 с), затем abort in-flight `fetch` (как SI-01).

### Когда слать события

| `kind`                    | Когда на сервере                                                                                                                         |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `sign`                    | Успешная подпись (PADES/CMS/XML и т.д.).                                                                                                 |
| `verify`                  | Успешная проверка подписи.                                                                                                               |
| `error`                   | Ошибка подписи/проверки или необработанная ошибка продуктового API, которую имеет смысл видеть оператору в журнале (без тел документов). |
| `config.applied`          | После успешного обновления in-memory снимка консоли, когда применимы изменения **hot**-ключей (SI-02).                                   |
| `config.restart-required` | После pull, если в снимке есть ключи из `restartRequired` или `entrypointRequired` с расхождением «ожидается / работает» (лог SI-02).    |

**Не** слать: импорт/удаление сертификатов через management API (журнал на консоли от действий оператора), тела подписанных файлов, пароли PFX, значения секретов из `values`, полные stack trace с данными запроса.

### Содержимое `message` и `metadata`

- `message` — краткий текст для оператора (язык как у продукта сейчас), до 8 KiB.
- Допустимо в `metadata`: `format` (`pades` / `cms` / `xml`), `thumbprintSha1`, `algorithm`, `revision` (число), HTTP-статус как число, короткий код ошибки CSP **без** stderr целиком.
- **Запрещено:** base64 DER/PDF/XML, фрагменты документов, пароли и PIN, строки из `values` для secret-ключей, содержимое multipart.
- Перед постановкой в очередь — assert/фильтр: ключи `password`, `derBase64`, `pfx`, `document`, `body` и т.п. не попадают в payload; при нарушении — не отправлять, одна строка лога `management: event omitted (forbidden field)`.

Секреты: токен только в заголовке; пароль PFX при вызовах `certmgr` — stdin или файл `0600`, **не** argv (argv виден в `ps`).

## Что не делать (границы SI-04)

- Не `await` отправки событий в обработчике подписи/проверки и не менять HTTP-код ответа клиенту из-за журнала консоли.
- Не дублировать журнал импорта сертификатов оператором (SI-03).
- Не менять API консоли в репозитории `dalosai/d` в рамках этого патча.
- Не включать тела документов и пароли в `message` / `metadata`.

## Проверка после переноса в GitLab

1. Management выключен — подпись/проверка как v1.5.1, запросов на консоль нет.
2. Management включён: успешная подпись → в журнале консоли строка `server.sign` с `objectId` = `id` события, `metadata.source = server` (фильтр `action=server.sign` в `GET /api/audit-events`).
3. Обрубить сеть до консоли на время операции → ответ клиенту **200**/ошибка продуктового API как раньше; после восстановления сети событие доезжает; повторный flush с тем же `id` даёт `accepted: 0`.
4. Намеренно неверный `MANAGEMENT_TOKEN` на сервере → подпись работает; в логе сервера unauthorized для events; очередь не крутится бесконечно.
5. Событие с запрещённым полем в metadata на сервере не уходит; в логах консоли и сервера нет подстрок пароля тестового PFX.
6. Регрессия консоли: `pnpm test` в `dalosai/d`, тест `ingests server operational events with management auth, dedup, and immutability` в `apps/api/test/management.integration-spec.ts`.

## Связанные задачи

- **SI-01:** клиент консоли, env, включение модуля.
- **SI-02:** момент `config.applied` / hot-конфиг.
- **SI-03:** сертификаты на сервере без дублирования журнала.
