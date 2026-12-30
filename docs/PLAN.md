# План: панель управления КриптоАРМ Server

Монорепозиторий веб-консоли. Поведение и границы продукта — здесь и в [BACKLOG.md](BACKLOG.md).

## Назначение

Веб-консоль для одной установки **КриптоАРМ Server** (репозиторий `https://git.digtlab.ru/trusted/cryptoarm/server`). Образ и релиз сервера задаются на стороне GitLab/registry (`CRYPTOARM_SERVER_IMAGE`, по умолчанию `cryptoarm.server:latest`), не версией этого репозитория. У процесса сервера своей БД нет; сертификаты — в CSP.

Консоль — отдельный control plane со своим PostgreSQL: желаемая конфигурация, метаданные сертификатов, журнал, пользователи. Криптооперации (подпись, проверка, шифрование) на сервере.

Оболочка после входа: **Обзор**, **Сертификаты**, **Настройки**, **Журнал**, **Пользователи** (admin), профиль. UX — боковое меню / узкий экран, ru/en, светлая и тёмная тема, PWA-оболочка.

## Поведение КриптоАРМ Server без модуля управления

Ориентир по дереву сервера на `main` (без привязки к номеру релиза в этом документе).

- `src/config.ts` вызывает `dotenv` и экспортирует константы. Часть значений читается напрямую из `process.env` при загрузке модуля: `report.service.ts` (отчёт, `COMPANY_NAME`, `WEBSITE_URL`), `pades.service.ts` и `cms.service.ts` (`TSP_SERVICE_ADDRESS`), `xml-gost.service.ts` (`TSP_SERVICE_ADDRESS`, `CRYPTOPRO_TSPUTIL_PATH`), `constants.ts` (`MAX_STAMP_IMAGE_WIDTH`). Пока это константы, **любое изменение требует перезапуска процесса**.
- Лицензии CSP и КриптоАРМ ставятся **до Node**: `CMD` образа вызывает `setup_license`, `setup_tsp_license`, `setup_ocsp_license`. Смена лицензии — перезапуск контейнера с новым окружением, не горячая подмена в процессе.
- Сертификаты — в томе CSP `/var/opt/cprocsp`, утилита `certmgr` и библиотека `trusted-crypto`. Entrypoint при старте кладёт `*.cer` из `/certs/root` в хранилище `mroot` и PFX из `/certs/user` в `uMy`. Доверенные УЦ также приходят из TSL `https://e-trust.gosuslugi.ru/.../ca/getxml`, автообновление включается `TSL_AUTO_UPDATE_ENABLED` в `main.ts`.
- Авторизация API сервера: `AUTH_MODE=none|apikey`, ключи в `API_KEYS`. Это не пользователи консоли.
- Своей БД у сервера нет.

Каталог ключей в коде панели — `SERVER_SETTINGS` в `packages/contracts`. Он собран из `.env.example` плюс ключи, которые процесс реально читает, но в пример не попали. Поля `origin: example-only` — ключ есть в примере, типичная сборка сервера без доработок его не читает (`CRYPTOPRO_PFX_INSTALL_MODE`, `REPORT_SIGN_REASON`, `REPORT_SIGN_LOCATION`, `REPORT_SIGN_CONTACT_INFO`).

## КриптоАРМ ID

Публичное облако: issuer `https://id.cryptoarm.ru`.

Оба URL отдают **один и тот же** discovery-документ:

- `https://id.cryptoarm.ru/.well-known/openid-configuration`
- `https://id.cryptoarm.ru/api/oidc/.well-known/openid-configuration`

Из документа (не из догадки по пути):

| Поле                 | Значение                                                                                          |
| -------------------- | ------------------------------------------------------------------------------------------------- |
| issuer               | `https://id.cryptoarm.ru`                                                                         |
| authorization        | `/oidc/auth`                                                                                      |
| token                | `/oidc/token`                                                                                     |
| userinfo             | `/oidc/me`                                                                                        |
| jwks                 | `/oidc/jwks`                                                                                      |
| end session          | `/oidc/session/end`                                                                               |
| PKCE                 | `S256`                                                                                            |
| id_token             | `RS256`                                                                                           |
| grant, который берём | `authorization_code` + PKCE, confidential client (`client_secret_post` или `client_secret_basic`) |

