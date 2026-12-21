import type { Page } from '@playwright/test';

export async function chooseLanguage(page: Page, language: string) {
  const menu = page.getByRole('button', { name: /Language|Язык/ });
  await menu.click();
  await page.getByRole('menuitemradio', { name: language, exact: true }).click();
}

export async function chooseTheme(page: Page, theme: string) {
  const menu = page.getByRole('button', { name: /Theme|Тема/ });
  await menu.click();
  await page.getByRole('menuitemradio', { name: theme, exact: true }).click();
}
