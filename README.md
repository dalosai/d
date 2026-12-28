# Панель управления КриптоАРМ Server

Веб-консоль для одной установки КриптоАРМ Server: настройки, сертификаты, журнал. Это скелет. Сценарии и открытые вопросы — в [docs/PLAN.md](docs/PLAN.md), задачи — в [docs/BACKLOG.md](docs/BACKLOG.md).

Консоль и КриптоАРМ Server по умолчанию живут в одном Docker Compose и в общей сети. Консоль также запускается отдельно: адрес сервера и общий токен задаются окружением.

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

API: <http://localhost:3000/health>. Документация OpenAPI (Swagger UI): <http://localhost:3000/api/docs> (отключить: `SWAGGER_ENABLED=false` в `.env`). Интерфейс: <http://localhost:5173>.

## Консоль отдельно от сервера

Базовый файл поднимает только Postgres, API и web:

```bash
docker compose up -d --build
```

Интерфейс: <http://localhost:8080>. API с хоста: <http://localhost:3000>. Swagger через nginx: <http://localhost:8080/api/docs> (прокси на тот же API).

Если КриптоАРМ Server уже запущен на другой машине или в другом compose, укажите, как до него дойти. Оба значения задаются вместе:

```bash
CRYPTOARM_SERVER_URL=https://cryptoarm.example:3037 \
MANAGEMENT_TOKEN='change-me-shared-token' \
docker compose up -d --build
```

На стороне сервера в его env должны быть тот же `MANAGEMENT_TOKEN` и `MANAGEMENT_URL` с адресом этой консоли, доступным с сервера. Сервер 1.5.1 эти переменные пока не читает: они для будущего модуля управления.

Пустые URL и токен оставляют консоль без привязки к серверу. Одно из двух без другого не даст API стартовать.

## Консоль и КриптоАРМ Server в одном compose

Образ сервера собирается в его репозитории, не здесь:

```bash
cd /path/to/cryptoarm/server
docker compose build cryptoarm.server
```

Рядом с этим репозиторием положите `cryptoarm-server.env` — тот же файл, что `.env` сервера (лицензии CSP и КриптоАРМ), и добавьте:

```bash
MANAGEMENT_URL=http://api:3000
MANAGEMENT_TOKEN=dev-management-token
```

Затем из каталога консоли:

```bash
docker compose -f docker-compose.yml -f docker-compose.server.yml up -d --build
```

Сервис `cryptoarm.server` попадает в сеть `internal`. Консоль ходит на `http://cryptoarm.server:3037`, сервер — на `http://api:3000`. Порт API сервера снаружи — `3037`. Каталоги `./cert_storage` и `./certs` монтируются в контейнер так же, как в compose сервера (`/var/opt/cprocsp` и `/certs`).

Чужой тег образа: `CRYPTOARM_SERVER_IMAGE=registry.example/cryptoarm.server:1.5.1`.

## Демо интерфейса (GitHub Pages)

Публичная демо-версия веб-консоли работает полностью в браузере: API подменяется [MSW](https://mswjs.io/), backend не нужен.

- URL: <https://dalosai.github.io/d/>
- Локально: `pnpm --filter @cryptoarm/web dev:demo`, затем откройте <http://localhost:5173/d/> (логин `admin@example.com` или `operator@example.com`, пароль `DemoPass123!`).
- Сборка как на Pages: `pnpm --filter @cryptoarm/web build:demo`.

Чтобы публикация работала, в настройках репозитория GitHub включите **Pages** с источником **GitHub Actions** (workflow `.github/workflows/pages.yml`).

## Проверки

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm test:integration
pnpm build
bash scripts/smoke.sh http://127.0.0.1:3000
```

Интеграционные тесты ждут Postgres `cryptoarm` / `cryptoarm` и базу `cryptoarm_test` на `localhost:5432`.