Коробочная установка описывает и `https://ID_HOST/.well-known/openid-configuration`, и `https://ID_HOST/api/oidc/.well-known/openid-configuration`. Клиент не склеивает пути сам: он читает discovery. В облаке issuer — корень хоста, а рабочие эндпоинты лежат под `/oidc/`, не под `/api/oidc/`.

Среди claims есть `permissions`, `scopes`, `email`, `systemClient`, `orgClient`. Отдельного claim `groups` в discovery нет. Сопоставление с ролями консоли настраивается переменными, claim по умолчанию — `permissions`.

## Архитектура

```text
браузер (React)
    → консоль /api  (NestJS, Postgres)     ← источник правды для настроек, метаданных, журнала
         ↑ pull config / long-poll              ↓ cert store API
         ↑ ingest событий
    модуль управления внутри КриптоАРМ Server (отдельный репозиторий GitLab)
         → CSP /var/opt/cprocsp, certmgr, trusted-crypto
```

Монорепозиторий pnpm:

- `apps/api` — NestJS, Sequelize, JWT.
- `apps/web` — React, Vite, i18next (ru/en), темы.
- `packages/contracts` — роли, права, каталог настроек, контракт модуля управления.

Своя авторизация консоли (логин, OIDC, роли) не смешивается с `AUTH_MODE` сервера. `AUTH_MODE` и `API_KEYS` — обычные настройки продукта.

## Интеграция с сервером

**Основной вариант.** Консоль — control plane со своим Postgres. В сервер добавляется необязательный модуль управления. Он включается окружением `MANAGEMENT_URL` + `MANAGEMENT_TOKEN` (или внутренним портом с тем же токеном, позже можно заменить на mTLS).

1. При старте и по сигналу об изменении (long-poll, SSE или webhook — в бэклоге выбран long-poll как первый механизм) сервер забирает эффективную конфигурацию. Окружение процесса — загрузка и запасной источник, если консоль недоступна или ключ в снимке отсутствует. `config.ts` перестаёт быть набором констант и становится `ConfigService` с типизированными геттерами. Ключи с `apply: hot` читаются на каждом использовании. Ключи `restart` и `entrypoint` консоль помечает, процесс их не подхватывает до перезапуска.
2. Модуль отдаёт операции хранилища: list, import, export, delete для ROOT / CA / MY через `certmgr` / `trusted-crypto`, плюс разбор сертификата, в том числе ГОСТ. Консоль хранит метаданные и журнал, байты сертификата в CSP не дублирует как второе хранилище правды.
3. Сервер шлёт в консоль операционные события: подпись, проверка, ошибки, «конфиг применён».

Контракт уже намечен типами `ServerManagement` и `AdminManagement` в `packages/contracts`. Тесты консоли ходят в mock этого контракта, не в живой CSP.

Приоритет значения после появления модуля:

1. Встроенный default продукта, если ключ нигде не задан.
2. Окружение процесса — запас, если консоль недоступна или ключ не прислан.
3. Значение из Postgres консоли перекрывает окружение для ключей `hot` после успешного pull.
4. Лицензии (`apply: entrypoint`) применяются скриптами CMD. Pull внутри Node их не активирует. Консоль хранит желаемое значение и показывает, что нужен перезапуск контейнера.

**Вариант A.** Консоль генерирует `.env` и перезапускает контейнер через Docker API. Проще, но нужен доступ к docker.sock, есть простой во время рестарта, и это не управляет хранилищем сертификатов. Запасной путь, не основной.

**Вариант B, общая БД.** Отклонён: сервер сегодня без БД, общая схема свяжет процессы и миграции.

Патч модуля управления в этот GitHub-репозиторий не входит. Задачи роли `server-integration` пишут план правки под актуальное дерево GitLab сервера (`docs/patches/`).

## Развёртывание

По умолчанию консоль и КриптоАРМ Server работают в **одном** compose-проекте и в общей сети `internal`. Консоль умеет и отдельный запуск: тогда адрес сервера и общий токен задаются окружением. Файлы складываются, а не копируются.

| Файл                        | Что поднимает                                                                         |
| --------------------------- | ------------------------------------------------------------------------------------- |
| `docker-compose.yml`        | Postgres, API и web. Сеть `internal`. Это и локальная разработка, и отдельная консоль |
| `docker-compose.server.yml` | Сервис `cryptoarm.server` в ту же сеть и внутренние URL. Сам по себе не запускается   |

Общий запуск:

```bash
docker compose -f docker-compose.yml -f docker-compose.server.yml up -d --build
```

