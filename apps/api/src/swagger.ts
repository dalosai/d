import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

const SWAGGER_DESCRIPTION = [
  'REST API веб-консоли (control plane) для одной установки КриптоАРМ Server.',
  '',
  'PostgreSQL хранит пользователей консоли, значения настроек сервера (секреты шифруются в покое), ' +
    'метаданные сертификатов и неизменяемый журнал аудита с цепочкой хешей. ' +
    'Сводка для экрана обзора — `GET /api/stats`.',
  '',
  'Настройки: каталог, чтение с маской, запись, история; для КриптоАРМ Server — long-poll ' +
    '`GET /api/management/config?since=` и приём событий `POST /api/management/events`.',
  'Сертификаты: список, карточка, синхронизация с сервером, импорт, экспорт, удаление, отзыв ' +
    '(через `ServerManagement`, если заданы `CRYPTOARM_SERVER_URL` и `MANAGEMENT_TOKEN`).',
  '',
  '**Два контура авторизации:**',
  '',
  '1. **Пользовательский JWT (схема `bearer`)** — email/пароль или КриптоАРМ ID (OIDC), refresh-cookie. ' +
    'Роли `ADMIN` и `OPERATOR`; проверки по правам из `@cryptoarm/contracts`.',
  '2. **`MANAGEMENT_TOKEN` (схема `management-token`)** — общий Bearer для процесса КриптоАРМ Server.',
  '',
  'Документация UI: `/api/docs`. Публично: `GET /health`, `POST /api/auth/login`, ' +
    '`GET /api/auth/providers`, OIDC start/callback.',
].join('\n');

const SWAGGER_CUSTOM_CSS = `
.swagger-ui .topbar .download-url-wrapper { display: none; }
.swagger-ui .topbar { background-color: #1D1B1A; border-bottom: 3px solid #CC4533; }
.swagger-ui .topbar a { color: #f5f5f4; }
.swagger-ui .topbar a:hover { color: #CC4533; }
.swagger-ui .topbar .link span { color: #f5f5f4; }
.swagger-ui .btn.authorize { border-color: #CC4533; color: #CC4533; }
.swagger-ui .btn.authorize svg { fill: #CC4533; }
`;

function readApiVersion(): string {
  try {
    const raw = readFileSync(join(__dirname, '..', 'package.json'), 'utf-8');
    const pkg = JSON.parse(raw) as { version?: string };
    const version = pkg.version?.trim();
    return version && version !== '0.0.0' ? version : '1.0.0';
  } catch {
    return '1.0.0';
  }
}

export function buildSwaggerDocument(app: INestApplication) {
  const config = new DocumentBuilder()
    .setTitle('КриптоАРМ Server — API панели управления')
    .setDescription(SWAGGER_DESCRIPTION)
    .setVersion(readApiVersion())
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description:
          'Access token из `POST /api/auth/login` или refresh. Заголовок: `Authorization: Bearer <token>`.',
      },
      'bearer',
    )
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'token',
        description:
          'Общий секрет `MANAGEMENT_TOKEN` (тот же, что на стороне КриптоАРМ Server). ' +
          'Заголовок: `Authorization: Bearer <MANAGEMENT_TOKEN>`.',
      },
      'management-token',
    )
    .addTag('Health', 'Состояние API и базы данных')
    .addTag('Auth', 'Вход, сессия и OIDC')
    .addTag('Overview', 'Сводка для экрана «Обзор»')
    .addTag('Users', 'Учётные записи консоли (только ADMIN)')
    .addTag('Settings', 'Каталог и значения настроек сервера')
    .addTag('Certificates', 'Сертификаты в хранилищах КриптоАРМ Server')
    .addTag('Audit', 'Журнал аудита')
    .addTag('Management', 'Контур КриптоАРМ Server (MANAGEMENT_TOKEN)')
    .build();

  return SwaggerModule.createDocument(app, config);
}

export type ConfigureAppOptions = {
  swaggerEnabled?: boolean;
};

export function setupSwagger(app: INestApplication, enabled: boolean): void {
  if (!enabled) {
    return;
  }

  const document = buildSwaggerDocument(app);

  SwaggerModule.setup('docs', app, document, {
    useGlobalPrefix: true,
    // С useGlobalPrefix NestJS собирает итоговые /api/docs-json и /api/docs-yaml.
    jsonDocumentUrl: 'docs-json',
    yamlDocumentUrl: 'docs-yaml',
    customSiteTitle: 'КриптоАРМ Server — Swagger API',
    customCss: SWAGGER_CUSTOM_CSS,
    swaggerOptions: {
      persistAuthorization: true,
      docExpansion: 'list',
      filter: true,
      displayRequestDuration: true,
      tagsSorter: 'alpha',
    },
  });
}
