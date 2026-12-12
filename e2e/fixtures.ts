import { test as base, expect } from '@playwright/test';

type ConsoleFixtures = {
  loginAs: (email: string, password: string) => Promise<void>;
};

export const test = base.extend<ConsoleFixtures>({
  loginAs: async ({ page }, use) => {
    const loginAs = async (email: string, password: string) => {
      await page.goto('/login');
      await page.getByLabel('Эл. почта').fill(email);
      await page.getByLabel('Пароль').fill(password);
      await page.getByRole('button', { name: 'Войти', exact: true }).click();
    };
    await use(loginAs);
  },
});

export { expect };