Образ `cryptoarm.server` собирается в репозитории сервера (`docker compose build` там) или берётся из registry. Этот репозиторий образ не собирает: в override — `CRYPTOARM_SERVER_IMAGE` (по умолчанию `cryptoarm.server:latest`), `pull_policy: never` (ожидается локальный тег или предварительный pull). Том CSP — `./cert_storage` → `/var/opt/cprocsp`, `./certs` → `/certs`. Лицензии — CMD контейнера из `CRYPTOARM_SERVER_ENV_FILE` (по умолчанию `./cryptoarm-server.env`).

Внутри сети:

| Переменная             | Куда            | Значение в общем compose           |
| ---------------------- | --------------- | ---------------------------------- |
| `CRYPTOARM_SERVER_URL` | API консоли     | `http://cryptoarm.server:3037`     |
| `MANAGEMENT_URL`       | процесс сервера | `http://api:3000`                  |
| `MANAGEMENT_TOKEN`     | оба             | один секрет, не короче 16 символов |

До включения модуля управления на сервере (патчи в `docs/patches/`) процесс сервера может не читать `MANAGEMENT_URL` / `MANAGEMENT_TOKEN`; консоль всё равно использует пару `CRYPTOARM_SERVER_URL` + `MANAGEMENT_TOKEN` для исходящих вызовов и management API. Пустые URL и токен — «сервер не подключён», API консоли стартует. Задать нужно оба сразу.

Отдельный запуск — только базовый файл. Сервер уже где-то слушает, с консоли до него есть маршрут:

```bash
CRYPTOARM_SERVER_URL=https://cryptoarm.example:3037 \
MANAGEMENT_TOKEN='change-me-shared-token' \
docker compose up -d --build
```

На сервере в его собственном env тогда те же `MANAGEMENT_URL` (доступный ему адрес консоли) и `MANAGEMENT_TOKEN`. Общей docker-сети нет, docker.sock консоли не нужен.

Порты наружу: консоль `8080` (web) и `3000` (API), Postgres `5432`, в общем режиме ещё `3037` API сервера. Между контейнерами ходим по именам сервисов, не по опубликованным портам.

## Технологии

| Выбор                                   | Зачем                                                                                                                                                                                                     |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| pnpm workspaces                         | один lockfile, пакет контрактов виден и API, и UI                                                                                                                                                         |
| NestJS 11 + TypeScript                  | тот же стиль, что у сервера (там Nest 10), привычный DI                                                                                                                                                   |
| Sequelize + sequelize-typescript, Umzug | решение владельца. Модели на декораторах рядом с Nest. Миграции на TypeScript, в образе запускаются скомпилированным JS, без отдельного нативного движка и OpenSSL                                        |
| PostgreSQL 16                           | единственная БД консоли                                                                                                                                                                                   |
| Локальный пароль, argon2id              | хеш, фиктивный хеш при неизвестном пользователе                                                                                                                                                           |
| JWT access + refresh                    | Access JWT в теле ответа. Refresh — непрозрачный токен, в Postgres только хеш, cookie `refresh_token` (httpOnly, путь `/api/auth`), ротация и отзыв. Веб-клиент держит access в `sessionStorage` до FE-02 |
| OIDC, authorization code + PKCE         | универсальный клиент по discovery, провайдер — КриптоАРМ ID                                                                                                                                               |
| React + Vite                            | требование владельца. Отдельный фреймворк не нужен                                                                                                                                                        |
| i18next                                 | ru и en, русский — запасной язык                                                                                                                                                                          |
| CSS-переменные                          | светлая и тёмная тема без UI-kit                                                                                                                                                                          |
| Курсор в API, бесконечный скролл в UI   | `limit` + `cursor`, номеров страниц нет                                                                                                                                                                   |
| Jest (API), Vitest (web), Playwright    | юнит, интеграция на Postgres, e2e                                                                                                                                                                         |
| GitHub Actions                          | lint, типы, тесты, сборка, docker smoke, e2e, образ API в GHCR на `main`                                                                                                                                  |

Интеграционные тесты берут `DATABASE_URL` (сервис Postgres в CI, локальный Postgres или compose). Testcontainers не используем: в Actions уже есть сервис, вложенный Docker не нужен.

## Роли и права

