import { expect, test } from './fixtures';

const operator = {
  email: 'operator@example.com',
  password: 'Operator123!',
};

test.describe('operator permissions', () => {
  test('reads settings without write actions and cannot open users', async ({ page, loginAs }) => {
    await loginAs(operator.email, operator.password);
    await expect(page.getByRole('heading', { name: 'Сертификаты' })).toBeVisible();

    const nav = page.getByRole('navigation', { name: 'Разделы' });
    await expect(nav.getByRole('link', { name: 'Настройки' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Пользователи' })).toHaveCount(0);

    await nav.getByRole('link', { name: 'Настройки' }).click();
    await expect(page.getByRole('heading', { name: 'Настройки' })).toBeVisible();

    const portSetting = page.locator('article.setting', {
      has: page.locator('code').filter({ hasText: /^PORT$/ }),
    });
    await page.getByRole('button', { name: /Процесс/ }).click();
    await expect(portSetting).toBeVisible();
    await expect(portSetting.getByRole('button', { name: 'Сохранить' })).toHaveCount(0);
    await expect(portSetting.getByRole('button', { name: 'Показать секрет' })).toHaveCount(0);

    await page.goto('/users');
    await expect(
      page.getByRole('alert').filter({ hasText: 'Недостаточно прав для просмотра пользователей' }),
    ).toBeVisible();
  });
});
