# Бэклог

Один блок `## [ID]` — одна задача для одного агента. `Depends on: —` значит, что хватает скелета на `main`.

Роль `server-integration` не коммитит в этот репозиторий: результат — план патча под GitLab `trusted/cryptoarm/server` (актуальная ветка/релиз сервера, без фиксации версии в этом репо). Код консоли ходит в mock контракта `ServerManagement` / `AdminManagement`.

Уже в скелете и повторно не делается: каталог `SERVER_SETTINGS`, матрица прав `ROLE_PERMISSIONS`, пустые списки, вход локального администратора, `docker-compose.yml` и `docker-compose.server.yml`.

Параллельно после скелета можно начинать BE-01, BE-08, FE-01, FE-03, SI-01.

## Вне скоупа

Флот серверов. UI подписи и проверки. Почта. Отдельные API-ключи помимо настройки `API_KEYS`. Общая БД с процессом сервера. Перезапуск контейнера через docker.sock.

## [BE-01] Локальная сессия: refresh, выход, смена пароля

Role: backend
Depends on: —

Description:
Скелет выдаёт только access JWT и кладёт его в `sessionStorage`. Нужны refresh с ротацией (хеш в Postgres), выход, смена пароля. Access остаётся в памяти, refresh — в httpOnly cookie.

Acceptance criteria:

- `POST /api/auth/refresh` выдаёт новый access и отзывает предыдущий refresh.
- Повторное использование старого refresh отвечает 401.
- `POST /api/auth/logout` гасит refresh.
- Смена пароля проверяет текущий пароль и пишет событие, когда появится журнал (вызов можно заглушить интерфейсом).
- Пароль не попадает в логи.

## [BE-02] Проверки по правам, а не по имени роли

Role: backend
Depends on: BE-01

Description:
Подключить guard, который требует право из `PERMISSIONS`. Роли `ADMIN` и `OPERATOR` только назначаются пользователю. Новая роль в будущем — строка в `ROLE_PERMISSIONS` и значение enum.

Acceptance criteria:

- Маршруты скелета, которые читают каталог настроек и списки, требуют `settings.read`, `certificates.read` или `journal.read`.
- В контроллерах нет сравнений `role === 'ADMIN'`.
- Оператор получает 403 на действие без права.
- Юнит-тест матрицы из скелета остаётся зелёным.

## [BE-03] Вход через КриптоАРМ ID

Role: backend
Depends on: BE-01

Description:
Authorization code + PKCE S256 по discovery URL. Не собирать пути `/oidc/*` вручную. Проверять подпись id_token по JWKS и `iss`.

Acceptance criteria:

- `GET /api/auth/oidc/start` редиректит на `authorization_endpoint`, если OIDC включён.
- Callback меняет code на токены и отклоняет чужой `iss`.
- Неуспех не создаёт сессию.
- Интеграционный тест подменяет discovery и token endpoint.

## [BE-04] Отображение claim КриптоАРМ ID на роль

Role: backend
Depends on: BE-02, BE-03

Description:
Брать claim `OIDC_ROLE_CLAIM` (по умолчанию `permissions`). Совпадение с `OIDC_ADMIN_VALUES` даёт `ADMIN` и важнее operator. Иначе `OIDC_OPERATOR_VALUES`. Иначе `OIDC_DEFAULT_ROLE`. Иначе отказ. Использовать `resolveOidcRole`.

Acceptance criteria:

- Пользователь с обоими значениями получает `ADMIN`.
- Неизвестное значение без default не входит.
- Первый успешный вход создаёт локального пользователя с `sub` как внешним ключом, повторный обновляет роль.
- Регистр значений не важен.

## [BE-05] Пользователи консоли

Role: backend
Depends on: BE-02

Description:
Список с курсором, назначение роли `ADMIN` или `OPERATOR`, отключение. Право `users.manage`. Оператор этого права не имеет.

Acceptance criteria:

- Оператор получает 403 на список и на смену роли.
- Нельзя снять роль с последнего активного администратора.
- Отключённый пользователь не входит.
- Список не использует номера страниц.

## [BE-06] Настройки в Postgres

Role: backend
Depends on: BE-02

Description:
Хранить желаемые значения по каталогу `SERVER_SETTINGS`. Валидация — `validateSettingValue`. Секреты в ответах маскируются. Пустое тело для секрета не затирает значение. Запись требует `settings.write`, раскрытие — `settings.secrets.reveal`.