Ровно две роли-назначения: `ADMIN` и `OPERATOR`. Проверки в коде смотрят **право**, не имя роли (`hasPermission` в `@cryptoarm/contracts`). Новая роль — значение enum и строка в `ROLE_PERMISSIONS`, без россыпи `if (role === 'ADMIN')`.

| Право                     | admin | operator                         |
| ------------------------- | ----- | -------------------------------- |
| `settings.read`           | да    | да, секреты замаскированы        |
| `settings.write`          | да    | нет                              |
| `settings.secrets.reveal` | да    | нет                              |
| `certificates.read`       | да    | да                               |
| `certificates.export`     | да    | да                               |
| `certificates.import`     | да    | да, корневые и пользовательские  |
| `certificates.import.ca`  | да    | нет (импорт в `CA` только admin) |
| `certificates.delete`     | да    | нет                              |
| `certificates.revoke`     | да    | нет                              |
| `journal.read`            | да    | да                               |
| `journal.export`          | да    | нет                              |
| `users.read`              | да    | нет                              |
| `users.manage`            | да    | нет                              |

Импорт сертификата оператором разрешён только в `ROOT` и `MY` (право `certificates.import.ca` у admin добавляет `CA`) и **всегда** пишется в журнал: кто, когда, хранилище, subject, серийный номер, отпечаток. Неуспешная попытка тоже пишется. Запись делает API в той же транзакции, что и учёт операции. Отдельного права «писать в журнал» у оператора нет: журнал дописывает сервис, пользователь его только читает.

Сопоставление КриптоАРМ ID задаётся окружением консоли, не кодом:

- `OIDC_ROLE_CLAIM` — claim с именами (по умолчанию `permissions`; строка или массив строк).
- `OIDC_ADMIN_VALUES`, `OIDC_OPERATOR_VALUES` — списки через запятую, без учёта регистра. Совпадение с admin важнее.
- `OIDC_DEFAULT_ROLE` — `ADMIN` или `OPERATOR`, если ни одно значение не совпало. Пусто — вход запрещён.
- `OIDC_AUTO_CREATE` — `true` по умолчанию: первый успешный вход создаёт локального пользователя с `sub` как внешним ключом. `false` пускает только уже существующего пользователя. Без роли сессия не создаётся.
- Если OIDC-клиент включён, а отображение пустое, процесс консоли не стартует.

Локальный пользователь хранит роль в колонке `users.role`. Первый администратор создаётся из `ADMIN_EMAIL` / `ADMIN_PASSWORD`.

## Настройки

Желаемые значения лежат в Postgres консоли: тип из каталога, группа, секрет маскируется (`••••••••`), пустая строка в PATCH секрета значит «не менять». История изменений неизменяема. Для секрета в истории хранится только факт смены и хеш, не само значение.

Колонка «Применение» — цель после `ConfigService`. Сегодня, пока сервер читает константы, перезапуск нужен всем ключам.

| Ключ                                                                                                                                                                                                                           | Секрет             | Применение                 | Откуда в сервере                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------ | -------------------------- | ---------------------------------- |
| CRYPTOPRO_LICENSE, CRYPTOPRO_TSP_LICENSE, CRYPTOPRO_OCSP_LICENSE, TRUSTED_LICENSE                                                                                                                                              | да                 | entrypoint                 | CMD образа                         |
| PORT, SWAGGER_BASE_PATH, JSON_LIMIT                                                                                                                                                                                            | нет                | restart                    | config.ts, старт процесса          |
| TSL_AUTO_UPDATE_ENABLED                                                                                                                                                                                                        | нет                | restart                    | цикл в main.ts                     |
| TSL_CRL_HISTORY_ENABLED                                                                                                                                                                                                        | нет                | restart                    | регистрация контроллера            |
| CRYPTOPRO_PFX_CACHE_SIZE                                                                                                                                                                                                       | нет                | restart                    | LRU в процессе                     |
| FONT_PATH, FONT_FAMILY, VALID_IMG_PATH, INVALID_IMG_PATH                                                                                                                                                                       | нет                | restart                    | чтение файлов при import           |
| CRYPTOPRO_PFX_INSTALL_MODE                                                                                                                                                                                                     | нет                | restart                    | только .env.example, код не читает |
| AUTH_MODE, API_KEYS                                                                                                                                                                                                            | ключи — да         | hot                        | config.ts, проверка на запрос      |
| LOG_LEVEL, TSP__, отчёт, штамп, SIGN_REPORTS, DOCS_CONVERT__, COMPANY_NAME, WEBSITE_URL, QUALIFIED_*, TSL_URL, TSL_CACHE_TTL, CRYPTOPRO_CERTMGR_PATH, CRYPTOPRO_PFX_INSTALL_CHAIN, PADES_CONTENT_LENGTH, MAX_STAMP_IMAGE_WIDTH | пароль отчёта — да | hot                        | config.ts или прямой process.env   |
| REPORT_SIGN_REASON, REPORT_SIGN_LOCATION, REPORT_SIGN_CONTACT_INFO                                                                                                                                                             | нет                | hot, когда начнут читаться | только .env.example                |

