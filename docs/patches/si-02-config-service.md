# SI-02: ConfigService вместо констант

План правки для **КриптоАРМ Server** (`git.digtlab.ru/trusted/cryptoarm/server`, актуальный релиз или `main`). Патч **не применяется** из репозитория консоли `dalosai/d`; его переносят вручную в GitLab сервера и собирают образ там же.

**Зависимость:** [SI-01](si-01-management.md) (модуль `src/management/`, pull и long-poll снимка консоли).

**Скоуп SI-02:** убрать экспорт «замороженных» констант и чтение `process.env` на загрузке модулей; ввести `ConfigService` с геттерами. Ключи с `apply: hot` в каталоге консоли (`SERVER_SETTINGS` в `packages/contracts`) читаются **на каждом** обращении. Ключи `restart` и `entrypoint` в рантайме **не считаются применёнными** — только лог и списки `restartRequired` / `entrypointRequired` из снимка; фактическая смена порта, TSL auto-update, лицензий и т.д. — после перезапуска процесса или контейнера.

Каталог ключей и `apply` сверять с `packages/contracts/src/settings.ts` на `main` в `dalosai/d`.

## Контракт консоли (проверено по `apps/api`)

Базовый путь API консоли: глобальный префикс `/api`, контроллер `@Controller('management')`, guard на всех маршрутах модуля.

| Метод  | Путь                                      | Назначение                                                                |
| ------ | ----------------------------------------- | ------------------------------------------------------------------------- |
| `GET`  | `/api/management/config`                  | Мгновенный снимок (`SettingsService.effectiveConfig`).                    |
| `GET`  | `/api/management/config?since=<revision>` | Long-poll до роста ревизии или таймаута **30 с** (`CONFIG_LONG_POLL_MS`). |
| `POST` | `/api/management/events`                  | Ingest событий (SI-04, здесь не меняется).                                |

Заголовок: `Authorization: Bearer <MANAGEMENT_TOKEN>` — тот же секрет, что в env консоли `MANAGEMENT_TOKEN`; при отсутствии или несовпадении — **401** (`ManagementTokenGuard`).

Параметр `since`: только неотрицательное целое в десятичной записи (`/^\d+$/`). Иначе **400**. Если `since` больше текущей ревизии (например, БД консоли пересоздали), консоль **не** отдаёт 400: держит соединение до таймаута и возвращает **200** с актуальным `revision` (часто `0`) и пустым или новым `values`.

Тело снимка (JSON), тип `EffectiveConfig`:

- `revision: number`
- `values: Record<string, string>` — только ключи, явно сохранённые в консоли; отсутствующий ключ = «оставить env-запас на сервере»
- `restartRequired: string[]` — ключи с `apply: restart` из каталога (статический список в консоли)
- `entrypointRequired: string[]` — ключи с `apply: entrypoint` (лицензии и т.п.)

Секреты в `values` приходят в открытом виде; не логировать и не включать в тексты ошибок.

### Устойчивость long-poll (дополнение к SI-01)

После любого успешного ответа `GET …/config` (с `since` или без), если **`revision` в теле меньше**, чем локальная ревизия клиента **или** меньше переданного в запросе `since` (типичный случай — пересоздание БД консоли):

1. Сбросить локальную ревизию.
2. Немедленно выполнить `GET …/config` **без** `since`.
3. Продолжить long-poll с новой ревизией.

Неверный формат `since` по-прежнему **400** — отдельный случай: один сброс long-poll и pull без `since`, как в SI-01.

## Приоритет значения в геттерах

Для каждого ключа из каталога (и для legacy-чтений, перечисленных ниже):

1. Встроенный default продукта (как сейчас в `config.ts` / хардкод в сервисах).
2. `process.env[key]` — **снимок при старте процесса** (после `dotenv`), запас если консоль недоступна или ключа нет в `values`.
3. `values[key]` из последнего успешного pull консоли — **перекрывает** env для этого ключа.

Парсинг типов (boolean, integer, enum, hexColor) — в одном месте в `ConfigService`, с теми же допусками, что в сервере (например, ограничение `STAMP_SCALE` 0.4–1).

## Новый и изменённые файлы сервера

### `src/config/config.service.ts` (новый)

Nest-провайдер, экспортируется из `ConfigModule` / `ManagementModule`.

- Зависимость: `ManagementConfigSyncService` (снимок SI-01).
- Публичный API: геттеры по именам настроек (`get port()`, `get stampColor()`, …) и/или `getString(key)`, `getBoolean(key)`, … с учётом `apply`.
- **`hot`:** каждый геттер вызывает `resolve(key)` → management value → env snapshot → default.
- **`restart` / `entrypoint`:** геттеры для **фактического поведения процесса** читают только env snapshot + default (как при старте). Отдельно `getDesiredString(key)` / снимок консоли — для сравнения и логов «ожидается X, работает Y» после pull.
- После обновления снимка: для каждого ключа из `restartRequired` ∪ `entrypointRequired`, если `values[key]` отличается от того, что реально использует процесс, — одна строка лога без секретов (`management: restart required for PORT`, `management: entrypoint required for TRUSTED_LICENSE`).

