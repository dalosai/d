/**
 * Settings of КриптоАРМ Server (git.digtlab.ru/trusted/cryptoarm/server).
 * Keys come from .env.example plus values the process actually reads
 * (src/config.ts and direct process.env in report, pades, cms, xml-gost, constants).
 * `apply` is the target once config.ts is a ConfigService. Today every key is
 * read once at startup, so a change needs a process restart until that refactor.
 */

import type { SettingApply } from './management';

export const SETTING_GROUPS = [
  'licenses',
  'server',
  'apiAuth',
  'logging',
  'tsp',
  'pfx',
  'pdfReport',
  'reportSign',
  'stamp',
  'reportStamp',
  'docsConvert',
  'organization',
  'qualified',
  'tsl',
  'resources',
] as const;

export type SettingGroupId = (typeof SETTING_GROUPS)[number];

export const SETTING_TYPES = [
  'string',
  'secret',
  'boolean',
  'integer',
  'decimal',
  'enum',
  'url',
  'hexColor',
] as const;

export type SettingType = (typeof SETTING_TYPES)[number];

export type SettingOrigin = 'config.ts' | 'process.env' | 'entrypoint' | 'example-only';

export interface SettingDefinition {
  key: string;
  group: SettingGroupId;
  type: SettingType;
  secret: boolean;
  /** How the server can pick the value up after the management module exists. */
  apply: SettingApply;
  /** Where the server process reads the key. example-only means the sample env documents it and the code does not. */
  origin: SettingOrigin;
  inExample: boolean;
  defaultValue?: string;
  enumValues?: readonly string[];
  minimum?: number;
  maximum?: number;
  description: { ru: string; en: string };
}

export type SettingValidation =
  { ok: true } | { ok: false; code: 'format' | 'range' | 'enum' | 'too_long' };

const HEX = /^#[0-9A-Fa-f]{6}$/;
const MAX_STRING = 8000;

interface Draft {
  key: string;
  group: SettingGroupId;
  type: SettingType;
  apply: SettingApply;
  origin: SettingOrigin;
  inExample: boolean;
  secret?: boolean;
  defaultValue?: string;
  enumValues?: readonly string[];
  minimum?: number;
  maximum?: number;
  description: { ru: string; en: string };
}

function setting(draft: Draft): SettingDefinition {
  return {
    secret: draft.type === 'secret',
    ...draft,
  };
}

const cades = ['CAdES-BES', 'CAdES-T', 'CAdES-X Long Type 1', 'CAdES-A'] as const;
const stampPages = ['first', 'last', 'all'] as const;
const border = ['square', 'rounded'] as const;