Acceptance criteria:

- Оператор читает настройки и видит маску вместо `API_KEYS` и лицензий.
- Оператор не может изменить значение и не может получить секрет.
- Администратор сохраняет валидное значение и получает 400 на чужое.
- У снимка есть монотонная ревизия.

## [BE-07] История изменений настроек

Role: backend
Depends on: BE-06

Description:
Неизменяемая история. Для секрета хранить только факт смены и хеш, не значение.

Acceptance criteria:

- Каждое успешное изменение пишет строку с актором и временем.
- `UPDATE` и `DELETE` по таблице истории не проходят.
- Чтение истории требует `settings.read`, секреты в ней не раскрываются.

## [BE-08] Снимок конфигурации для сервера

Role: backend
Depends on: BE-06

Description:
`GET /api/management/config` и long-poll `?since=` по токену `MANAGEMENT_TOKEN`. В ответе ревизия, значения и списки ключей `restart` и `entrypoint` из каталога. Если `CRYPTOARM_SERVER_URL` пуст, клиент консоли к серверу не ходит.

Acceptance criteria:

- Без токена ответ 401.
- Long-poll возвращает новый снимок после записи настройки.
- В `restartRequired` есть `PORT`, в `entrypointRequired` есть `TRUSTED_LICENSE`.
- Тест не поднимает КриптоАРМ Server.

## [BE-09] Метаданные сертификатов

Role: backend
Depends on: BE-02

Description:
Таблица метаданных (хранилище ROOT, CA или MY, subject, issuer, serial, отпечатки, OID подписи, срок, key usage, признак закрытого ключа). Байты остаются в CSP. Пароль PFX не хранится.

Acceptance criteria:

- Запись создаётся и обновляется из ответа модуля управления.
- Поиск по subject, serial и отпечатку.
- Срок «истекает» считается от `notAfter` (порог 30 дней, потом вынести в настройку).

## [BE-10] Клиент модуля управления и mock

Role: backend
Depends on: BE-09

Description:
Реализовать `ServerManagement` по `CRYPTOARM_SERVER_URL` и `MANAGEMENT_TOKEN`. В тестах — mock. Операции: list, import, export, delete. Хранилища ROOT и MY обязательны для импорта.

Acceptance criteria:

- Юнит-тесты ходят только в mock.
- Клиент шлёт токен и не логирует пароль PFX.
- Пустой `CRYPTOARM_SERVER_URL` даёт понятную ошибку «сервер не настроен», а не запрос на localhost.

## [BE-11] API сертификатов

Role: backend
Depends on: BE-10, BE-13

Description:
Список с курсором и фильтрами, карточка, экспорт, импорт, удаление, отзыв. Импорт корневого и пользовательского сертификата разрешён праву `certificates.import` (оно есть у оператора). Удаление — `certificates.delete`, отзыв — `certificates.revoke`, оба только у admin. Каждый успешный и неуспешный импорт пишет строку журнала в той же операции: актор, хранилище, subject, serial, отпечаток. Импорт без строки журнала не возвращает успех.

Acceptance criteria:

- Оператор импортирует в ROOT и в MY и видит запись в журнале.
- Оператор получает 403 на удаление и на отзыв.
- Экспорт доступен оператору и не содержит закрытый ключ.
- Список бесконечный, без номеров страниц.

## [BE-12] Предупреждение об истечении сертификата

Role: backend
Depends on: BE-09

Description:
Поле статуса `valid`, `expiring`, `expired`, `revoked` на карточке и в списке.

Acceptance criteria:

- Сертификат с `notAfter` внутри 30 дней получает `expiring`.
- Просроченный — `expired`.
- Статус не хранится отдельно от дат, кроме `revoked`.

## [BE-13] Неизменяемый журнал консоли

Role: backend
Depends on: BE-02

Description:
Таблица `audit_events` и триггер запрета `UPDATE`/`DELETE` уже создаются миграцией `20261130120100-audit-events-immutable`. Нужно писать события входа, отказа, выхода и заготовку под импорт сертификата (`certificate.import`, `certificate.import.failed`), а также заполнять цепочку хешей в `prev_hash` и `hash`.

Acceptance criteria:

- Прямой `UPDATE` из SQL по-прежнему падает. Интеграционный тест скелета это уже проверяет, не ломать его.
- Вход и неверный пароль пишут разные действия без пароля в метаданных.
- Список по курсору требует `journal.read`.