`src/config.ts` **не удалять сразу** как файл entrypoint: превратить в тонкий слой — `dotenv`, `managementEnabled`, re-export геттеров со старыми именами там, где SI-02 ещё не перевёл импорты (постепенная замена `export const PORT` на deprecated-обёртки, вызывающие `ConfigService`, либо удалить константы и обновить все импорты в одном PR сервера).

### `src/management/management-config-sync.service.ts` (доработка SI-01)

- Правило «`revision` меньше локальной / `since`» (см. выше).
- После замены снимка с более высокой ревизией вызывать хук `onConfigRevisionApplied(revision)` у `ConfigService` (обновить только in-memory снимок; hot-ключи подхватятся при следующем геттере).

### `src/management/management.controller.ts` на сервере (опционально в SI-02)

`GET /api/management/applied-revision` → `{ "revision": number | null }`:

- `revision` — ревизия консоли, для которой сервер **применил** все **hot**-ключи из `values` (последний успешный pull без расхождения по смыслу «процесс уже читает актуальные hot-значения»). Контракт консоли: `ServerManagement.pullAppliedRevision()` → `GET` на базовый URL сервера с тем же `Authorization`, путь `/api/management/applied-revision` (см. `HttpServerManagementClient` в `apps/api`).

До первого pull — `{ "revision": null }`. Ключи только из `restartRequired` / `entrypointRequired` не повышают «применённую» ревизию сами по себе.

## Файлы сервера, которые нужно перевести на геттеры

### `src/config.ts`

Все ключи с `origin: 'config.ts'` в каталоге консоли — через `ConfigService`.

| Группа               | Примеры ключей                                                     | `apply` в консоли                            | Поведение после SI-02                                                                                                                                  |
| -------------------- | ------------------------------------------------------------------ | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| server               | `PORT`, `SWAGGER_BASE_PATH`, `JSON_LIMIT`                          | restart                                      | Слушают порт и лимиты только значения старта; смена в консоли — лог + `restartRequired`.                                                               |
| apiAuth              | `AUTH_MODE`, `API_KEYS`                                            | hot                                          | Гарды читают геттер **на каждый запрос** (уже так на каждый запрос для `AUTH_MODE`).                                                                   |
| logging              | `LOG_LEVEL`                                                        | hot                                          | Уровни лога при каждом обращении или при смене снимка — по текущей реализации Nest; минимум — геттер на каждый запуск логики, где уровень проверяется. |
| tsp retry            | `CRYPTO_TSP_RETRY_*`                                               | hot                                          | Геттеры в местах enhance TSP.                                                                                                                          |
| pfx                  | `CRYPTOPRO_PFX_INSTALL_CHAIN`, `CRYPTOPRO_CERTMGR_PATH`            | hot / restart для `CRYPTOPRO_PFX_CACHE_SIZE` | Кэш PFX — restart; цепочка и путь certmgr — hot.                                                                                                       |
| pdf / stamp / report | `ADD_VISUAL_STAMP`, `STAMP_*`, `REPORT_STAMP_*`, `SIGN_REPORTS`, … | hot                                          | См. **`STAMP_COLOR` ниже**.                                                                                                                            |
| docs                 | `DOCS_CONVERT_*`                                                   | hot                                          | URL и тип конвертера на каждый вызов.                                                                                                                  |
| qualified / tsl      | `QUALIFIED_*`, `CMS_VERIFY_*`, `TSL_URL`, `TSL_CACHE_TTL`          | hot (кроме см. ниже)                         | TSL XML и TTL — hot; фоновые флаги — restart.                                                                                                          |
| tsl flags            | `TSL_AUTO_UPDATE_ENABLED`, `TSL_CRL_HISTORY_ENABLED`               | **restart**                                  | Включаются в `main.ts` / регистрации модулей **только при старте**; смена в консоли не запускает и не останавливает фон без рестарта процесса.         |

**`TSL_AUTO_UPDATE_ENABLED`:** в каталоге консоли `apply: restart`, описание: фоновое обновление PEM в `main.ts` при boot. План: геттер для **рабочего** значения — только env при старте; желаемое из pull — лог «требуется перезапуск процесса», ключ в `restartRequired`.

**Лицензии** (`CRYPTOPRO_LICENSE`, `CRYPTOPRO_TSP_LICENSE`, `CRYPTOPRO_OCSP_LICENSE`, `TRUSTED_LICENSE`): `apply: entrypoint`, `origin: entrypoint`. Node их **не применяет**. Pull сохраняет желаемое в снимке; CMD/entrypoint контейнера читает env при **следующем** старте контейнера. В логе: «требуется перезапуск контейнера / entrypoint» для ключей из `entrypointRequired`; не обновлять CSP license в рантайме из management.

