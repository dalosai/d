# Панель управления КриптоАРМ Server

Веб-консоль (control plane) для **одной** установки [КриптоАРМ Server](https://git.digtlab.ru/trusted/cryptoarm/server): обзор состояния, настройки продукта, сертификаты, журнал аудита и локальные пользователи. Собственный PostgreSQL; криптооперации остаются на сервере. Связь с сервером — по `CRYPTOARM_SERVER_URL` и общему `MANAGEMENT_TOKEN` (HTTP API и long-poll конфигурации).

Доменные правила и архитектура — [docs/PLAN.md](docs/PLAN.md), бэклог — [docs/BACKLOG.md](docs/BACKLOG.md).

## Интерфейс

React (Vite), русский и английский, светлая и тёмная тема, узкая вёрстка. Бренд: PT Sans, акцент `#CC4533`. PWA: `manifest.webmanifest` и service worker для оболочки (API всегда по сети).

Разделы после входа:

| Раздел           | Маршрут         | Содержание                                                                                      |
| ---------------- | --------------- | ----------------------------------------------------------------------------------------------- |
| **Обзор**        | `/dashboard`    | Метрики сертификатов, журнала, настроек, связи с сервером, пользователей; `GET /api/stats`      |
| **Сертификаты**  | `/certificates` | Список с курсором, синхронизация с сервером, импорт/экспорт (по правам)                         |
| **Настройки**    | `/settings`     | Каталог `SERVER_SETTINGS`, маска секретов, история; сервер забирает снимок через management API |
| **Журнал**       | `/journal`      | Неизменяемые события, цепочка хешей, экспорт CSV (admin)                                        |
| **Пользователи** | `/users`        | Учётные записи консоли, роли `ADMIN` / `OPERATOR` (admin)                                       |

OpenAPI (Swagger UI): <http://localhost:3000/api/docs> (`SWAGGER_ENABLED=false` отключает). Через nginx в compose: <http://localhost:8080/api/docs>.

## Что нужно локально

Node.js 22, pnpm 10, Docker. Для `pnpm dev` достаточно Postgres (его поднимает compose).

Учётная запись первого администратора в примерах: `admin@example.com` / `ChangeMe123!`. Для разработки пароль слабый, в настоящем стенде его меняют.

## Разработка без контейнера API

```bash
cp .env.example .env
docker compose up -d postgres
set -a && source .env && set +a
pnpm install
pnpm db:migrate
pnpm dev
```

API: <http://localhost:3000/health>. Интерфейс: <http://localhost:5173>.

## Консоль отдельно от сервера

Базовый `docker-compose.yml` — Postgres, API и web:

```bash
docker compose up -d --build
```

Интерфейс: <http://localhost:8080>. API с хоста: <http://localhost:3000>.

Если КриптоАРМ Server уже запущен отдельно, задайте оба параметра:

```bash
CRYPTOARM_SERVER_URL=https://cryptoarm.example:3037 \
MANAGEMENT_TOKEN='change-me-shared-token' \
docker compose up -d --build
```

На стороне сервера в env — тот же `MANAGEMENT_TOKEN` и `MANAGEMENT_URL` на эту консоль (когда на сервере включён модуль управления по [планам патча](docs/patches/si-01-management.md)). Пустые `CRYPTOARM_SERVER_URL` и `MANAGEMENT_TOKEN` означают «сервер не привязан»; консоль при этом работает. Задать нужно оба сразу.

## Консоль и КриптоАРМ Server в одном compose

Образ сервера собирается в его репозитории, не здесь:

```bash
cd /path/to/cryptoarm/server
docker compose build cryptoarm.server
```

Рядом с этим репозиторием — `cryptoarm-server.env` (лицензии CSP и КриптоАРМ) и при необходимости:

```bash
MANAGEMENT_URL=http://api:3000
MANAGEMENT_TOKEN=dev-management-token
```

Запуск:

```bash
docker compose -f docker-compose.yml -f docker-compose.server.yml up -d --build
```

Образ сервера: переменная `CRYPTOARM_SERVER_IMAGE` (по умолчанию `cryptoarm.server:latest` — локальная сборка или тег из registry). CI подменяет образ заглушкой; на стенде укажите свой тег, например `registry.example/cryptoarm.server:latest`.

Сервис `cryptoarm.server` в сети `internal`. Консоль → `http://cryptoarm.server:3037`, сервер → `http://api:3000`. Порт API сервера снаружи — `3037`. Тома `./cert_storage` и `./certs` — как в compose сервера.

## Демо интерфейса (GitHub Pages)

Полностью в браузере, API подменяется [MSW](https://mswjs.io/):

- URL: <https://dalosai.github.io/d/>
- Локально: `pnpm --filter @cryptoarm/web dev:demo` → <http://localhost:5173/d/> (`admin@example.com` / `operator@example.com`, пароль `DemoPass123!`).
- Сборка как на Pages: `pnpm --filter @cryptoarm/web build:demo`.

Pages: источник **GitHub Actions** (`.github/workflows/pages.yml`).

## Проверки

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm test:integration
pnpm build
bash scripts/smoke.sh http://127.0.0.1:3000
```

Интеграционные тесты: Postgres `cryptoarm` / `cryptoarm`, база `cryptoarm_test` на `localhost:5432`.