## [BE-14] Приём операционных событий сервера

Role: backend
Depends on: BE-13

Description:
`POST /api/management/events` с `MANAGEMENT_TOKEN`. События подписи, проверки, ошибок и применения конфига попадают в тот же журнал и помечаются как серверные.

Acceptance criteria:

- Чужой токен получает 401.
- Событие нельзя изменить после приёма.
- Повторная доставка с тем же id не дублирует строку.

## [BE-15] Фильтры и экспорт журнала

Role: backend
Depends on: BE-13

Description:
Фильтры: действие, актор, тип объекта, интервал. Экспорт CSV требует `journal.export`. Сам экспорт пишется в журнал. У оператора этого права нет.

Acceptance criteria:

- Оператор читает журнал и получает 403 на экспорт.
- Экспорт администратора содержит отфильтрованные строки и создаёт событие `journal.export`.
- Выдача по курсору, без номеров страниц.

## [FE-01] Оболочка и узкий экран

Role: frontend
Depends on: —

Description:
Довести каркас: меню «Сертификаты», «Настройки», «Журнал», выход, тема, язык. На ширине телефона меню не ломает вход и списки.

Acceptance criteria:

- Светлая и тёмная темы сохраняются.
- ru и en переключаются без перезагрузки.
- На 390px видны вход и меню.

## [FE-02] Сессия и кнопка КриптоАРМ ID

Role: frontend
Depends on: FE-01, BE-01, BE-03

Description:
Access в памяти, refresh cookie. Кнопка входа через КриптоАРМ ID ведёт на start, callback завершает вход. Пока OIDC не настроен, кнопка объясняет это.

Acceptance criteria:

- После обновления страницы сессия жива, пока refresh не отозван.
- Выход возвращает на `/login`.
- Ошибка входа показывается на языке интерфейса.

## [FE-03] Общий бесконечный список

Role: frontend
Depends on: FE-01

Description:
Один компонент списка: курсор, поиск, пустое состояние, ошибка, скелет загрузки. Его используют сертификаты и журнал.

Acceptance criteria:

- Смена строки поиска сбрасывает курсор.
- Вторая страница дописывается, а не заменяет первую.
- Номеров страниц нет.

## [FE-04] Экран настроек

Role: frontend
Depends on: FE-03, BE-06, BE-07

Description:
Группы из каталога, бейджи `hot` / `restart` / `entrypoint`, маска секретов. Форма записи только при `settings.write`. Раскрытие секрета только при `settings.secrets.reveal`. История изменений на карточке ключа.

Acceptance criteria:

- Оператор не видит поле записи и не видит секрет.
- Администратор сохраняет `STAMP_COLOR` и видит строку истории.
- Ключ `TRUSTED_LICENSE` помечен как entrypoint.

## [FE-05] Экран сертификатов

Role: frontend
Depends on: FE-03, BE-11, BE-12

Description:
Список, карточка, импорт корневого и пользовательского, экспорт. Кнопки удаления и отзыва только при соответствующих правах. После импорта видна новая строка и ссылка на событие журнала не обязательна, но успех не показывается, если API не подтвердил запись.

Acceptance criteria:

- Оператор импортирует сертификат и скачивает экспорт.
- У оператора нет кнопок удаления и отзыва.
- Просроченный сертификат отмечен.

## [FE-06] Экран журнала

Role: frontend
Depends on: FE-03, BE-15

Description:
Лента с фильтрами и бесконечным скроллом. Кнопка экспорта только у права `journal.export`.

Acceptance criteria:

- Оператор фильтрует по действию `certificate.import` и видит свой импорт.
- У оператора нет экспорта.
- Администратор скачивает CSV.

## [FE-07] Экран пользователей

Role: frontend
Depends on: FE-01, BE-05

Description:
Пункт меню только при `users.manage`. Список, смена роли, отключение.

Acceptance criteria:

- Оператор не видит пункт и по прямому URL получает отказ.
- Администратор меняет роль другого пользователя на `OPERATOR`.

## [QA-01] Интеграционные тесты входа и прав

Role: qa
Depends on: BE-02, BE-04

Description:
Postgres. Локальный admin и operator, плюс OIDC с подменённым discovery.

Acceptance criteria:

