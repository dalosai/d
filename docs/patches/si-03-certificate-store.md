# SI-03: операции хранилища сертификатов

План правки для **КриптоАРМ Server v1.5.1** (`git.digtlab.ru/trusted/cryptoarm/server`, тег `v1.5.1`). Патч **не применяется** из репозитория консоли `dalosai/d`; его переносят вручную в GitLab сервера и собирают образ там же.

**Зависимость:** [SI-01](si-01-management.md) (модуль `src/management/`, включение через `MANAGEMENT_URL` + `MANAGEMENT_TOKEN`). Путь к `certmgr` и связанные PFX-настройки после [SI-02](si-02-config-service.md) читаются через `ConfigService` (`CRYPTOPRO_CERTMGR_PATH`, `CRYPTOPRO_PFX_INSTALL_CHAIN` и т.д.).

**Скоуп SI-03:** HTTP list, import, export, delete для логических хранилищ `ROOT`, `CA`, `MY` через `certmgr` и/или `trusted-crypto`, с разбором X.509 (включая ГОСТ) в JSON `ManagedCertificate`. Права оператора/администратора консоли сервер **не** проверяет — только токен модуля управления.

## Контракт с консолью (сверено по `apps/api`)

Консоль вызывает сервер через `HttpServerManagementClient` (`apps/api/src/server-management/http-server-management.client.ts`) при заданных `CRYPTOARM_SERVER_URL` и `MANAGEMENT_TOKEN`. Базовый URL — корень HTTP API сервера (в compose `http://cryptoarm.server:3037`). Пути ниже — относительно него; у Nest на сервере должен быть глобальный префикс **`/api`**, как у консоли.

| Метод    | Путь на сервере                                     | Назначение на консоли                |
| -------- | --------------------------------------------------- | ------------------------------------ |
| `GET`    | `/api/management/certificates`                      | `ServerManagement.listCertificates`  |
| `POST`   | `/api/management/certificates`                      | `ServerManagement.importCertificate` |
| `GET`    | `/api/management/certificates/:store/:thumb/export` | `ServerManagement.exportCertificate` |
| `DELETE` | `/api/management/certificates/:store/:thumb`        | `ServerManagement.deleteCertificate` |

Заголовок на всех маршрутах модуля: `Authorization: Bearer <MANAGEMENT_TOKEN>` — тот же секрет, что в env консоли и сервера. При отсутствии или несовпадении — **401** (на консоли — `ManagementTokenGuard` в `apps/api/src/management/management-token.guard.ts`; на сервере — эквивалент, без логирования токена).

`:store` — одно из `ROOT` | `CA` | `MY` (`CERT_STORES` в `packages/contracts/src/management.ts`). `:thumb` — отпечаток SHA-1 в hex (регистр не важен; консоль передаёт `encodeURIComponent(thumbprintSha1.toLowerCase())`).

### `GET /api/management/certificates`

Query (все опциональны, кроме того что `limit` консоль всегда шлёт):

| Параметр | Тип              | Смысл                                                                |
| -------- | ---------------- | -------------------------------------------------------------------- |
| `limit`  | целое ≥ 1        | Размер страницы (консоль передаёт `clampPageLimit`).                 |
| `store`  | `ROOT`/`CA`/`MY` | Фильтр по хранилищу.                                                 |
| `q`      | строка           | Поиск по subject, serial, `thumbprintSha1`, `thumbprintSha256`.      |
| `cursor` | строка           | Курсор пагинации: SHA-1 hex последнего элемента предыдущей страницы. |

Ответ **200**, JSON:

```json
{ "items": [ /* ManagedCertificate */ ], "nextCursor": "…" | null }
```

Каждый элемент — поля интерфейса `ManagedCertificate` в `packages/contracts/src/management.ts` (валидация на консоли — `managedCertificateSchema` в `apps/api/src/server-management/managed-certificate.schema.ts`):

