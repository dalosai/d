import { expect, test } from './fixtures';
import type { Page } from '@playwright/test';
import { chooseLanguage, chooseTheme } from './helpers/localeTheme';

test('signs in and walks certificates, settings and the journal', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Вход' })).toBeVisible();
  await chooseLanguage(page, 'English');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await chooseTheme(page, 'Dark theme');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await chooseLanguage(page, 'Русский');

  await page.getByLabel('Эл. почта').fill('admin@example.com');
  await page.getByLabel('Пароль').fill('ChangeMe123!');
  await page.getByRole('button', { name: 'Войти', exact: true }).click();

  await expect(page.getByRole('heading', { name: 'Дашборд' })).toBeVisible();

  await page.getByRole('link', { name: 'Сертификаты' }).click();
  await expect(page.getByRole('heading', { name: 'Сертификаты' })).toBeVisible();
  await expect(page.getByRole('searchbox', { name: 'Поиск' })).toBeVisible();

  await page.getByRole('link', { name: 'Настройки' }).click();
  await expect(page.getByRole('heading', { name: 'Настройки' })).toBeVisible();
  await page.getByRole('button', { name: /Лицензии/ }).click();
  await expect(
    page.locator('article.setting code').filter({ hasText: /^TRUSTED_LICENSE$/ }),
  ).toBeVisible();
  await expect(page.getByText('при старте контейнера').first()).toBeVisible();

  await page.getByRole('link', { name: 'Журнал' }).click();
  await expect(page.getByRole('searchbox', { name: 'Фильтр' })).toBeVisible();
  await expect(page.getByText('auth.login').first()).toBeVisible();
  await expect(page.getByRole('button', { name: /следующ|next page|страница \d/i })).toHaveCount(0);

  await page.getByRole('link', { name: 'Пользователи' }).click();
  await expect(page.getByRole('heading', { name: 'Пользователи' })).toBeVisible();

  await page.getByRole('button', { name: 'Выйти' }).click();
  await expect(page.getByRole('heading', { name: 'Вход' })).toBeVisible();
});

test('login and the menu stay usable at 390px', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/login');
  const signIn = page.getByRole('button', { name: 'Войти', exact: true });
  await expect(signIn).toBeVisible();
  await expect(page.getByRole('button', { name: /Language|Язык/ })).toBeVisible();
  await expectNoHorizontalOverflow(page, 390);

  await page.getByLabel('Эл. почта').fill('admin@example.com');
  await page.getByLabel('Пароль').fill('ChangeMe123!');
  await signIn.click();

  const nav = page.getByRole('navigation', { name: 'Разделы' });
  for (const name of ['Дашборд', 'Сертификаты', 'Настройки', 'Журнал', 'Пользователи']) {
    const link = nav.getByRole('link', { name });
    await expect(link).toBeVisible();
    const box = await link.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(391);
    expect(box!.y + box!.height).toBeLessThanOrEqual(844);
  }
  await expect(page.getByRole('heading', { name: 'Дашборд' })).toBeVisible();
  await expectNoHorizontalOverflow(page, 390);

  await nav.getByRole('link', { name: 'Сертификаты' }).click();
  await expect(page.getByRole('searchbox', { name: 'Поиск' })).toBeVisible();

  await nav.getByRole('link', { name: 'Журнал' }).click();
  await expect(page.getByRole('heading', { name: 'Журнал' })).toBeVisible();
  await expect(page.getByRole('button', { name: /следующ|next page|страница \d/i })).toHaveCount(0);
});

test('theme and language survive a reload and do not reload the page on switch', async ({
  page,
}) => {
  await page.goto('/login');
  await page.evaluate(() => {
    (window as Window & { __boot?: number }).__boot = 1;
  });
  await chooseLanguage(page, 'English');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => (window as Window & { __boot?: number }).__boot))
    .toBe(1);
  await chooseTheme(page, 'Dark theme');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
});

async function expectNoHorizontalOverflow(page: Page, width: number) {
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scrollWidth).toBeLessThanOrEqual(width + 1);
}