export const SERVER_SETTINGS: readonly SettingDefinition[] = [
  setting({
    key: 'CRYPTOPRO_LICENSE',
    group: 'licenses',
    type: 'secret',
    apply: 'entrypoint',
    origin: 'entrypoint',
    inExample: true,
    description: {
      ru: 'Лицензия КриптоПро CSP. Применяется при запуске контейнера сервера',
      en: 'CryptoPro CSP license. Applied when the server container starts',
    },
  }),
  setting({
    key: 'CRYPTOPRO_TSP_LICENSE',
    group: 'licenses',
    type: 'secret',
    apply: 'entrypoint',
    origin: 'entrypoint',
    inExample: true,
    description: {
      ru: 'Лицензия КриптоПро TSP Client. Применяется при запуске контейнера',
      en: 'CryptoPro TSP Client license. Applied when the container starts',
    },
  }),
  setting({
    key: 'CRYPTOPRO_OCSP_LICENSE',
    group: 'licenses',
    type: 'secret',
    apply: 'entrypoint',
    origin: 'entrypoint',
    inExample: true,
    description: {
      ru: 'Лицензия КриптоПро OCSP Client. Применяется при запуске контейнера',
      en: 'CryptoPro OCSP Client license. Applied when the container starts',
    },
  }),
  setting({
    key: 'TRUSTED_LICENSE',
    group: 'licenses',
    type: 'secret',
    apply: 'entrypoint',
    origin: 'entrypoint',
    inExample: true,
    description: {
      ru: 'Лицензия КриптоАРМ Server. Применяется при запуске контейнера',
      en: 'CryptoARM Server license. Applied when the container starts',
    },
  }),
  setting({
    key: 'PORT',
    group: 'server',
    type: 'integer',
    apply: 'restart',
    origin: 'config.ts',
    inExample: true,
    defaultValue: '3037',
    minimum: 1,
    maximum: 65535,
    description: { ru: 'Порт HTTP API', en: 'HTTP API port' },
  }),
  setting({
    key: 'SWAGGER_BASE_PATH',
    group: 'server',
    type: 'string',
    apply: 'restart',
    origin: 'config.ts',
    inExample: true,
    defaultValue: '/docs',
    description: { ru: 'Базовый путь Swagger', en: 'Swagger base path' },
  }),
  setting({
    key: 'JSON_LIMIT',
    group: 'server',
    type: 'string',
    apply: 'restart',
    origin: 'config.ts',
    inExample: true,
    defaultValue: '50mb',
    description: {
      ru: 'Максимальный размер тела JSON-запроса. Действует после перезапуска сервера',
      en: 'Maximum JSON request body size. Takes effect after the server restarts',
    },
  }),
  setting({
    key: 'AUTH_MODE',
    group: 'apiAuth',
    type: 'enum',
    apply: 'hot',
    origin: 'config.ts',
    inExample: true,
    defaultValue: 'none',
    enumValues: ['none', 'apikey'],
    description: {
      ru: 'Способ проверки вызовов API: без авторизации или по ключу. Применяется без перезапуска',
      en: 'How API calls are authenticated: none or API key. Applied without a restart',
    },
  }),
  setting({
    key: 'API_KEYS',
    group: 'apiAuth',
    type: 'secret',
    apply: 'hot',
    origin: 'config.ts',
    inExample: true,
    description: {
      ru: 'API-ключи через запятую. Имеют смысл при AUTH_MODE=apikey',
      en: 'Comma-separated API keys. Used when AUTH_MODE=apikey',
    },
  }),
  setting({
    key: 'LOG_LEVEL',
    group: 'logging',
    type: 'string',
    apply: 'hot',
    origin: 'config.ts',
    inExample: true,
    defaultValue: 'debug,log,warn,error',
    description: {
      ru: 'Уровни журналирования через запятую',
      en: 'Comma-separated log levels',
    },
  }),
  setting({
    key: 'TSP_SERVICE_ADDRESS',
    group: 'tsp',
    type: 'url',
    apply: 'hot',
    origin: 'process.env',
    inExample: true,
    defaultValue: 'http://qs.cryptopro.ru/tsp/tsp.srf',
    description: {
      ru: 'Адрес службы меток времени (TSP) для подписей',
      en: 'Timestamp service (TSP) URL used for signatures',
    },
  }),
  setting({
    key: 'CRYPTO_TSP_RETRY_ATTEMPTS',
    group: 'tsp',
    type: 'integer',
    apply: 'hot',
    origin: 'config.ts',
    inExample: true,
    defaultValue: '3',
    minimum: 1,
    maximum: 10,
    description: {
      ru: 'Попытки enhance при временной ошибке TSP, включая первую',
      en: 'Enhance attempts on a transient TSP error, including the first',
    },
  }),
  setting({
    key: 'CRYPTO_TSP_RETRY_DELAY_MS',
    group: 'tsp',
    type: 'integer',
    apply: 'hot',
    origin: 'config.ts',
    inExample: true,
    defaultValue: '1000',
    minimum: 0,
    maximum: 30000,
    description: {
      ru: 'Пауза перед повтором запроса к TSP, миллисекунды (до 30000)',
      en: 'Delay before retrying the TSP, milliseconds (up to 30000)',
    },
  }),
  setting({
    key: 'CRYPTOPRO_TSPUTIL_PATH',
    group: 'tsp',
    type: 'string',
    apply: 'hot',
    origin: 'process.env',
    inExample: false,
    description: {
      ru: 'Путь к утилите tsputil для подписи XML по ГОСТ',
      en: 'Path to the tsputil utility for GOST XML signing',
    },
  }),
  setting({
    key: 'CRYPTOPRO_PFX_INSTALL_MODE',
    group: 'pfx',
    type: 'enum',
    apply: 'restart',
    origin: 'example-only',
    inExample: true,
    defaultValue: 'certmgr',
    enumValues: ['certmgr', 'importPkcs12'],
    description: {
      ru: 'Способ установки PFX: certmgr или importPkcs12. Пока не используется сервером',
      en: 'How to install a PFX: certmgr or importPkcs12. Not used by the server yet',
    },
  }),
  setting({
    key: 'CRYPTOPRO_PFX_INSTALL_CHAIN',
    group: 'pfx',
    type: 'boolean',
    apply: 'hot',
    origin: 'config.ts',
    inExample: false,
    defaultValue: 'false',
    description: {
      ru: 'Устанавливать цепочку удостоверяющих центров из PFX-файла',
      en: 'Install the certification authority chain from the PFX file',
    },
  }),
  setting({
    key: 'CRYPTOPRO_PFX_CACHE_SIZE',
    group: 'pfx',
    type: 'integer',
    apply: 'restart',
    origin: 'config.ts',
    inExample: true,
    defaultValue: '16',
    minimum: 0,
    maximum: 100000,
    description: {
      ru: 'Сколько PFX-контейнеров держать в памяти (0 — ставить на каждый запрос и удалять). После изменения нужен перезапуск',
      en: 'How many PFX containers to keep in memory (0 installs and removes on every request). Requires a restart',
    },
  }),
  setting({
    key: 'CRYPTOPRO_CERTMGR_PATH',
    group: 'pfx',
    type: 'string',
    apply: 'hot',
    origin: 'config.ts',
    inExample: true,
    description: {
      ru: 'Путь к утилите certmgr, если КриптоПро CSP установлен не в стандартный каталог',
      en: 'Path to certmgr when CryptoPro CSP is not in the default install location',
    },
  }),
  setting({
    key: 'REPORT_TITLE',
    group: 'pdfReport',
    type: 'string',
    apply: 'hot',
    origin: 'process.env',
    inExample: true,
    defaultValue: 'Отчет о проверке электронной подписи',
    description: { ru: 'Заголовок PDF-отчёта', en: 'PDF report title' },
  }),
  setting({
    key: 'DATA_STAMP_TITLE',
    group: 'pdfReport',
    type: 'string',
    apply: 'hot',
    origin: 'process.env',
    inExample: true,
    defaultValue: 'Документ подписан электронной подписью',
    description: { ru: 'Заголовок визуального штампа', en: 'Visual stamp title' },
  }),
  setting({
    key: 'REPORT_INFO_MESSAGE',
    group: 'pdfReport',
    type: 'string',
    apply: 'hot',
    origin: 'process.env',
    inExample: true,
    defaultValue:
      '{align:left}© {COMPANY_NAME} || {align:right}Страница {pageNumber} из {totalPages}\n{WEBSITE_URL}',
    description: {
      ru: 'Колонтитул отчёта. Подстановки {VARIABLE} и директивы {align:}',
      en: 'Report footer. Supports {VARIABLE} and {align:} directives',
    },
  }),
  setting({
    key: 'ADD_VISUAL_STAMP',
    group: 'pdfReport',
    type: 'boolean',
    apply: 'hot',
    origin: 'config.ts',
    inExample: true,
    defaultValue: 'true',
    description: {
      ru: 'Добавлять визуальный штамп в отчёт о проверке',
      en: 'Add a visual stamp to the verification report',
    },
  }),
  setting({
    key: 'SIGN_REPORTS',
    group: 'reportSign',
    type: 'boolean',
    apply: 'hot',
    origin: 'config.ts',
    inExample: true,
    defaultValue: 'false',
    description: { ru: 'Подписывать PDF-отчёт о проверке', en: 'Sign the verification PDF report' },
  }),
  setting({
    key: 'REPORT_SIGN_CADES_STANDARD',
    group: 'reportSign',
    type: 'enum',
    apply: 'hot',
    origin: 'config.ts',
    inExample: true,
    defaultValue: 'CAdES-BES',
    enumValues: cades,
    description: {
      ru: 'Формат электронной подписи отчёта, если включена подпись PDF-отчётов',
      en: 'Signature format for the report when PDF report signing is enabled',
    },
  }),
  setting({
    key: 'REPORT_SIGN_CERT_PATH',
    group: 'reportSign',
    type: 'string',
    apply: 'hot',
    origin: 'config.ts',
    inExample: true,
    defaultValue: './certs/cryptoarm.server.test.cer',
    description: {
      ru: 'Путь к сертификату, которым подписывается отчёт',
      en: 'Certificate path used to sign reports',
    },
  }),
  setting({
    key: 'REPORT_SIGN_CERT_PASSWORD',
    group: 'reportSign',
    type: 'secret',
    apply: 'hot',
    origin: 'config.ts',
    inExample: true,
    description: {
      ru: 'Пароль контейнера сертификата подписи отчёта',
      en: 'Password of the report-signing certificate container',
    },
  }),
  setting({
    key: 'REPORT_SIGN_REASON',
    group: 'reportSign',
    type: 'string',
    apply: 'hot',
    origin: 'example-only',
    inExample: true,
    defaultValue: 'Подписание отчета о проверке электронной подписи',
    description: {
      ru: 'Причина подписи, указываемая в подписанном отчёте. Пока не используется сервером',
      en: 'Signing reason shown on a signed report. Not used by the server yet',
    },
  }),
  setting({
    key: 'REPORT_SIGN_LOCATION',
    group: 'reportSign',
    type: 'string',
    apply: 'hot',
    origin: 'example-only',
    inExample: true,
    defaultValue: 'CryptoARM Server',
    description: {
      ru: 'Место подписания в метаданных отчёта. Пока не используется сервером',
      en: 'Signing location in report metadata. Not used by the server yet',
    },
  }),
  setting({
    key: 'REPORT_SIGN_CONTACT_INFO',
    group: 'reportSign',
    type: 'string',
    apply: 'hot',
    origin: 'example-only',
    inExample: true,
    defaultValue: 'support@cryptoarm.ru',
    description: {
      ru: 'Контактные данные подписанта в отчёте. Пока не используются сервером',
      en: 'Signer contact details in the report. Not used by the server yet',
    },
  }),
  setting({
    key: 'STAMP_COLOR',
    group: 'stamp',
    type: 'hexColor',
    apply: 'hot',
    origin: 'config.ts',
    inExample: true,
    defaultValue: '#4c40d2',
    description: { ru: 'Цвет рамки и текста штампа', en: 'Stamp border and text color' },
  }),
  setting({
    key: 'STAMP_BACKGROUND_COLOR',
    group: 'stamp',
    type: 'hexColor',
    apply: 'hot',
    origin: 'config.ts',
    inExample: true,
    description: {
      ru: 'Фон штампа. Пусто — прозрачный',
      en: 'Stamp background. Empty means transparent',
    },
  }),
  setting({
    key: 'STAMP_BORDER',
    group: 'stamp',
    type: 'boolean',
    apply: 'hot',
    origin: 'config.ts',
    inExample: true,
    defaultValue: 'true',
    description: { ru: 'Рисовать рамку штампа', en: 'Draw the stamp border' },
  }),
  setting({
    key: 'STAMP_BORDER_STYLE',
    group: 'stamp',
    type: 'enum',
    apply: 'hot',
    origin: 'config.ts',
    inExample: true,
    defaultValue: 'rounded',
    enumValues: border,
    description: { ru: 'Форма рамки: square или rounded', en: 'Border shape: square or rounded' },
  }),
  setting({
    key: 'STAMP_DESCRIPTION',
    group: 'stamp',
    type: 'string',
    apply: 'hot',
    origin: 'config.ts',
    inExample: true,
    description: {
      ru: 'Дополнительная строка на штампе. Пусто — не показывать',
      en: 'Extra stamp line. Empty hides it',
    },
  }),
  setting({
    key: 'STAMP_MARGIN',
    group: 'stamp',
    type: 'integer',
    apply: 'hot',
    origin: 'config.ts',
    inExample: true,
    defaultValue: '20',
    minimum: 0,
    maximum: 500,
    description: {
      ru: 'Отступ штампа от края страницы, пиксели. Если не задано, используется 20',
      en: 'Stamp margin from the page edge, in pixels. Defaults to 20 when unset',
    },
  }),
  setting({
    key: 'STAMP_SCALE',
    group: 'stamp',
    type: 'decimal',
    apply: 'hot',
    origin: 'config.ts',
    inExample: true,
    defaultValue: '0.7',
    minimum: 0.4,
    maximum: 1,
    description: {
      ru: 'Масштаб штампа (от 0.4 до 1)',
      en: 'Stamp scale (from 0.4 to 1)',
    },
  }),
  setting({
    key: 'STAMP_PAGES',
    group: 'stamp',
    type: 'enum',
    apply: 'hot',
    origin: 'config.ts',
    inExample: true,
    enumValues: stampPages,
    description: {
      ru: 'На каких страницах ставить штамп. По умолчанию — последняя при подписании PDF и все при штампе данных',
      en: 'Which pages get the stamp. Defaults to the last page for PDF signing and all pages for data stamps',
    },
  }),
  setting({
    key: 'MAX_STAMP_IMAGE_WIDTH',
    group: 'stamp',
    type: 'integer',
    apply: 'hot',
    origin: 'process.env',
    inExample: false,
    defaultValue: '780',
    minimum: 1,
    maximum: 4000,
    description: {
      ru: 'Максимальная ширина изображения штампа, пиксели',
      en: 'Maximum stamp image width, in pixels',
    },
  }),
  setting({
    key: 'REPORT_STAMP_MARGIN',
    group: 'reportStamp',
    type: 'integer',
    apply: 'hot',
    origin: 'config.ts',
    inExample: true,
    defaultValue: '80',
    minimum: 0,
    maximum: 500,
    description: {
      ru: 'Отступ штампа в отчёте о проверке, пиксели. Если не задано, используется 80',
      en: 'Stamp margin on the verification report, in pixels. Defaults to 80 when unset',
    },
  }),
  setting({
    key: 'REPORT_STAMP_SCALE',
    group: 'reportStamp',
    type: 'decimal',
    apply: 'hot',
    origin: 'config.ts',
    inExample: true,
    defaultValue: '0.8',
    minimum: 0.4,
    maximum: 1,
    description: {
      ru: 'Масштаб штампа в отчёте о проверке. Если не задано, используется 0.8',
      en: 'Stamp scale on the verification report. Defaults to 0.8 when unset',
    },
  }),
  setting({
    key: 'REPORT_STAMP_COLOR',
    group: 'reportStamp',
    type: 'hexColor',
    apply: 'hot',
    origin: 'config.ts',
    inExample: true,
    description: {
      ru: 'Цвет штампа в отчёте. Если не задан, берётся цвет основного штампа',
      en: 'Report stamp color. Uses the main stamp color when unset',
    },
  }),
  setting({
    key: 'REPORT_STAMP_BACKGROUND_COLOR',
    group: 'reportStamp',
    type: 'hexColor',
    apply: 'hot',
    origin: 'config.ts',
    inExample: true,
    description: {
      ru: 'Фон штампа в отчёте. Если не задан, как у основного штампа',
      en: 'Report stamp background. Uses the main stamp background when unset',
    },
  }),
  setting({
    key: 'REPORT_STAMP_BORDER',
    group: 'reportStamp',
    type: 'boolean',
    apply: 'hot',
    origin: 'config.ts',
    inExample: true,
    description: {
      ru: 'Рисовать рамку штампа в отчёте. Если не задано, как у основного штампа',
      en: 'Draw a border on the report stamp. Uses the main stamp setting when unset',
    },
  }),
  setting({
    key: 'REPORT_STAMP_BORDER_STYLE',
    group: 'reportStamp',
    type: 'enum',
    apply: 'hot',
    origin: 'config.ts',
    inExample: true,
    enumValues: border,
    description: {
      ru: 'Форма рамки штампа в отчёте. Если не задано, как у основного штампа',
      en: 'Report stamp border shape. Uses the main stamp setting when unset',
    },
  }),
  setting({
    key: 'REPORT_STAMP_DESCRIPTION',
    group: 'reportStamp',
    type: 'string',
    apply: 'hot',
    origin: 'config.ts',
    inExample: true,
    description: {
      ru: 'Дополнительный текст на штампе отчёта. Если не задан, как у основного штампа',
      en: 'Extra text on the report stamp. Uses the main stamp text when unset',
    },
  }),
  setting({
    key: 'REPORT_STAMP_PAGES',
    group: 'reportStamp',
    type: 'enum',
    apply: 'hot',
    origin: 'config.ts',
    inExample: true,
    defaultValue: 'last',
    enumValues: stampPages,
    description: { ru: 'Страницы штампа в отчёте', en: 'Pages of the report stamp' },
  }),
  setting({
    key: 'REPORT_STAMP_LOGO',
    group: 'reportStamp',
    type: 'string',
    apply: 'hot',
    origin: 'config.ts',
    inExample: true,
    description: {
      ru: 'Логотип штампа отчёта: base64, data URL или путь к файлу на сервере',
      en: 'Report stamp logo: base64, a data URL, or a path on the server',
    },
  }),
  setting({
    key: 'DOCS_CONVERT_BASE_URL',
    group: 'docsConvert',
    type: 'url',
    apply: 'hot',
    origin: 'config.ts',
    inExample: true,
    description: {
      ru: 'Базовый URL конвертации в PDF. Пусто — конвертация выключена',
      en: 'Document-to-PDF base URL. Empty disables conversion',
    },
  }),
  setting({
    key: 'DOCS_CONVERT_SERVICE_TYPE',
    group: 'docsConvert',
    type: 'enum',
    apply: 'hot',
    origin: 'config.ts',
    inExample: true,
    defaultValue: 'unoconv-server',
    enumValues: ['unoconv-server', 'gotenberg'],
    description: {
      ru: 'Тип сервиса конвертации',
      en: 'Conversion service type',
    },
  }),
  setting({
    key: 'PADES_CONTENT_LENGTH',
    group: 'docsConvert',
    type: 'integer',
    apply: 'hot',
    origin: 'process.env',
    inExample: false,
    defaultValue: '40000',
    minimum: 1024,
    maximum: 2000000,
    description: {
      ru: 'Резерв размера поля подписи PAdES, байты',
      en: 'Reserved size for the PAdES signature field, in bytes',
    },
  }),
  setting({
    key: 'COMPANY_NAME',
    group: 'organization',
    type: 'string',
    apply: 'hot',
    origin: 'process.env',
    inExample: true,
    defaultValue: 'ООО Цифровые технологии',
    description: {
      ru: 'Название организации в отчётах и колонтитулах',
      en: 'Organization name in reports and footers',
    },
  }),
  setting({
    key: 'WEBSITE_URL',
    group: 'organization',
    type: 'string',
    apply: 'hot',
    origin: 'process.env',
    inExample: true,
    defaultValue: 'www.cryptoarm.ru',
    description: { ru: 'Сайт в колонтитуле отчёта', en: 'Website printed in the report footer' },
  }),
  setting({
    key: 'QUALIFIED_CERT_CHECK',
    group: 'qualified',
    type: 'boolean',
    apply: 'hot',
    origin: 'config.ts',
    inExample: true,
    defaultValue: 'false',
    description: {
      ru: 'При проверке сертификата запрашивать сведения об аккредитации УЦ по списку TSL. На общий итог проверки не влияет',
      en: 'When verifying a certificate, include CA accreditation from the TSL list. Does not change the overall pass/fail',
    },
  }),
  setting({
    key: 'CMS_VERIFY_CA_ACCREDITATION',
    group: 'qualified',
    type: 'boolean',
    apply: 'hot',
    origin: 'config.ts',
    inExample: true,
    defaultValue: 'false',
    description: {
      ru: 'Учитывать аккредитацию УЦ из TSL при проверке CMS и при итоге проверки сертификата',
      en: 'Include TSL CA accreditation when verifying CMS and in the certificate verification result',
    },
  }),
  setting({
    key: 'USE_TIMESTAMP_FOR_CERT_VALIDITY',
    group: 'qualified',
    type: 'boolean',
    apply: 'hot',
    origin: 'config.ts',
    inExample: true,
    defaultValue: 'true',
    description: {
      ru: 'Для CAdES-T проверять срок сертификата на момент доверенной метки TSP',
      en: 'For CAdES-T, check certificate validity at the trusted TSP time',
    },
  }),
  setting({
    key: 'TSL_URL',
    group: 'tsl',
    type: 'url',
    apply: 'hot',
    origin: 'config.ts',
    inExample: true,
    defaultValue: 'https://e-trust.gosuslugi.ru/app/scc/portal/api/v1/portal/ca/getxml',
    description: {
      ru: 'XML списка аккредитованных УЦ (TSL)',
      en: 'Accredited CA trust-service list (TSL) XML',
    },
  }),
  setting({
    key: 'TSL_CACHE_TTL',
    group: 'tsl',
    type: 'integer',
    apply: 'hot',
    origin: 'config.ts',
    inExample: true,
    defaultValue: '86400',
    minimum: 60,
    maximum: 2592000,
    description: {
      ru: 'TTL кэша TSL, секунды. Тот же период у фонового автообновления',
      en: 'TSL cache TTL, seconds. The background refresh uses the same period',
    },
  }),
  setting({
    key: 'TSL_AUTO_UPDATE_ENABLED',
    group: 'tsl',
    type: 'boolean',
    apply: 'restart',
    origin: 'config.ts',
    inExample: true,
    defaultValue: 'false',
    description: {
      ru: 'Фоновое обновление списка доверенных удостоверяющих центров. Включается после перезапуска сервера',
      en: 'Background refresh of trusted certification authorities. Enabled after the server restarts',
    },
  }),
  setting({
    key: 'TSL_CRL_HISTORY_ENABLED',
    group: 'tsl',
    type: 'boolean',
    apply: 'restart',
    origin: 'config.ts',
    inExample: true,
    defaultValue: 'false',
    description: {
      ru: 'Вести историю отозванных сертификатов (CRL) и отдавать её через API. Включается после перезапуска',
      en: 'Keep CRL history and expose it via the API. Enabled after the server restarts',
    },
  }),
  setting({
    key: 'FONT_PATH',
    group: 'resources',
    type: 'string',
    apply: 'restart',
    origin: 'process.env',
    inExample: false,
    defaultValue: './resources/fonts/Roboto-Light.ttf',
    description: {
      ru: 'Файл шрифта для PDF-отчётов. Меняется после перезапуска сервера',
      en: 'Font file for PDF reports. Takes effect after the server restarts',
    },
  }),
  setting({
    key: 'FONT_FAMILY',
    group: 'resources',
    type: 'string',
    apply: 'restart',
    origin: 'process.env',
    inExample: false,
    defaultValue: 'Roboto Light',
    description: {
      ru: 'Имя шрифта в отчётах. Меняется после перезапуска сервера',
      en: 'Font family name in reports. Takes effect after the server restarts',
    },
  }),
  setting({
    key: 'VALID_IMG_PATH',
    group: 'resources',
    type: 'string',
    apply: 'restart',
    origin: 'process.env',
    inExample: false,
    defaultValue: './resources/icons/valid.png',
    description: { ru: 'Иконка действительной подписи', en: 'Valid-signature icon' },
  }),
  setting({
    key: 'INVALID_IMG_PATH',
    group: 'resources',
    type: 'string',
    apply: 'restart',
    origin: 'process.env',
    inExample: false,
    defaultValue: './resources/icons/invalid.png',
    description: { ru: 'Иконка недействительной подписи', en: 'Invalid-signature icon' },
  }),
];

