import { screen } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';

export async function openLanguageMenu(user: UserEvent, menuLabel: string) {
  await user.click(screen.getByRole('button', { name: menuLabel }));
}

export async function chooseLanguage(user: UserEvent, menuLabel: string, language: string) {
  await openLanguageMenu(user, menuLabel);
  await user.click(screen.getByRole('menuitemradio', { name: language }));
}

export async function chooseTheme(user: UserEvent, menuLabel: string, themeLabel: string) {
  await user.click(screen.getByRole('button', { name: menuLabel }));
  await user.click(screen.getByRole('menuitemradio', { name: themeLabel }));
}
