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

const viewports = [
  { name: 'desktop', width: 1280, height: 720 },
  { name: '390px', width: 390, height: 844 },
] as const;

for (const viewport of viewports) {
  test.describe(`[QA-04] both roles @ ${viewport.name}`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
    });

    test('admin edits a setting; operator imports and reads the journal without forbidden UI', async ({
      page,
      loginAs,
    }) => {
      await loginAs(admin.email, admin.password);
      await expect(page.getByRole('heading', { name: 'Сертификаты' })).toBeVisible();

      const nav = page.getByRole('navigation', { name: 'Разделы' });
      await nav.getByRole('link', { name: 'Настройки' }).click();
      await expect(page.getByRole('heading', { name: 'Настройки' })).toBeVisible();

      const portSetting = page.locator('article.setting', {
        has: page.locator('code').filter({ hasText: /^PORT$/ }),
      });
      await expect(portSetting).toBeVisible();
      await portSetting.locator('input[type="text"]').fill(adminPortValue);
      await portSetting.getByRole('button', { name: 'Сохранить' }).click();
      await expect(portSetting.getByTestId('value-PORT')).toHaveText(adminPortValue);

      await page.getByRole('button', { name: 'Выйти' }).click();
      await expect(page.getByRole('heading', { name: 'Вход' })).toBeVisible();

      await loginAs(operator.email, operator.password);
      await expect(page.getByRole('heading', { name: 'Сертификаты' })).toBeVisible();
      await expect(nav.getByRole('link', { name: 'Пользователи' })).toHaveCount(0);

      await expect(page.getByRole('heading', { name: 'Импорт сертификата' })).toBeVisible();
      await page.locator('input[type="file"][name="certFile"]').setInputFiles(certFixture);
      await page.getByRole('button', { name: 'Импортировать', exact: true }).click();

      const importedCard = page.locator('article.cert-card').filter({ hasText: /^CN=mock-MY-/ });
      await expect(importedCard).toBeVisible();
      await importedCard.getByRole('button', { name: 'Подробнее' }).click();
      await expect(importedCard.getByRole('button', { name: 'Удалить' })).toHaveCount(0);
      await expect(importedCard.getByRole('button', { name: 'Отозвать' })).toHaveCount(0);

      await nav.getByRole('link', { name: 'Настройки' }).click();
      await expect(page.getByRole('heading', { name: 'Настройки' })).toBeVisible();

      const secretSetting = page.locator('article.setting', {
        has: page.locator('code').filter({ hasText: /^TRUSTED_LICENSE$/ }),
      });
      await expect(secretSetting).toBeVisible();
      await expect(secretSetting.getByRole('button', { name: 'Сохранить' })).toHaveCount(0);
      await expect(secretSetting.getByRole('button', { name: 'Показать секрет' })).toHaveCount(0);

      await page.goto('/users');
      await expect(
        page
          .getByRole('alert')
          .filter({ hasText: 'Недостаточно прав для просмотра пользователей' }),
      ).toBeVisible();

      await nav.getByRole('link', { name: 'Журнал' }).click();
      await expect(page.getByRole('heading', { name: 'Журнал' })).toBeVisible();
      await page.getByRole('searchbox', { name: 'Фильтр' }).fill('certificate.import');
      const importRow = page.locator('article.journal-row').filter({
        has: page.locator('code').filter({ hasText: /^certificate\.import$/ }),
      });
      await expect(importRow.first()).toBeVisible();
      await expect(importRow.first()).toContainText(operator.email);
    });
  });
}