Полные описания, default и диапазоны — `SERVER_SETTINGS`. Расхождение, которое не надо «исправлять» молча: если `STAMP_MARGIN` не задан, код подставляет 20, а образец `.env.example` содержит 80.

## Сертификаты

Инвентарь консоли — метаданные и журнал. Байты и закрытые ключи живут в CSP.

Операции через модуль управления: список с курсором, поиск, карточка (subject, issuer, срок, серийный номер, отпечатки SHA-1 и SHA-256, OID алгоритма подписи, key usage), экспорт, импорт, удаление. Отзыв — отдельное право администратора: в v1 это локальная отметка и удаление из хранилища, не выпуск CRL. Уточнение — в открытых вопросах.

Импорт доступен оператору для корневых и пользовательских сертификатов (`ROOT` и `MY`). Удаление и отзыв — только администратор.

Разбор ГОСТ не требует проверки подписи сертификата. Структура X.509 читается как ASN.1 (subject, issuer, срок, serial, `signatureAlgorithm`). Отпечаток — хеш DER (SHA-1 как в certmgr, плюс SHA-256). Node `crypto.X509Certificate` часто не понимает ГОСТ, поэтому на него не опираемся. Характерные OID: ГОСТ Р 34.10-2012 256 `1.2.643.7.1.1.1.1`, 512 `1.2.643.7.1.1.1.2`, ГОСТ Р 34.11-2012 256 `1.2.643.7.1.1.2.2`, 512 `1.2.643.7.1.1.2.3`, ИНН `1.2.643.3.131.1.1`, ОГРН `1.2.643.100.1`. Предупреждение об истечении считается по `notAfter` (порог по умолчанию 30 дней).

Пароль PFX в базу не пишется.

## Журнал

Неизменяемый журнал консоли: вход, выход, отказ, смена настроек, импорт, экспорт, удаление, отзыв, управление пользователями. Плюс операционные события, которые пришлёт сервер (подпись, проверка, ошибка, конфиг применён).

Таблица `audit_events` только на вставку. Миграция `20261130120100-audit-events-immutable` ставит триггер `BEFORE UPDATE OR DELETE`, который отклоняет изменение. Колонки `prev_hash` и `hash` зарезервированы под цепочку хешей. Список с курсором и фильтрами (действие, актор, тип объекта, интервал). Экспорт CSV — право `journal.export`, только admin. Сам экспорт тоже пишется в журнал.

Импорт сертификата без строки журнала не считается успешным.

## Потоки входа

Локальный: `POST /api/auth/login` → проверка argon2id → access JWT (`sub`, `email`, `role`) и refresh в httpOnly cookie → `GET /api/auth/me`. `POST /api/auth/refresh` ротирует refresh и отдаёт новый access; повтор старого refresh — 401 и отзыв сменённой цепочки. `POST /api/auth/logout` отзывает refresh. `POST /api/auth/password` проверяет текущий пароль, меняет хеш и отзывает refresh. Событие смены пароля уходит в `AuditRecorder` (запись в журнал подключит BE-13). Пароль в логи не пишется.

OIDC: `GET /api/auth/oidc/start` читает discovery и редиректит на `authorization_endpoint` с PKCE S256. `GET /api/auth/oidc/callback` меняет code на `token_endpoint` из того же документа, проверяет подпись `id_token` по `jwks_uri` и сверяет `iss` с discovery и с `OIDC_ISSUER`, если он задан. Claim `OIDC_ROLE_CLAIM` разбирает `resolveOidcRole`. Совпавшая роль создаёт или обновляет локального пользователя по `sub` и выдаёт ту же сессию консоли (access JWT и refresh cookie). Чужой `iss`, пустая роль и сбой обмена сессию не создают. Пока OIDC не настроен, `GET /api/auth/oidc/start` отвечает 501. Выход из КриптоАРМ ID (`end_session_endpoint`) подключит фронтенд.

