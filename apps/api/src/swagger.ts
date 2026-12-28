import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

const SWAGGER_DESCRIPTION = [
  'REST API панели управления одной установкой КриптоАРМ Server.',
  '',
  'Консоль закрывает три области: настройки сервера, сертификаты и журнал аудита. ' +
    'Данные хранятся в PostgreSQL; изменения настроек и операции с сертификатами фиксируются в журнале.',
  '',
  '**Два контура авторизации:**',
  '',
  '1. **Пользовательский JWT (схема `bearer`)** — вход по email/паролю или OIDC, refresh-cookie. ' +
    'Используется веб-интерфейсом для `/api/auth/*`, `/api/users/*`, `/api/settings/*`, ' +
    '`/api/certificates/*`, `/api/audit-events/*`.',
  '2. **`MANAGEMENT_TOKEN` (схема `management-token`)** — статический Bearer-токен для интеграции ' +
    'КриптоАРМ Server с консолью: `/api/management/config`, `/api/management/events`.',
  '',
  'Публичные маршруты: `GET /health`, `POST /api/auth/login`, `GET /api/auth/providers`, OIDC start/callback.',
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
