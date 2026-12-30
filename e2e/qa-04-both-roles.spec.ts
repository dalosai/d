import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from './fixtures';

const admin = {
  email: 'admin@example.com',
  password: 'ChangeMe123!',
};

const operator = {
  email: 'operator@example.com',
  password: 'Operator123!',
};

const certFixture = path.join(__dirname, 'fixtures', 'qa04-import.cer');
const adminPortValue = '4174';
const apiBaseUrl = process.env.E2E_API_URL ?? 'http://127.0.0.1:3000';

const viewports = [
  { name: 'desktop', width: 1280, height: 720 },
  { name: '390px', width: 390, height: 844 },
] as const;

async function adminApiToken(
  request: import('@playwright/test').APIRequestContext,
): Promise<string> {
  const login = await request.post(`${apiBaseUrl}/api/auth/login`, {
    data: { email: admin.email, password: admin.password },
  });
  expect(login.ok()).toBe(true);
  const body = (await login.json()) as { accessToken: string };
  return body.accessToken;
}

for (const viewport of viewports) {
  test.describe(`[QA-04] both roles @ ${viewport.name}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
    });

    test('admin edits a setting; operator imports and reads the journal without forbidden UI', async ({
      page,
      loginAs,
      request,
    }) => {
      const fixtureDer = await readFile(certFixture);
      const importedThumbprint = createHash('sha1').update(fixtureDer).digest('hex');

      const portSetting = page.locator('article.setting', {
        has: page.locator('code').filter({ hasText: /^PORT$/ }),
      });
      let portBefore = '3037';
      let portChanged = false;
      const importObjectId = `MY:${importedThumbprint}`;

      try {
        await loginAs(admin.email, admin.password);
        await expect(page.getByRole('heading', { name: 'Дашборд' })).toBeVisible();

        const nav = page.getByRole('navigation', { name: 'Разделы' });
        await nav.getByRole('link', { name: 'Настройки' }).click();
        await expect(page.getByRole('heading', { name: 'Настройки' })).toBeVisible();

        await page.getByRole('button', { name: /Процесс/ }).click();
        await expect(portSetting).toBeVisible();
        portBefore = (await portSetting.getByTestId('value-PORT').innerText()).trim();
        await portSetting.locator('input[type="text"]').fill(adminPortValue);
        await portSetting.getByRole('button', { name: 'Сохранить' }).click();
        await expect(portSetting.getByTestId('value-PORT')).toHaveText(adminPortValue);
        portChanged = true;

        await page.getByRole('button', { name: 'Выйти' }).click();
        await expect(page.getByRole('heading', { name: 'Вход' })).toBeVisible();

        await loginAs(operator.email, operator.password);
        await expect(page.getByRole('heading', { name: 'Дашборд' })).toBeVisible();
        await expect(nav.getByRole('link', { name: 'Пользователи' })).toHaveCount(0);

        await nav.getByRole('link', { name: 'Сертификаты' }).click();
        await expect(page.getByRole('heading', { name: 'Импорт сертификата' })).toBeVisible();
        await page.locator('input[type="file"][name="certFile"]').setInputFiles(certFixture);
        await page.getByRole('button', { name: 'Импортировать', exact: true }).click();

        const importedCard = page.locator('article.cert-card').filter({ hasText: /^CN=mock-MY-/ });
        await expect(importedCard).toBeVisible();
        await importedCard.getByRole('button', { name: 'Подробнее' }).click();
        await expect(importedCard).toContainText(importedThumbprint);
        await expect(importedCard.getByRole('button', { name: 'Удалить' })).toHaveCount(0);
        await expect(importedCard.getByRole('button', { name: 'Отозвать' })).toHaveCount(0);

        await nav.getByRole('link', { name: 'Настройки' }).click();
        await expect(page.getByRole('heading', { name: 'Настройки' })).toBeVisible();

        const secretSetting = page.locator('article.setting', {
          has: page.locator('code').filter({ hasText: /^TRUSTED_LICENSE$/ }),
        });
        await page.getByRole('button', { name: /Лицензии/ }).click();
        await expect(secretSetting).toBeVisible();
        await expect(secretSetting.getByRole('button', { name: 'Сохранить' })).toHaveCount(0);
        await expect(secretSetting.getByRole('button', { name: 'Показать секрет' })).toHaveCount(0);

        await page.goto('/users');
        await expect(
          page
            .getByRole('alert')
            .filter({ hasText: 'Недостаточно прав для просмотра пользователей' }),
        ).toBeVisible();

        const operatorLogin = await request.post(`${apiBaseUrl}/api/auth/login`, {
          data: { email: operator.email, password: operator.password },
        });
        expect(operatorLogin.ok()).toBe(true);
        const operatorToken = ((await operatorLogin.json()) as { accessToken: string }).accessToken;

        const journalApi = await request.get(
          `${apiBaseUrl}/api/audit-events?action=certificate.import&limit=50`,
          { headers: { Authorization: `Bearer ${operatorToken}` } },
        );
        expect(journalApi.ok()).toBe(true);
        const journalBody = (await journalApi.json()) as {
          items: { action: string; objectId: string; actorEmail: string | null }[];
        };
        const importEvent = journalBody.items.find(
          (row) =>
            row.action === 'certificate.import' &&
            row.objectId === importObjectId &&
            row.actorEmail === operator.email,
        );
        expect(importEvent).toBeDefined();

        await nav.getByRole('link', { name: 'Журнал' }).click();
        await expect(page.getByRole('heading', { name: 'Журнал' })).toBeVisible();
        await page.getByRole('searchbox', { name: 'Фильтр' }).fill('certificate.import');
        const importRow = page.locator('article.journal-row').filter({
          has: page.locator('code').filter({ hasText: /^certificate\.import$/ }),
        });
        await expect(
          importRow.filter({ hasText: operator.email }).filter({ hasText: importObjectId }).first(),
        ).toBeVisible();
      } finally {
        if (portChanged) {
          const token = await adminApiToken(request);
          const restore = await request.patch(`${apiBaseUrl}/api/settings`, {
            headers: { Authorization: `Bearer ${token}` },
            data: { key: 'PORT', value: portBefore },
          });
          expect(restore.ok()).toBe(true);
        }
      }
    });
  });
}