## API консоли (контур)

Префикс `/api`. Пробы: `GET /health` без префикса.

Реализовано (права через `hasPermission`): auth (включая OIDC), `GET /api/stats`, пользователи, настройки (каталог, значения, история, шифрование секретов), сертификаты (список, sync, импорт, экспорт, delete/revoke), журнал (список, фильтры, экспорт CSV, цепочка хешей), management (`GET /api/management/config` с long-poll, `POST /api/management/events`). Списки — `{ items, nextCursor }`. При отсутствии `CRYPTOARM_SERVER_URL` клиент к серверу не ходит; в тестах — mock `ServerManagement`.

## Фронтенд

Маршруты: `/login`, `/dashboard` (Обзор), `/certificates`, `/settings`, `/journal`, `/users`, `/profile`. Оболочка с боковым меню; на узком экране — drawer. Тема и язык в `localStorage`. Service worker и manifest — установка как PWA, без офлайн-API.

Списки сертификатов и журнала — `useInfiniteCursor`. Настройки — каталог по группам. Демо: `VITE_DEMO=1`, MSW. Кнопки и поля зависят от прав, не от имени роли.

## Тесты и CI

- Юнит: каталог настроек, валидация значений, матрица прав, разбор OIDC-claim, health, логин, тема и язык, бесконечный скролл.
- Интеграция: Postgres, миграция, `/health`, логин, каталог настроек, пустые списки.
- Smoke: контейнер API поднимается, `/health`, логин.
- Playwright: вход, язык, тема, три раздела, узкая вёрстка.

CI (`.github/workflows/ci.yml`): на PR и push в `main` — install, lint, format, typecheck, юнит, интеграция (сервис Postgres), build; отдельно docker smoke только по `docker-compose.yml` (образ API, без `docker-compose.server.yml`); отдельно `bash scripts/compose-server-check.sh` — `docker compose config` двух файлов и старт заглушки `scripts/cryptoarm-server-stub.Dockerfile` вместо сборки `cryptoarm.server` (в логе есть `http://cryptoarm.server:3037` и `http://api:3000`); отдельно Playwright. На `main` публикуется образ `ghcr.io/<repo>/cryptoarm-admin-api`. Повторный push в PR отменяет предыдущий прогон. Слои образа API и браузер Playwright кэшируются между прогонами, проверки те же.

## Вехи

Основной функционал консоли на `main` (обзор, настройки, сертификаты, журнал, пользователи, management API, CI). Открыто: патчи модуля управления в репозитории сервера (`docs/patches/`), доработки по [BACKLOG.md](BACKLOG.md).

## Открытые вопросы

1. Строки в `OIDC_ADMIN_VALUES` и `OIDC_OPERATOR_VALUES` для вашего приложения КриптоАРМ ID. Claim по умолчанию — `permissions`. Нужен ли другой claim (`scopes`, `systemClient`)?
2. Создавать ли пользователя консоли при первом OIDC-входе, или только заранее заведённых?
3. Какой путь discovery у коробочного ID, если он отличается от облака `id.cryptoarm.ru`? Клиент всё равно читает документ, вопрос про значение `OIDC_DISCOVERY_URL`.
4. Подтвердить хранилища: entrypoint пишет корни в `mroot`, пользовательские PFX в `uMy`. Куда класть промежуточные CA — `mCA` или `uCA`?
5. «Отозвать» — только убрать из CSP и пометить в журнале, или ещё публикация CRL?
6. Какой отпечаток показывать основным: SHA-1 как certmgr или SHA-256?
7. Как консоль записывает новую лицензию в env, который CMD сервера читает при следующем старте? В общем compose это может быть общий файл (`cryptoarm-server.env`). Docker socket для этого не используем. Нужно ли писать файл самой консоли или это ручной шаг?
8. Long-poll, SSE или webhook для сигнала «конфиг изменился»? В плане первым идёт long-poll.
9. Срок хранения журнала.
10. Входит ли `PORT` в редактируемые настройки? Смена порта не совпадёт с пробросом Docker без перезапуска.

## Вне скоупа

Флот из нескольких серверов. Прокси подписи и проверки в UI. Почта `trusted-mailcore`. Отдельная сущность «API-ключ» помимо настройки `API_KEYS`. Общая база с процессом КриптоАРМ Server.
