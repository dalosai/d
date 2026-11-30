import { expect, test } from '@playwright/test';

test('signs in and walks certificates, settings and the journal', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Вход' })).toBeVisible();
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await page.getByRole('button', { name: 'Dark theme', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: 'Русский' }).click();

  await page.getByLabel('Эл. почта').fill('admin@example.com');
  await page.getByLabel('Пароль').fill('ChangeMe123!');
  await page.getByRole('button', { name: 'Войти', exact: true }).click();

  await expect(page.getByRole('heading', { name: 'Сертификаты' })).toBeVisible();
  await expect(page.getByText('Сертификатов пока нет')).toBeVisible();

  await page.getByRole('link', { name: 'Настройки' }).click();
  await expect(page.getByRole('heading', { name: 'Настройки' })).toBeVisible();
  await expect(page.getByText('TRUSTED_LICENSE')).toBeVisible();
  await expect(page.getByText('entrypoint контейнера').first()).toBeVisible();

  await page.getByRole('link', { name: 'Журнал' }).click();
  await expect(page.getByText('Событий пока нет')).toBeVisible();
});

test('login stays usable on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Войти', exact: true })).toBeVisible();
});