| Поле                    | Тип               |
| ----------------------- | ----------------- |
| `store`                 | `CertStore`       |
| `subject`               | string            |
| `issuer`                | string            |
| `serial`                | string            |
| `thumbprintSha1`        | string hex        |
| `thumbprintSha256`      | string hex        |
| `signatureAlgorithmOid` | string            |
| `notBefore`             | ISO 8601 с offset |
| `notAfter`              | ISO 8601 с offset |
| `keyUsage`              | string[]          |
| `hasPrivateKey`         | boolean           |

Пагинация: стабильная сортировка по `thumbprintSha1` (asc); `nextCursor` — SHA-1 последней записи в `items`, если есть ещё строки, иначе `null` (как `MockServerManagement` в тестах консоли).

### `POST /api/management/certificates`

Тело JSON:

```json
{ "store": "ROOT" | "CA" | "MY", "derBase64": "<base64>", "password": "<optional>" }
```

- `derBase64` — DER сертификата или контейнер PFX/PKCS#12 (для `MY` с закрытым ключом).
- `password` — только для PFX; **не писать в лог**, не включать в тексты ошибок и не эхоить в ответ при 4xx/5xx (консоль при ошибке импорта логирует только статус — см. `omitErrorBodyFromLogs` в `HttpServerManagementClient.importCertificate`).

Ответ **200** — один объект `ManagedCertificate` (импортированный/обновлённый в CSP).

### `GET …/:store/:thumb/export`

Ответ **200**: `{ "derBase64": "<base64 DER>" }` (публичная часть; для контейнера с ключом — экспорт по правилам CSP, без пароля в JSON).

### `DELETE …/:store/:thumb`

Ответ **204** без тела или **200** с `{ "ok": true }` — консоль принимает оба варианта.

Отзыв (`POST /api/certificates/.../revoke` на консоли) в модуле сервера **отдельного** маршрута не нужен: консоль вызывает тот же `deleteCertificate` на сервере и ведёт локальную отметку `revokedAt` в Postgres.

## Логические хранилища и CSP

Данные лежат в томе CSP `/var/opt/cprocsp` (в compose консоли — `./cert_storage` → `/var/opt/cprocsp`). Entrypoint образа сервера v1.5.1 (как в `docs/PLAN.md`):

| Источник при старте контейнера | CSP / certmgr                          |
| ------------------------------ | -------------------------------------- |
| `*.cer` из `/certs/root`       | **`mroot`** (корневые УЦ)              |
| PFX из `/certs/user`           | **`uMy`** (пользовательские, с ключом) |

Маппинг API → вызовы `certmgr` (имена store как в CryptoPro):

