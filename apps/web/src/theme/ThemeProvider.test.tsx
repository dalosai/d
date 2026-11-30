import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { describe, expect, it } from 'vitest';
import { i18n } from '../i18n';
import { LocaleThemeControls } from '../layout/LocaleThemeControls';
import { ThemeProvider } from './ThemeProvider';

describe('theme and language', () => {
  it('switches language and theme', async () => {
    const user = userEvent.setup();
    document.documentElement.dataset.theme = 'light';
    await i18n.changeLanguage('ru');
    render(
      <I18nextProvider i18n={i18n}>
        <ThemeProvider>
          <LocaleThemeControls />
        </ThemeProvider>
      </I18nextProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'English' }));
    expect(document.documentElement.lang).toBe('en');
    await user.click(screen.getByRole('button', { name: 'Dark theme' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
  });
});