const byKey = new Map(SERVER_SETTINGS.map((item) => [item.key, item]));

export function getSetting(key: string): SettingDefinition | undefined {
  return byKey.get(key);
}

export function maskSecret(value: string | null | undefined): string {
  if (!value) {
    return '';
  }
  return '••••••••';
}

export function validateSettingValue(
  definition: SettingDefinition,
  raw: string,
): SettingValidation {
  const value = raw.trim();
  if (value.length === 0) {
    return { ok: true };
  }
  if (value.length > MAX_STRING) {
    return { ok: false, code: 'too_long' };
  }

  switch (definition.type) {
    case 'string':
    case 'secret':
      return { ok: true };
    case 'boolean':
      return value === 'true' || value === 'false' ? { ok: true } : { ok: false, code: 'format' };
    case 'integer': {
      if (!/^-?\d+$/.test(value)) {
        return { ok: false, code: 'format' };
      }
      return inRange(definition, Number(value));
    }
    case 'decimal': {
      if (!/^-?\d+(\.\d+)?$/.test(value)) {
        return { ok: false, code: 'format' };
      }
      return inRange(definition, Number(value));
    }
    case 'enum':
      return definition.enumValues?.includes(value) ? { ok: true } : { ok: false, code: 'enum' };
    case 'url':
      try {
        const url = new URL(value);
        return url.protocol === 'http:' || url.protocol === 'https:'
          ? { ok: true }
          : { ok: false, code: 'format' };
      } catch {
        return { ok: false, code: 'format' };
      }
    case 'hexColor':
      return HEX.test(value) ? { ok: true } : { ok: false, code: 'format' };
    default:
      return { ok: false, code: 'format' };
  }
}

function inRange(definition: SettingDefinition, value: number): SettingValidation {
  if (definition.minimum !== undefined && value < definition.minimum) {
    return { ok: false, code: 'range' };
  }
  if (definition.maximum !== undefined && value > definition.maximum) {
    return { ok: false, code: 'range' };
  }
  return { ok: true };
}