**`STAMP_COLOR` (hot):** геттер `stampColor` (и связанные `stampBackgroundColor`, …) вызывается при **каждой** отрисовке штампа (PAdES, data stamp, отчёт). После pull консоли и long-poll смена `#4c40d2` → другой hex **без рестарта** попадает в следующий PDF/штамп. Проверка: PATCH `STAMP_COLOR` в консоли → long-poll на сервере → новый запрос подписи/отчёта с визуальным штампом использует новый цвет.

Ключи `example-only` в каталоге (`CRYPTOPRO_PFX_INSTALL_MODE`, `REPORT_SIGN_REASON`, …) типичная сборка сервера не читает — в SI-02 не добавлять геттеры, консоль может хранить их для UI.

### `src/report.service.ts`

Сейчас на загрузке модуля: `process.env` для `REPORT_TITLE`, `DATA_STAMP_TITLE`, `REPORT_INFO_MESSAGE`, `COMPANY_NAME`, `WEBSITE_URL`; чтение файлов `FONT_PATH`, `FONT_FAMILY`, регистрация шрифта, загрузка `VALID_IMG_PATH` / `INVALID_IMG_PATH`.

| Ключ                                                                             | `apply` | Действие в патче                                                                                      |
| -------------------------------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------- |
| `REPORT_*`, `DATA_STAMP_*`, `REPORT_INFO_MESSAGE`, `COMPANY_NAME`, `WEBSITE_URL` | hot     | Убрать модульные `const`; в методах генерации отчёта — `configService.get…()` на каждый вызов.        |
| `FONT_PATH`, `FONT_FAMILY`, `VALID_IMG_PATH`, `INVALID_IMG_PATH`                 | restart | Оставить инициализацию **один раз** при старте модуля из env snapshot; не перечитывать файл при pull. |

Штамп отчёта: `REPORT_STAMP_*` с fallback на `STAMP_*` — логика fallback в геттерах `ConfigService`, не закэшированные копии на load.

### `src/pades.service.ts`

- `TSP_SERVICE_ADDRESS` — hot (`process.env` сейчас на load) → геттер на каждый enhance/sign.
- `PADES_CONTENT_LENGTH` — hot → геттер при расчёте `/Contents`.

Параметры штампа (`STAMP_*`, `STAMP_PAGES`) — через `ConfigService` в коде визуального штампа, включая **`STAMP_COLOR`**.

### `src/cms.service.ts`

- `TSP_SERVICE_ADDRESS` — hot → геттер в путях enhance CMS.

### `src/xml-gost.service.ts`

- `TSP_SERVICE_ADDRESS`, `CRYPTOPRO_TSPUTIL_PATH` — hot → геттеры в функциях подписи/verify XML (путь tsputil — на каждый spawn/вызов).

### `src/constants.ts` (или аналог)

- `MAX_STAMP_IMAGE_WIDTH` — hot (`process.env` на load) → функция или геттер, вызываемый при сборке размеров штампа, не константа модуля.

## Что не делать (границы SI-02)

- Не симулировать применение `PORT`, `JSON_LIMIT`, `TSL_AUTO_UPDATE_ENABLED`, `TSL_CRL_HISTORY_ENABLED`, `CRYPTOPRO_PFX_CACHE_SIZE`, resource paths отчёта до рестарта.
- Не вызывать `setup_license` из Node при изменении лицензий в pull.
- HTTP API сертификатов и ingest событий — SI-03 / SI-04.

## Проверка после переноса в GitLab

1. Модуль management выключен — поведение как без модуля управления, геттеры ≡ прежние константы (env + defaults).
2. Включён management: PATCH hot-ключа (`STAMP_COLOR`, `AUTH_MODE`) → без рестарта сервера следующая операция видит новое значение.
3. PATCH `PORT` или `TSL_AUTO_UPDATE_ENABLED` → в логе restart required; процесс слушает старый порт / старый режим TSL до рестарта.
4. PATCH лицензии → лог entrypoint/container; CSP не меняется до рестарта контейнера.
5. Пересоздать БД консоли (ревизия 0): сервер с `since` ≫ 0 после ответа с меньшей ревизией делает reset и full pull без `since`.
6. `GET /api/management/applied-revision` с токеном модуля — revision растёт после pull с hot-изменениями; консольный `pullAppliedRevision` получает ожидаемую форму.

## Связанные задачи

- **SI-01:** модуль, pull, long-poll (уже описан).
- **SI-03:** сертификаты на сервере.
- **SI-04:** `POST /api/management/events` с сервера на консоль.