- Оператор читает настройки без секретов и получает 403 на запись.
- Claim `system-admin` из фикстуры становится `ADMIN`, неизвестный claim не входит.
- Негативные тесты не зависят от живого id.cryptoarm.ru.

## [QA-02] Настройки и pull-контракт

Role: qa
Depends on: BE-08, BE-07

Description:
Сценарий записи, истории и long-poll без КриптоАРМ Server.

Acceptance criteria:

- Ревизия растёт.
- Секрет не появляется в истории.
- Long-poll с токеном видит новую ревизию.

## [QA-03] Сертификаты на mock модуля

Role: qa
Depends on: BE-11

Description:
Mock `ServerManagement`. Импорт оператора в ROOT и MY, отказ в удалении, строка журнала на каждый импорт.

Acceptance criteria:

- Успешный импорт и строка `certificate.import` появляются в одном тесте.
- Если журнал недоступен, API не отвечает успехом.
- Удаление от имени оператора — 403, mock delete не вызывается.

## [QA-04] Playwright: оба роли

Role: qa
Depends on: FE-04, FE-05, FE-06, FE-07

Description:
Сквозной прогон в Chromium, десктоп и 390px.

Acceptance criteria:

- Администратор меняет несекретную настройку.
- Оператор импортирует сертификат, не видит удаление, секрет и пользователей.
- В журнале оператора есть этот импорт.

## [SI-01] План патча: модуль управления и pull конфигурации

Role: server-integration
Depends on: —

Description:
Документ `docs/patches/si-01-management.md`: какие файлы сервера менять. Включение через `MANAGEMENT_URL` и `MANAGEMENT_TOKEN`. При старте pull с консоли, дальше long-poll. Окружение — запас, если консоль недоступна. Сеть в общем compose уже задана: консоль — `http://api:3000`, сервер — `http://cryptoarm.server:3037`.

Acceptance criteria:

- План перечисляет конкретные файлы (`src/config.ts`, `src/main.ts`, новый модуль).
- Описан отказ в работе, если токен неверен.
- Патч не применяется в GitLab из этого репозитория.

## [SI-02] План патча: ConfigService вместо констант

Role: server-integration
Depends on: SI-01

Description:
Заменить экспорт констант и чтение `process.env` на загрузке модуля на геттеры. Ключи `hot` из каталога читаются на каждом использовании. `restart` и `entrypoint` не притворяются применёнными.

Acceptance criteria:

- План покрывает `config.ts`, `report.service.ts`, `pades.service.ts`, `cms.service.ts`, `xml-gost.service.ts`, `constants.ts`.
- `TSL_AUTO_UPDATE_ENABLED` и лицензии помечены как требующие перезапуска процесса или контейнера.
- Для `STAMP_COLOR` показано, что смена подхватывается без рестарта.

## [SI-03] План патча: операции хранилища сертификатов

Role: server-integration
Depends on: SI-01

Description:
HTTP list, import, export, delete для ROOT, CA и MY через `certmgr` / `trusted-crypto`. Импорт ROOT и MY нужен оператору консоли. Удаление консоль ограничит сама, но сервер тоже проверяет токен модуля, не роль консоли.

Acceptance criteria:

- План указывает хранилища `mroot` и `uMy`, как entrypoint сервера, и отдельно спрашивает про CA.
- Пароль PFX не пишется в лог сервера.
- Ответ list содержит поля `ManagedCertificate`.

## [SI-04] План патча: отправка событий в журнал консоли

Role: server-integration
Depends on: SI-01

Description:
После подписи, проверки, ошибки и применения конфига сервер шлёт события на `POST {MANAGEMENT_URL}/api/management/events`.

Acceptance criteria:

- План описывает повтор при сетевой ошибке и идемпотентный id.
- Сбой журнала консоли не ломает подпись.
- В событии нет тел документов и паролей.

## [DO-01] Проверка общего compose без сборки чужого образа в CI

Role: devops
Depends on: —

Description:
CI по-прежнему собирает только консоль (`docker compose up` по базовому файлу). Добавить отдельную проверку, что `docker compose -f docker-compose.yml -f docker-compose.server.yml config` сходится и подставляет внутренние URL. Образ `cryptoarm.server` в CI не собирать.

Acceptance criteria:

- В логе проверки есть `http://cryptoarm.server:3037` и `http://api:3000`.
- Job smoke не тянет `docker-compose.server.yml`.
- В README команды двух режимов совпадают с файлами.
