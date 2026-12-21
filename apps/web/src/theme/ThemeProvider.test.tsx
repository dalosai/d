import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { beforeEach, describe, expect, it } from 'vitest';
import { i18n } from '../i18n';
import { LocaleThemeControls } from '../layout/LocaleThemeControls';
import { chooseLanguage, chooseTheme } from '../test/localeThemeMenu';
import { ThemeProvider } from './ThemeProvider';

function renderControls() {
  return render(
    <I18nextProvider i18n={i18n}>
      <ThemeProvider>
        <LocaleThemeControls />
      </ThemeProvider>
    </I18nextProvider>,
  );
}

describe('theme and language', () => {
  beforeEach(async () => {
    localStorage.clear();
    document.documentElement.dataset.theme = 'light';
    await i18n.changeLanguage('ru');
  });

  it('switches language and theme without a reload', async () => {
    const user = userEvent.setup();
    renderControls();
    await chooseLanguage(user, 'Язык', 'English');
    expect(document.documentElement.lang).toBe('en');
    expect(localStorage.getItem('lang')).toBe('en');
    await chooseTheme(user, 'Theme', 'Dark theme');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem('theme')).toBe('dark');
  });

  it('restores the saved theme on the next mount', () => {
    localStorage.setItem('theme', 'dark');
    document.documentElement.dataset.theme = 'light';
    renderControls();
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(screen.getByRole('button', { name: 'Тема' })).toBeInTheDocument();
  });
});