| `store` в API | Хранилище certmgr   | Примечание                                                                                                                                                                                                         |
| ------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ROOT`        | `mRoot` / `mroot`   | Согласовать с entrypoint: корни с `/certs/root`.                                                                                                                                                                   |
| `MY`          | `uMy`               | PFX и сертификаты с закрытым ключом оператора.                                                                                                                                                                     |
| `CA`          | **открытый вопрос** | Промежуточные УЦ: **`mCA`** (машинное) или **`uCA`** (пользовательское)? До решения владельца зафиксировать один вариант в коде и в README образа; в плане допустить feature-flag или env `MANAGEMENT_CA_STORE=mCA | uCA`с default после ответа на пункт 4 в`docs/PLAN.md`. |

Импорт **`ROOT`** и **`MY`** нужен оператору консоли (право `certificates.import` у `OPERATOR` в `packages/contracts/src/auth.ts`). Импорт в **`CA`** — только у admin (`certificates.import.ca`); API консоли отклоняет оператора с **403** до вызова `ServerManagement`. Сервер принимает любой `store` из `CERT_STORES`, если передан валидный токен модуля.

Удаление консоль ограничивает правом `certificates.delete` (только admin); сервер при `DELETE` снова проверяет только `Bearer` модуля.

## Реализация на стороне сервера (файлы v1.5.1)

Добавить в каталог `src/management/` (рядом с клиентом консоли из SI-01):

| Файл                                    | Роль                                                                                                                                                                                                                                                          |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `management-certificates.controller.ts` | Маршруты таблицы выше, guard токена на классе контроллера.                                                                                                                                                                                                    |
| `certificate-store.service.ts`          | Оркестрация list/import/export/delete, маппинг `CertStore` → certmgr store.                                                                                                                                                                                   |
| `certmgr.runner.ts`                     | spawn `certmgr` (путь из `ConfigService.cryptoproCertmgrPath` / default `/opt/cprocsp/bin/amd64/certmgr`); таймаут; парсинг stdout **без** записи аргументов с паролем.                                                                                       |
| `certificate-parser.ts`                 | Разбор DER (ASN.1): subject, issuer, serial, OID алгоритма, сроки, key usage; отпечатки SHA-1 и SHA-256 от DER. Не опираться на `crypto.X509Certificate` для ГОСТ (см. `docs/PLAN.md`, раздел «Сертификаты»). При наличии готовых обёрток — `trusted-crypto`. |
| `management-certificates.dto.ts`        | Валидация query/body (zod или class-validator в стиле сервера).                                                                                                                                                                                               |

**List:** обход хранилища через `certmgr -list -store <…>` (или API `trusted-crypto`), сбор метаданных, фильтр `q`, slice по курсору.

**Import:** запись во временный файл с правами `0600`, вызов install/import (`certmgr -inst`, `-importpfx` или путь из `CRYPTOPRO_PFX_INSTALL_CHAIN` после SI-02); пароль PFX только через stdin или файл `0600`, **не** argv (argv виден в `ps`), не в логах Nest. После успеха — перечитать DER и вернуть `ManagedCertificate`.

**Export:** `certmgr -export` / чтение DER по thumbprint.

**Delete:** `certmgr -del` по SHA-1 thumbprint в выбранном store.

Ошибки CSP: **404** если сертификат не найден; **400** на невалидный base64/store; **502** не использовать — лучше **500** с коротким сообщением без stderr с секретами.

Модуль management на сервере **не регистрируется**, если модуль выключен (см. SI-01); при включении маршруты сертификатов доступны с тем же токеном, что и `GET /api/management/config` на консоли.

## Что не делать (границы SI-03)

- Не дублировать журнал консоли и не слать события импорта на `POST /api/management/events` (SI-04).
- Не проверять JWT или роль консоли.
- Не хранить пароль PFX ни в файлах, ни в логах, ни в ответах об ошибке.
- Не менять entrypoint-скрипт установки `/certs/*` (только документировать согласованность с `ROOT`/`MY`).

## Проверка после переноса в GitLab

1. Включён модуль, валидный токен: `GET /api/management/certificates?limit=10` → `items[]` с полным набором полей `ManagedCertificate`; корни из entrypoint видны в `store: ROOT`.
2. `POST` импорт в `MY` с PFX и паролем → **200**, `hasPrivateKey: true`; в логах сервера нет подстроки пароля (проверить при намеренном 500 от CSP).
3. `GET …/export` и `DELETE …` для известного thumbprint; консольный `pnpm test` с mock не заменяет этот шаг — smoke вручную или интеграция в репозитории сервера.
4. Неверный или пустой `Authorization` → **401** на всех четырёх операциях.
5. Модуль выключен (нет пары env из SI-01) → маршрутов `/api/management/certificates*` нет или **404**, продуктовый API подписи без изменений.

## Связанные задачи

- **SI-01:** pull конфигурации с консоли.
- **SI-02:** `ConfigService`, путь `certmgr`, PFX chain.
- **SI-04:** ingest событий на `{MANAGEMENT_URL}/api/management/events` (`ManagementController` в `apps/api/src/management/management.controller.ts`).
