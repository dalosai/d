/**
 * Settings of КриптоАРМ Server 1.5.1 (git.digtlab.ru/trusted/cryptoarm/server).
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
  /** Where v1.5.1 reads the key. example-only means the sample env documents it and the code does not. */
  origin: SettingOrigin;
  inExample: boolean;
  defaultValue?: string;
  enumValues?: readonly string[];
  minimum?: number;
  maximum?: number;
  description: { ru: string; en: string };
}

export type SettingValidation =
  | { ok: true }
  | { ok: false; code: 'format' | 'range' | 'enum' | 'too_long' };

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
      ru: 'Лицензия КриптоПро CSP. CMD контейнера вызывает setup_license до старта Node',
      en: 'CryptoPro CSP license. The container CMD runs setup_license before Node starts',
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
      ru: 'Лицензия КриптоПро TSP Client. Ставится entrypoint-скриптом, Node её не читает',
      en: 'CryptoPro TSP Client license. Applied by the entrypoint, not read by Node',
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
      ru: 'Лицензия КриптоПро OCSP Client. Ставится entrypoint-скриптом, Node её не читает',
      en: 'CryptoPro OCSP Client license. Applied by the entrypoint, not read by Node',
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
      ru: 'Лицензия КриптоАРМ Server. CMD вызывает /trusted/scripts/setup_license',
      en: 'CryptoARM Server license. The CMD calls /trusted/scripts/setup_license',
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
      ru: 'Лимит тела JSON (express.json). Меняется только при старте процесса',
      en: 'JSON body limit passed to express.json. Applied only at process start',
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
      ru: 'Авторизация API сервера: none или apikey. Гарды уже проверяют значение на каждый запрос',
      en: 'Server API auth: none or apikey. Guards already check it per request',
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
      ru: 'Уровни лога Nest через запятую',
      en: 'Comma-separated Nest log levels',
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
      ru: 'Адрес TSP. Сейчас читается в cms, pades и xml-gost при загрузке модуля',
      en: 'TSP URL. cms, pades and xml-gost currently read it at module load',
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
      ru: 'Пауза перед первым повтором TSP, мс. В коде потолок 30000',
      en: 'Delay before the first TSP retry, ms. The code caps it at 30000',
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
      ru: 'Путь к tsputil для XML ГОСТ. Читается в функции, в .env.example нет',
      en: 'Path to tsputil for GOST XML. Read inside a function, absent from .env.example',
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
      ru: 'Есть в .env.example (certmgr или importPkcs12). Код v1.5.1 это значение не читает',
      en: 'Documented as certmgr or importPkcs12. Server v1.5.1 does not read it',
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
      ru: 'Ставить цепочку УЦ из PFX. В .env.example нет, читается в cert-store.helper',
      en: 'Install the CA chain from a PFX. Not in .env.example, read by cert-store.helper',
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
      ru: 'LRU установленных PFX в uMy. 0 — ставить и удалять на каждый запрос. Размер кэша живёт в процессе',
      en: 'LRU of PFX containers in uMy. 0 installs and removes per request. The cache lives in the process',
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
      ru: 'Путь к certmgr, если CSP стоит не в /opt/cprocsp/bin/amd64',
      en: 'certmgr path when CSP is not in /opt/cprocsp/bin/amd64',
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
      ru: 'Формат подписи отчёта при SIGN_REPORTS=true',
      en: 'Report signature format when SIGN_REPORTS=true',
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
      ru: 'Есть в .env.example. Код v1.5.1 поле reason из этой переменной не читает',
      en: 'Present in .env.example. Server v1.5.1 does not read it',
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
      ru: 'Есть в .env.example. Код v1.5.1 это значение не читает',
      en: 'Present in .env.example. Server v1.5.1 does not read it',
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
      ru: 'Есть в .env.example. Код v1.5.1 это значение не читает',
      en: 'Present in .env.example. Server v1.5.1 does not read it',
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
      ru: 'Отступ штампа, px. Если переменная не задана, код подставляет 20; образец .env.example содержит 80',
      en: 'Stamp margin, px. Unset falls back to 20 in code; the sample .env.example sets 80',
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
      ru: 'Масштаб штампа. Код дополнительно ограничивает его диапазоном 0.4–1',
      en: 'Stamp scale. The code also clamps it to 0.4–1',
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
      ru: 'Страницы штампа. Пусто: /pades/sign* — last, dataStamp — all',
      en: 'Stamp pages. Empty means last for /pades/sign* and all for dataStamp',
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
      ru: 'Ширина картинки штампа, px. Читается в constants.ts, в .env.example нет',
      en: 'Stamp image width, px. Read in constants.ts, absent from .env.example',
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
      ru: 'Отступ штампа только для отчёта. Пустое значение в коде заменяется на 80',
      en: 'Verification-report stamp margin. An empty value falls back to 80',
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
      ru: 'Масштаб штампа отчёта. Пустое значение в коде заменяется на 0.8',
      en: 'Verification-report stamp scale. An empty value falls back to 0.8',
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
      ru: 'Цвет штампа отчёта. Пусто — STAMP_COLOR',
      en: 'Report stamp color. Empty falls back to STAMP_COLOR',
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
      ru: 'Фон штампа отчёта. Пусто — STAMP_BACKGROUND_COLOR',
      en: 'Report stamp background. Empty falls back to STAMP_BACKGROUND_COLOR',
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
      ru: 'Рамка штампа отчёта. Пусто — STAMP_BORDER',
      en: 'Report stamp border. Empty falls back to STAMP_BORDER',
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
      ru: 'Форма рамки штампа отчёта. Пусто — STAMP_BORDER_STYLE',
      en: 'Report border style. Empty falls back to STAMP_BORDER_STYLE',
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
      ru: 'Текст штампа только для отчёта. Пусто — STAMP_DESCRIPTION',
      en: 'Report-only stamp text. Empty falls back to STAMP_DESCRIPTION',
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
      ru: 'Запас /Contents для PAdES, байт. Читается в pades.service, в .env.example нет',
      en: 'PAdES /Contents reserve, bytes. Read in pades.service, absent from .env.example',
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
      ru: 'Название организации. report.service подставляет значение по умолчанию в process.env при загрузке',
      en: 'Organization name. report.service writes the default into process.env at load',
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
      ru: 'Запрашивать аккредитацию УЦ по TSL в /cert/verify. На общий итог проверки не влияет',
      en: 'Ask TSL accreditation in /cert/verify. Does not change the overall pass/fail',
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
      ru: 'Учитывать TSL в isValid для /cms/verify и в verificationPassed для /cert/verify',
      en: 'Include TSL in /cms/verify isValid and /cert/verify verificationPassed',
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
      ru: 'Фоновое обновление PEM-бандла УЦ. Включается в main.ts при старте процесса',
      en: 'Background refresh of the CA PEM bundle. main.ts starts it when the process boots',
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
      ru: 'История CRL и контроллер /crl. Nest подключает контроллер при старте модуля',
      en: 'CRL history and the /crl controller. Nest registers that controller at module init',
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
      ru: 'Шрифт отчёта. Файл читается при загрузке report.service',
      en: 'Report font. report.service reads the file at import time',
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
      ru: 'Имя семейства шрифта, регистрируется при загрузке модуля',
      en: 'Font family name, registered when the module loads',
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
